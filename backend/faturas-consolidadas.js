import {audit,clean,reject} from './services.js';
import {centavos,decimal,dia} from './valores.js';
import {calendario,materializar,mes,mesReferenciaFatura,referenciaFaturaSql} from './ciclos.js';
import {condicaoCompetencia,lerCompetencia,lerPeriodo} from './competencia.js';

const hoje=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());

const projection=`SELECT f.*,f.competencia::text,f.inicio::text,f.fechamento::text,f.vencimento::text,
  ${referenciaFaturaSql('f.vencimento')} AS mes_referencia,
  c.nome AS cartao,c.modalidade,c.banco_id,b.nome AS banco,c.conta_id,c.gasto_planejado,c.alerta_mensal,
  c.categoria_consolidada_id AS categoria_padrao_id,
  CASE WHEN f.estado='Cancelada' THEN 'Cancelada'
       WHEN f.valor_confirmado IS NOT NULL OR f.estado='Fechada' THEN 'Confirmada'
       WHEN f.valor_informado IS NOT NULL THEN 'Em aberto'
       WHEN f.valor_previsto IS NOT NULL THEN 'Prevista' ELSE 'Em aberto' END AS situacao_documental,
  CASE WHEN f.saldo<=0 AND f.pago>0 THEN 'Paga' WHEN f.pago>0 THEN 'Parcialmente paga' ELSE 'Pendente' END AS situacao_financeira,
  CASE WHEN f.divergente THEN 'Com divergência' WHEN f.conciliado THEN 'Conciliada' ELSE 'Não conciliada' END AS conciliacao,
  f.saldo>0 AND f.vencimento<(now() AT TIME ZONE 'America/Sao_Paulo')::date AS vencida,
  f.estado='Aberta' AND f.pago=0 AND (f.valor_previsto IS NOT NULL OR f.valor_informado IS NOT NULL) AND
    (f.valor_confirmado IS NULL OR (f.compras=0 AND NOT EXISTS(SELECT 1 FROM eventos_fatura e WHERE e.fatura_id=f.id))) AS considerar_cancelamento,
  GREATEST(f.total,0)+f.incremento_previsto AS total_projetado
  FROM posicao_faturas f JOIN cartoes_credito c ON c.id=f.cartao_id LEFT JOIN bancos b ON b.id=c.banco_id`;
const attrs='id,valor_previsto,valor_confirmado,valor_informado,detalhado,complemento,total,pago,saldo,conciliado,revisar_rateio,revisao,observacoes,categoria_consolidada_id,fechamento::text,vencimento::text';

async function period(q,group,card,{competencia,mes_referencia}){
  if(competencia!==undefined&&mes_referencia!==undefined) reject(400,'Informe o ciclo ou o mês de referência.');
  const cal=await calendario(q,group,card);
  const cycle=mes_referencia===undefined?cal.ciclo(mes(competencia)):cal.porReferencia(mes_referencia);
  const [item]=cycle.id?await q(projection+' WHERE f.grupo_id=$1 AND f.id=$2',[group,cycle.id]):[];
  return item??{...cycle,mes_referencia:mesReferenciaFatura(cycle.vencimento),cartao_id:card.id,
    categoria_padrao_id:card.categoria_consolidada_id,modalidade:card.modalidade,detalhado:'0.00',pago:'0.00',revisao:0};
}

async function splits(ctx,reference,rows,amount,faturaId){
  if(!Array.isArray(rows)||rows.length>30||rows.some(row=>!row)) reject(400,'Informe até 30 categorias de rateio.');
  const validated=new Map();
  const past=faturaId?await ctx.q('SELECT categoria_id FROM faturas_rateios WHERE fatura_id=$1',[faturaId]):[];
  for(const row of rows){
    const category=await reference(ctx,'categorias',row.categoria_id,!past.some(item=>item.categoria_id===row.categoria_id));
    const value=centavos(row.valor);
    if(category.natureza!=='Despesa'||validated.has(category.id)||value<=0n) reject(400,'Use categorias de despesa distintas e valores positivos.');
    validated.set(category.id,value);
  }
  if(rows.length&&[...validated.values()].reduce((sum,value)=>sum+value,0n)!==amount) reject(400,'A soma do rateio deve corresponder ao complemento.');
  return [...validated].map(([categoria_id,valor])=>({categoria_id,valor:decimal(valor)}));
}

