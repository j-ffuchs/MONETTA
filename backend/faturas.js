import {contaBeneficio} from './receitas-recorrentes.js';
import {clean,reject} from './services.js';
import {centavos,decimal,dia,parcelar} from './valores.js';
import {calendario,materializar,mes,mesReferenciaFatura,planoCompra,referenciaFaturaSql} from './ciclos.js';
import {gestaoFaturas,rotasFaturas} from './faturas-consolidadas.js';

const hoje=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
export const statusFatura=`CASE WHEN f.estado='Cancelada' THEN f.estado WHEN f.saldo=0 AND f.principal<0 THEN 'Reclassificada'
 WHEN f.saldo<0 THEN 'Saldo credor' WHEN f.saldo=0 AND f.pago>0 THEN 'Paga'
 WHEN f.saldo=0 AND f.compras>0 THEN 'Compensada' WHEN f.pago>0 THEN 'Parcialmente paga' ELSE f.estado END`;
function identificador(v){
  if(!/^[1-9]\d{0,17}$/.test(String(v))) reject(400,'Identificador inválido.');
  return String(v);
}
export async function cartao(q,group,id){
  const [c]=await q('SELECT * FROM cartoes_credito WHERE grupo_id=$1 AND id=$2 FOR SHARE',[group,identificador(id)]);
  if(!c) reject(404,'Cartão não encontrado.');
  return c;
}
export async function limite(q,group,card){
  const [r]=await q(`SELECT greatest(0,coalesce(sum(saldo-coalesce(futuro.pendente,0)),0)+a.ajuste) AS utilizado,
    $3::numeric-greatest(0,coalesce(sum(saldo-coalesce(futuro.pendente,0)),0)+a.ajuste) AS disponivel,a.ajuste
    FROM (SELECT coalesce(sum(valor),0) AS ajuste FROM ajustes_limite_cartao WHERE grupo_id=$1 AND cartao_id=$2) a
    LEFT JOIN posicao_faturas f ON f.grupo_id=$1 AND f.cartao_id=$2
    LEFT JOIN LATERAL (
      SELECT sum(p.pendente) AS pendente FROM posicao_parcelas_cartao p
      JOIN lancamentos_financeiros d ON d.id=p.documento_id
      WHERE p.fatura_id=f.id AND d.recorrencia_id IS NOT NULL
        AND d.ocorrencia>(now() AT TIME ZONE 'America/Sao_Paulo')::date
    ) futuro ON true GROUP BY a.ajuste`,[group,card.id,card.limite]);return r;
}
async function fatura(ctx,id){
  const [f]=await ctx.q(`SELECT f.*,competencia::text AS competencia,vencimento::text AS vencimento,
    ${referenciaFaturaSql('f.vencimento')} AS mes_referencia FROM posicao_faturas f WHERE grupo_id=$1 AND id=$2`,[ctx.group,identificador(id)]);
  if(!f) reject(404,'Fatura não encontrada.');return f;
}
async function evento(ctx,f,tipo,value,b,refs={}){
  const [e]=await ctx.q(`INSERT INTO eventos_fatura(grupo_id,fatura_id,operacao_id,tipo,valor,descricao,data,parcela_id,origem_id,pagamento_revertido,pagamento_id,observacoes,comprovante)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,[ctx.group,f,ctx.op,tipo,decimal(value),clean(b.descricao,200),dia(b.data),
    refs.parcela??null,refs.origem??null,refs.pagamento??null,refs.meio??null,b.observacoes?clean(b.observacoes,1000):null,b.comprovante?clean(b.comprovante,100):null]);
  return e;
}
export function comandosCartao({movement,reference,positivo}){
  const {comprovante,...gestao}=gestaoFaturas({cartao,fatura,reference,identificador});
  return {
    ...gestao,
    async ciclo_cartao(ctx,b){
      const card=await cartao(ctx.q,ctx.group,b.cartao_id),cal=await calendario(ctx.q,ctx.group,card);
      const month=mes(b.competencia),c=cal.ciclo(month),closing=dia(b.fechamento),due=dia(b.vencimento);
      if(closing.slice(0,7)!==month||due<closing||due>=mes(month,2)+'-01') reject(400,'Datas incompatíveis com o ciclo.');
      const next=cal.ciclo(mes(month,1));
      if(c.estado!=='Aberta'||(next.id&&next.estado!=='Aberta'&&closing!==c.fechamento)) reject(409,'A alteração afetaria um ciclo encerrado.');
      const fid=await materializar(ctx,card,c);
      await ctx.q('UPDATE faturas_cartao SET fechamento=$1,vencimento=$2 WHERE id=$3 RETURNING id',[closing,due,fid]);
      await ctx.q('UPDATE parcelas SET vencimento=$1 WHERE fatura_id=$2 RETURNING id',[due,fid]);
      if(next.id)await ctx.q("UPDATE faturas_cartao SET inicio=$1::date+$2::integer WHERE id=$3 RETURNING id",[closing,c.regra_dia==='Ciclo atual'?1:0,next.id]);
      return {id:fid,antes:[c.fechamento,c.vencimento],depois:[closing,due],motivo:clean(b.descricao)};
    },
    async estado_fatura(ctx,b){
      const f=await fatura(ctx,b.fatura_id),state=b.estado;
      if(state==='Aberta'){
        if(ctx.user.perfil!=='Administrador') reject(403,'A reabertura exige administrador.');
        if(f.estado!=='Fechada') reject(409,'Somente faturas fechadas podem ser reabertas.');
      }else if(state==='Fechada'){
        if(f.estado!=='Aberta') reject(409,'Fatura não está aberta.');
        if(f.divergente||f.revisar_rateio||(f.valor_previsto!=null&&f.valor_confirmado==null)) reject(409,'Confirme a fatura e revise sua composição antes de fechar.');
        if(centavos(b.total_conferido,true)!==centavos(f.total,true)) reject(409,'Total da conferência diverge da fatura.');
      }else if(state==='Cancelada'){
        if(f.revisao) reject(409,'Use Cancelar lançamento em Faturas de Cartões.');
        if(f.estado!=='Aberta'||centavos(f.compras)||centavos(f.encargos)||centavos(f.creditos,true)||centavos(f.principal,true)||(await ctx.q('SELECT 1 FROM eventos_fatura WHERE fatura_id=$1 LIMIT 1',[f.id])).length) reject(409,'Somente ciclos vazios podem ser cancelados.');
      }else reject(400,'Estado inválido.');
      await ctx.q("UPDATE faturas_cartao SET estado=$1,total_conferido=CASE WHEN $1='Fechada' THEN $3::numeric ELSE total_conferido END WHERE id=$2 RETURNING id",[state,f.id,f.total]);
      return {id:f.id,antes:f.estado,depois:state,total_na_operacao:f.total,motivo:clean(b.descricao,200)};
    },
    async pagar_fatura(ctx,b){
      const f=await fatura(ctx,b.fatura_id),amount=positivo(b.valor);
      if(f.estado==='Cancelada'||amount>centavos(f.saldo,true)) reject(409,'Pagamento superior ao saldo ou fatura indisponível.');
      if(f.divergente||(f.valor_previsto!=null&&f.valor_confirmado==null)) reject(409,'Confirme o total e resolva a divergência antes de pagar.');
      const c=await cartao(ctx.q,ctx.group,f.cartao_id);
      const account=await reference(ctx,'contas_financeiras',b.conta_id||c.conta_id);
      if(await contaBeneficio(ctx,account)) reject(400,'Use uma conta financeira de livre utilização para pagar a fatura.');
      const method=b.pagamento_id?await reference(ctx,'tipos_pagamento',b.pagamento_id):null;
      if(method?.exige_cartao) reject(400,'Escolha um meio de pagamento sem cartão de crédito.');
      const descricao=['Pagamento de fatura',c.nome,mesReferenciaFatura(f.vencimento)].filter(Boolean).join(' · ');
      const movimento_id=await movement(ctx,account.id,dia(b.data),-amount,'pagamento',descricao);
      const item=await evento(ctx,f.id,'Pagamento',-amount,{...b,descricao},{meio:method?.id});
      if(b.anexo) await comprovante(ctx,f.id,b.anexo,item.id);
      return {...item,fatura_id:f.id,movimento_id,conta_id:account.id,pagamento_id:method?.id,efetivo:decimal(amount)};
    },
    async reverter_pagamento(ctx,b){
      const [e]=await ctx.q(`SELECT e.*,e.data::text AS dia,m.conta_id,m.conciliacao_id FROM eventos_fatura e JOIN movimentacoes_conta m ON m.operacao_id=e.operacao_id
        WHERE e.grupo_id=$1 AND e.id=$2 AND e.tipo='Pagamento' AND NOT EXISTS(SELECT 1 FROM eventos_fatura r WHERE r.pagamento_revertido=e.id)`,[ctx.group,identificador(b.evento_id)]);
      if(!e||dia(b.data)<e.dia) reject(409,'Pagamento ou data indisponível para reversão.');
      if(e.conciliacao_id) reject(409,'O movimento está conciliado.');
      const amount=-centavos(e.valor,true);
      const movimento_id=await movement(ctx,e.conta_id,b.data,amount,'estorno',clean(b.descricao));
      const item=await evento(ctx,e.fatura_id,'Reversão de pagamento',amount,b,{pagamento:e.id,meio:e.pagamento_id});
      return {...item,fatura_id:e.fatura_id,movimento_id,conta_id:e.conta_id,pagamento_id:e.pagamento_id,justificativa:b.descricao};
    },
    async ajustar_fatura(ctx,b){
      const card=await cartao(ctx.q,ctx.group,b.cartao_id),cal=await calendario(ctx.q,ctx.group,card);
      const cycle=cal.ciclo(mes(b.competencia));
      if(cycle.estado!=='Aberta') reject(409,'Selecione um ciclo aberto.');
      const amount=positivo(b.valor),tipo=b.tipo;
      if(!['Abertura','Crédito','Estorno','Juros','Multa','Encargo'].includes(tipo)) reject(400,'Tipo de ajuste inválido.');
      let origem=null;
      if(tipo==='Estorno'){
        const [p]=await ctx.q(`SELECT p.id,p.valor-p.cancelado+coalesce((SELECT sum(valor) FROM eventos_fatura WHERE parcela_id=p.id AND tipo='Estorno'),0) AS disponivel
          FROM parcelas p JOIN faturas_cartao f ON f.id=p.fatura_id WHERE p.grupo_id=$1 AND f.cartao_id=$2 AND p.id=$3`,[ctx.group,card.id,identificador(b.parcela_id)]);
        if(!p||amount>centavos(p.disponivel)) reject(409,'Estorno superior ao valor da parcela disponível.');
        origem=p.id;
      }
      if(tipo==='Abertura'&&(b.quantidade??1)>1){
        const parts=parcelar(amount,b.quantidade,cycle.competencia);
        let first;
        for(const [i,part] of parts.entries()){
          const fid=await materializar(ctx,card,cal.ciclo(mes(b.competencia,i)));
          const item=await evento(ctx,fid,tipo,centavos(part.valor),{...b,descricao:clean(b.descricao,150)+' · '+part.numero+'/'+parts.length});
          first??=item;
        }
        return first;
      }
      const fid=await materializar(ctx,card,cycle);
      const current=await fatura(ctx,fid);
      if(current.valor_confirmado!=null&&centavos(current.pago)>0n) reject(409,'Estorne os pagamentos antes de ajustar a composição.');
      return evento(ctx,fid,tipo,['Crédito','Estorno'].includes(tipo)?-amount:amount,b,{parcela:origem});
    },
    async ajustar_limite(ctx,b){
      const card=await cartao(ctx.q,ctx.group,b.cartao_id),value=centavos(b.valor,true),motivo=clean(b.descricao);
      if(!value) reject(400,'Informe a diferença no limite utilizado.');
      await ctx.q('INSERT INTO ajustes_limite_cartao VALUES($1,$2,$3,$4,$5) RETURNING operacao_id',[ctx.op,ctx.group,card.id,decimal(value),motivo]);
      return {id:card.id,valor:decimal(value),motivo};
    },
    async transferir_credito(ctx,b){
      const f=await fatura(ctx,b.fatura_id),amount=positivo(b.valor);
      if(f.estado==='Cancelada'||amount>-centavos(f.saldo,true)) reject(409,'Crédito insuficiente na origem.');
      const card=await cartao(ctx.q,ctx.group,f.cartao_id),first=mes(b.competencia);
      if(first<=f.competencia.slice(0,7)) reject(400,'Escolha um ciclo posterior para receber o crédito.');
      const cal=await calendario(ctx.q,ctx.group,card),cycle=cal.ciclo(first);
      if(cycle.valor_confirmado!=null) reject(409,'Escolha um ciclo ainda não confirmado para receber o crédito.');
      const target=await materializar(ctx,card,cycle);
      await evento(ctx,f.id,'Reclassificação',amount,b,{origem:target});
      await evento(ctx,target,'Reclassificação',-amount,b,{origem:f.id});
      return {id:f.id,destino:target,valor:decimal(amount)};
    },
    async refinanciar_fatura(ctx,b){
      const f=await fatura(ctx,b.fatura_id),principal=centavos(f.saldo,true),fees=centavos(b.encargos||'0');
      if(f.estado!=='Fechada'||principal<=0n) reject(409,'O refinanciamento exige fatura fechada com saldo pendente.');
      const first=mes(b.competencia);
      if(first<=f.competencia.slice(0,7)) reject(400,'Selecione um ciclo posterior.');
      const card=await cartao(ctx.q,ctx.group,f.cartao_id),cal=await calendario(ctx.q,ctx.group,card);
      const parts=parcelar(principal,b.quantidade,first+'-01'),n=BigInt(parts.length);
      await evento(ctx,f.id,'Reclassificação',-principal,b);
      for(const [i,p] of parts.entries()){
        const cycle=cal.ciclo(mes(first,i));
        if(cycle.valor_confirmado!=null) reject(409,'Escolha ciclos ainda não confirmados para o refinanciamento.');
        const target=await materializar(ctx,card,cycle);
        await evento(ctx,target,'Principal refinanciado',centavos(p.valor),b,{origem:f.id});
        const fee=fees/n+(i===parts.length-1?fees%n:0n);
        if(fee)await evento(ctx,target,'Encargo',fee,b,{origem:f.id});
      }
      return {id:f.id,principal:decimal(principal),encargos:decimal(fees)};
    }
  };
}
export function rotasCartao(api,handle){
  rotasFaturas(api,handle,{cartao,fatura,identificador});
  api.post('/cartoes/previa',handle(async({q,user,req})=>{
    const card=await cartao(q,user.grupo_id,req.body.cartao_id);
    if(!card.ativo) reject(409,'Cartão inativo.');
    return planoCompra(q,user.grupo_id,card,req.body);
  }));
  api.get('/cartoes/:id/painel',handle(async({q,user,req})=>{
    const card=await cartao(q,user.grupo_id,req.params.id),cal=await calendario(q,user.grupo_id,card),current=cal.competencia(hoje());
    const bind=[user.grupo_id,card.id];
    const faturas=await q(`SELECT f.*,(SELECT total_conferido FROM faturas_cartao WHERE id=f.id) AS total_conferido,competencia::text,inicio::text,fechamento::text,vencimento::text,
      (saldo>0 AND vencimento<(now() AT TIME ZONE 'America/Sao_Paulo')::date) AS vencida,
      ${statusFatura} AS situacao,${referenciaFaturaSql('f.vencimento')} AS mes_referencia
      FROM posicao_faturas f WHERE grupo_id=$1 AND cartao_id=$2 ORDER BY f.competencia`,bind);
    const parcelas=await q(`SELECT p.id,p.documento_id,p.numero,p.valor,p.pendente,p.vencimento::text,p.fatura_id,d.descricao,d.ocorrencia::text,d.processamento::text,
      ${referenciaFaturaSql('f.vencimento')} AS mes_referencia_fatura,
      count(*) OVER(PARTITION BY documento_id)::integer AS quantidade FROM posicao_parcelas_cartao p JOIN lancamentos_financeiros d ON d.id=p.documento_id
      JOIN faturas_cartao f ON (f.grupo_id,f.id)=(p.grupo_id,p.fatura_id)
      WHERE d.grupo_id=$1 AND d.cartao_id=$2 AND p.cancelado<p.valor ORDER BY p.vencimento,p.id`,bind);
    const eventos=await q(`SELECT e.*,e.data::text,m.conciliacao_id,EXISTS(SELECT 1 FROM eventos_fatura r WHERE r.pagamento_revertido=e.id) AS revertido
      FROM eventos_fatura e JOIN faturas_cartao f ON f.id=e.fatura_id
      LEFT JOIN movimentacoes_conta m ON m.grupo_id=e.grupo_id AND m.operacao_id=e.operacao_id
      WHERE e.grupo_id=$1 AND f.cartao_id=$2 ORDER BY e.id`,bind);
    const sum=values=>decimal(values.reduce((s,r)=>s+centavos(r,true),0n));
    const next=mes(current,1);
    return {card,...await limite(q,user.grupo_id,card),atual:current,proxima:next,
      atual_referencia:mesReferenciaFatura(cal.ciclo(current).vencimento),proxima_referencia:mesReferenciaFatura(cal.ciclo(next).vencimento),
      faturas,parcelas,eventos,
      parcelado:sum(parcelas.filter(p=>p.quantidade>1).map(p=>p.valor)),
      parcelas_futuras:sum(parcelas.filter(p=>p.vencimento>hoje()).map(p=>p.pendente)),
      faturas_em_aberto:sum(faturas.filter(f=>f.competencia.slice(0,7)<=current&&centavos(f.saldo,true)>0n).map(f=>f.saldo)),
      futuro:sum(faturas.filter(f=>f.competencia.slice(0,7)>current).map(f=>f.saldo))};
  }));
}