function checkVersion(item,b){
  if(item.revisao!==b.revisao||(b.detalhado!==undefined&&centavos(item.detalhado,true)!==centavos(b.detalhado,true))) {
    reject(409,'A fatura foi atualizada. Reabra o lançamento e confira os valores.');
  }
}

async function anexar(ctx,identificador,faturaId,b,eventId=null){
  const nome=clean(b.nome,180),formato=b.formato||'application/octet-stream';
  if(!['application/pdf','image/png','image/jpeg','text/plain','text/csv','application/octet-stream'].includes(formato)||
    typeof b.conteudo!=='string'||b.conteudo.length>2796204||!/^[A-Za-z0-9+/]+={0,2}$/.test(b.conteudo)){
    reject(400,'Use um documento de até 2 MB em formato PDF, PNG, JPEG, TXT ou CSV.');
  }
  const buffer=Buffer.from(b.conteudo,'base64');
  if(!buffer.length||buffer.length>2097152||buffer.toString('base64')!==b.conteudo) reject(400,'Conteúdo do anexo inválido.');
  const [item]=await ctx.q(`INSERT INTO faturas_anexos(grupo_id,fatura_id,evento_id,nome,formato,conteudo)
    VALUES($1,$2,$3,$4,$5,decode($6,'base64')) RETURNING id,nome,formato`,
  [ctx.group,identificador(faturaId),eventId,nome,formato,b.conteudo]);
  if(eventId) await audit(ctx.q,ctx.user,'anexar_fatura',faturaId,{...item,fatura_id:faturaId,evento_id:eventId});
  return item;
}

export function gestaoFaturas({cartao,fatura,reference,identificador}){
  async function salvar(ctx,b){
    const card=await cartao(ctx.q,ctx.group,b.cartao_id);
    const item=await period(ctx.q,ctx.group,card,b);
    if((b.fatura_id_esperada!==undefined&&b.fatura_id_esperada!==(item.id??null))||
      (b.ciclo_esperado!==undefined&&b.ciclo_esperado!==item.competencia))
      reject(409,'O ciclo correspondente mudou. Reabra o lançamento e confira os dados.');
    checkVersion(item,b);
    if(item.estado==='Cancelada'||(!card.ativo&&!item.id)||centavos(item.pago)>0n) reject(409,'Fatura indisponível para alteração. Estorne as baixas antes de corrigir uma fatura paga.');
    if(item.valor_confirmado!=null&&(await ctx.q(`SELECT 1 FROM eventos_fatura WHERE fatura_id=$1 AND tipo='Reclassificação'
      AND (origem_id IS NULL OR valor>0) LIMIT 1`,[item.id])).length) reject(409,'A fatura foi reclassificada. Consulte o histórico para localizar o ciclo de destino.');
    if(!['Previsto','Confirmado','Rascunho'].includes(b.tipo)) reject(400,'Tipo de lançamento inválido.');
    if(b.tipo==='Previsto'&&(item.valor_confirmado!=null||item.estado==='Fechada')) reject(409,'Este ciclo já foi confirmado.');
    const amount=centavos(b.valor),detail=centavos(item.detalhado,true),diff=amount-detail;
    if(b.tipo==='Confirmado'&&diff<0n) reject(409,'O total informado é inferior aos lançamentos. Salve como rascunho para revisar a divergência.');
    const fechamento=b.fechamento?dia(b.fechamento):item.fechamento;
    const vencimento=b.vencimento?dia(b.vencimento):item.vencimento;
    const ciclo=item.competencia.slice(0,7);
    if(fechamento.slice(0,7)!==ciclo||vencimento<fechamento||
      (vencimento.slice(0,7)!==ciclo&&vencimento.slice(0,7)!==mes(ciclo,1))){
      reject(400,'Datas incompatíveis com o ciclo.');
    }
    if(b.mes_referencia!==undefined&&mesReferenciaFatura(vencimento)!==b.mes_referencia)
      reject(400,'O vencimento deve estar no mês de referência selecionado.');
    if(item.estado==='Fechada'&&(fechamento!==item.fechamento||vencimento!==item.vencimento)) reject(409,'Reabra o ciclo para corrigir suas datas.');
    const next=fechamento!==item.fechamento?(await calendario(ctx.q,ctx.group,card)).ciclo(mes(ciclo,1)):null;
    if(next?.id&&(next.estado!=='Aberta'||next.bloqueada_por_pagamento)) reject(409,'O fechamento alteraria o início de um ciclo encerrado ou com baixa.');
    const categoryId=b.categoria_consolidada_id??item.categoria_consolidada_id;
    const category=categoryId?await reference(ctx,'categorias',categoryId,item.categoria_consolidada_id!==categoryId):
      card.categoria_consolidada_id?(await ctx.q(`SELECT id,natureza FROM categorias WHERE grupo_id=$1 AND id=$2 AND ativo FOR SHARE`,
        [ctx.group,card.categoria_consolidada_id]))[0]:null;
    if(category&&category.natureza!=='Despesa') reject(400,'Selecione uma categoria de despesa.');
    const rateios=b.tipo==='Confirmado'?await splits(ctx,reference,b.rateios??[],diff,item.id):null;
    if(!category&&b.tipo==='Confirmado'&&diff>0n) reject(400,'Selecione a categoria do complemento.');
    const justificativa=b.justificativa?clean(b.justificativa,300):null;
    if(item.valor_confirmado!=null&&!justificativa) reject(400,'Informe a justificativa da alteração.');
    const id=item.id??await materializar(ctx,card,item);
    const [antes]=await ctx.q('SELECT '+attrs+' FROM posicao_faturas WHERE id=$1',[id]);
    const rateios_anteriores=await ctx.q('SELECT categoria_id,valor FROM faturas_rateios WHERE fatura_id=$1 ORDER BY categoria_id',[id]);
    await ctx.q(`UPDATE faturas_cartao SET fechamento=$2,vencimento=$3,
      valor_previsto=CASE WHEN $4='Previsto' THEN $5::numeric ELSE valor_previsto END,
      valor_informado=CASE WHEN $4='Previsto' THEN NULL ELSE $5::numeric END,
      valor_confirmado=CASE WHEN $4='Confirmado' THEN $5::numeric ELSE valor_confirmado END,
      categoria_consolidada_id=CASE WHEN $4='Confirmado' OR valor_confirmado IS NULL THEN $6 ELSE categoria_consolidada_id END,
      observacoes=$7,conciliado=CASE WHEN $4='Confirmado' THEN false ELSE conciliado END,revisao=revisao+1
      WHERE id=$1 RETURNING id`,
    [id,fechamento,vencimento,b.tipo,decimal(amount),category?.id??null,b.observacoes?clean(b.observacoes,1000):null]);
    if(vencimento!==item.vencimento) await ctx.q('UPDATE parcelas SET vencimento=$2 WHERE fatura_id=$1 RETURNING id',[id,vencimento]);
    if(next?.id) await ctx.q(`UPDATE faturas_cartao SET inicio=$2::date+CASE WHEN $3='Ciclo atual' THEN 1 ELSE 0 END
      WHERE id=$1 RETURNING id`,[next.id,fechamento,item.regra_dia]);
    if(rateios){
      await ctx.q('DELETE FROM faturas_rateios WHERE fatura_id=$1 RETURNING fatura_id',[id]);
      for(const r of rateios) await ctx.q('INSERT INTO faturas_rateios VALUES($1,$2,$3,$4) RETURNING fatura_id',[ctx.group,id,r.categoria_id,r.valor]);
    }
    const [depois]=await ctx.q('SELECT '+attrs+' FROM posicao_faturas WHERE id=$1',[id]);
    return {id,fatura_id:id,mes_referencia:mesReferenciaFatura(depois.vencimento),tipo:b.tipo,antes,depois,justificativa,rateios_anteriores,rateios};
  }
  return {
    salvar_fatura:salvar,
    async prever_faturas(ctx,b){
      if(!Array.isArray(b.previsoes)||!b.previsoes.length||b.previsoes.length>12||
        b.previsoes.some(item=>!item||mes(item.mes_referencia??item.competencia)<hoje().slice(0,7))||
        new Set(b.previsoes.map(item=>item.mes_referencia??item.competencia)).size!==b.previsoes.length) reject(400,'Informe até 12 meses distintos a partir do mês atual.');
      if(new Set(b.previsoes.map(item=>item.mes_referencia!==undefined)).size>1)
        reject(400,'Use o mesmo tipo de período para todas as previsões.');
      const resultados=[];
      for(const item of b.previsoes){
        const result=await salvar(ctx,{...item,cartao_id:b.cartao_id,tipo:'Previsto'});
        resultados.push(result);
        await audit(ctx.q,ctx.user,'salvar_fatura',result.id,{...result,operacao:ctx.op});
      }
      return {id:ctx.op,resultados};
    },
    async conciliar_fatura(ctx,b){
      const item=await fatura(ctx,b.fatura_id);
      checkVersion(item,b);
      if(item.estado==='Cancelada'||item.divergente||item.revisar_rateio||
        (item.valor_previsto!=null&&item.valor_confirmado==null&&item.estado!=='Fechada')||
        centavos(b.total_conferido,true)!==centavos(item.total,true)) reject(409,'Confira o total e regularize as divergências antes de conciliar.');
      await ctx.q('UPDATE faturas_cartao SET conciliado=true,revisao=revisao+1 WHERE id=$1 RETURNING id',[item.id]);
      return {id:item.id,fatura_id:item.id,total:item.total};
    },
    async cancelar_fatura_consolidada(ctx,b){
      const item=await fatura(ctx,b.fatura_id);
      checkVersion(item,b);
      const justificativa=clean(b.justificativa,300);
      if(item.estado!=='Aberta'||centavos(item.pago)>0n||(item.valor_confirmado!=null&&
        (centavos(item.compras)>0n||(await ctx.q('SELECT 1 FROM eventos_fatura WHERE fatura_id=$1 LIMIT 1',[item.id])).length))){
        reject(409,'Este ciclo tem compromissos ou baixas vinculados.');
      }
      if(item.valor_previsto==null&&item.valor_confirmado==null&&item.valor_informado==null) reject(409,'Este ciclo não possui lançamento para cancelar.');
      const estado=centavos(item.compras)>0n||(await ctx.q('SELECT 1 FROM eventos_fatura WHERE fatura_id=$1 LIMIT 1',[item.id])).length?'Aberta':'Cancelada';
      await ctx.q(`UPDATE faturas_cartao SET estado=$2,valor_previsto=NULL,valor_informado=NULL,valor_confirmado=NULL,
        conciliado=false,revisao=revisao+1 WHERE id=$1 RETURNING id`,[item.id,estado]);
      await ctx.q('DELETE FROM faturas_rateios WHERE fatura_id=$1 RETURNING fatura_id',[item.id]);
      return {id:item.id,fatura_id:item.id,antes:item,estado,justificativa};
    },
    async mover_parcela_fatura(ctx,b){
      const origem=await fatura(ctx,b.fatura_id);
      const card=await cartao(ctx.q,ctx.group,origem.cartao_id);
      const cycle=await period(ctx.q,ctx.group,card,{competencia:b.competencia});
      const justificativa=clean(b.justificativa,300);
      const [part]=await ctx.q(`SELECT id,documento_id FROM parcelas p WHERE p.grupo_id=$1 AND p.id=$2
        AND p.fatura_id=$3 AND p.cancelado=0 AND NOT EXISTS(SELECT 1 FROM eventos_fatura e WHERE e.parcela_id=p.id)`,
      [ctx.group,identificador(b.parcela_id),origem.id]);
      if(!part||origem.estado!=='Aberta'||cycle.estado!=='Aberta'||origem.id===cycle.id||
        centavos(origem.pago)>0n||centavos(cycle.pago??'0')>0n) reject(409,'Escolha uma parcela elegível e dois ciclos abertos sem pagamentos.');
      const target=cycle.id??await materializar(ctx,card,cycle);
      await ctx.q('UPDATE parcelas SET fatura_id=$2,vencimento=$3 WHERE id=$1 RETURNING id',[part.id,target,cycle.vencimento]);
      await audit(ctx.q,ctx.user,'mover_parcela_fatura',target,{fatura_id:target,origem:origem.id,parcela_id:part.id,justificativa});
      return {id:origem.id,fatura_id:origem.id,destino:target,parcela_id:part.id,justificativa};
    },
    async incluir_anexo_fatura(ctx,b){
      const item=await fatura(ctx,b.fatura_id);
      return {...await anexar(ctx,identificador,item.id,b),fatura_id:item.id};
    },
    async remover_anexo_fatura(ctx,b){
      const [item]=await ctx.q('DELETE FROM faturas_anexos WHERE grupo_id=$1 AND id=$2 RETURNING id,fatura_id,nome',[ctx.group,identificador(b.anexo_id)]);
      if(!item) reject(404,'Anexo não encontrado.');
      return item;
    },
    comprovante: (ctx,id,b,event)=>anexar(ctx,identificador,id,b,event),
  };
}

export function rotasFaturas(api,handle,{cartao,fatura,identificador}){
  api.get('/cartoes/faturas',handle(({q,user,req})=>{
    const params=[user.grupo_id];
    let where=' WHERE f.grupo_id=$1'+condicaoCompetencia('f.competencia',params,lerCompetencia(req.query));
    where+=condicaoCompetencia('f.vencimento',params,lerPeriodo(req.query,'vencimento'));
    where+=condicaoCompetencia('f.fechamento',params,lerPeriodo(req.query,'fechamento'));
    const pagamento=condicaoCompetencia('e.data',params,lerPeriodo(req.query,'pagamento'));
    if(pagamento)where+=` AND EXISTS(SELECT 1 FROM eventos_fatura e
      WHERE e.grupo_id=f.grupo_id AND e.fatura_id=f.id AND e.tipo='Pagamento'${pagamento}
        AND NOT EXISTS(SELECT 1 FROM eventos_fatura r WHERE r.pagamento_revertido=e.id))`;
    if(req.query.fatura!==undefined)where+=' AND f.id=$'+params.push(identificador(req.query.fatura));
    return q(projection+where+' ORDER BY f.vencimento,f.id',params);
  }));
  api.get('/cartoes/faturas/renda',handle(({q,user})=>q(`SELECT to_char(date_trunc('month',d.competencia),'YYYY-MM') AS mes,
    sum(p.valor-p.cancelado) AS valor FROM lancamentos_financeiros d JOIN parcelas_posicao p ON p.documento_id=d.id
    LEFT JOIN contas_financeiras a ON a.id=d.conta_id LEFT JOIN tipos_conta t ON t.id=a.tipo_id
    WHERE d.grupo_id=$1 AND d.natureza='Receita' AND NOT coalesce(t.beneficio,false)
      AND NOT d.receita_recorrente_suprimida GROUP BY 1 ORDER BY 1`,[user.grupo_id])));
  api.get('/cartoes/:id/ciclo',handle(async({q,user,req})=>{
    const card=await cartao(q,user.grupo_id,req.params.id);
    const item=await period(q,user.grupo_id,card,req.query);
    const rateios=item.id?await q('SELECT categoria_id,valor FROM faturas_rateios WHERE grupo_id=$1 AND fatura_id=$2 ORDER BY categoria_id',[user.grupo_id,item.id]):[];
    return {...item,rateios};
  }));
  api.get('/cartoes/faturas/:id/detalhes',handle(async({q,user,req})=>{
    const item=await fatura({q,group:user.grupo_id},req.params.id),bind=[user.grupo_id,item.id];
    const anexos=await q('SELECT id,nome,formato,evento_id,criado_em FROM faturas_anexos WHERE grupo_id=$1 AND fatura_id=$2 ORDER BY id DESC',bind);
    const rateios=await q(`SELECT r.categoria_id,c.nome AS categoria,r.valor FROM faturas_rateios r JOIN categorias c ON c.id=r.categoria_id
      WHERE r.grupo_id=$1 AND r.fatura_id=$2 ORDER BY c.nome`,bind);
    const historico=await q(`SELECT a.id,a.instante,u.nome AS usuario,a.operacao,a.detalhes FROM auditoria a
      JOIN usuarios u ON u.id=a.usuario_id WHERE a.grupo_id=$1 AND (
        a.detalhes->>'fatura_id'=$2 OR (a.alvo=$2 AND a.operacao IN ('estado_fatura','ciclo_cartao','refinanciar_fatura','transferir_credito')) OR
        EXISTS(SELECT 1 FROM eventos_fatura e WHERE e.fatura_id=$2::bigint AND e.grupo_id=a.grupo_id AND e.operacao_id::text=a.detalhes->>'operacao' AND a.operacao<>'anexar_fatura')
      ) ORDER BY a.instante DESC,a.id DESC`,bind);
    return {mes_referencia:item.mes_referencia,anexos,rateios,historico};
  }));
  api.get('/cartoes/faturas/anexos/:id',handle(async({q,user,req})=>{
    const [item]=await q("SELECT nome,formato,encode(conteudo,'base64') AS conteudo FROM faturas_anexos WHERE grupo_id=$1 AND id=$2",[user.grupo_id,identificador(req.params.id)]);
    if(!item) reject(404,'Anexo não encontrado.');
    return item;
  }));
}
