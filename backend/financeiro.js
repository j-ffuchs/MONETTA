import {rotasObjetivos,comandosObjetivos} from './objetivos.js';
import {listarOrcamentos,planejar,planejamento} from './planejamento.js';
import {classificacaoFatura,classificarFatura,previaPrevisao} from './previsoes.js';
import {rotasAvisos} from './avisos.js';
import {randomUUID} from 'node:crypto';
import {cartao,comandosCartao,limite,rotasCartao} from './faturas.js';
import {materializar,planoCompra} from './ciclos.js';
import {audit,bloquearManutencao,clean,digest,exigirPermissao,reject} from './services.js';
import {centavos,decimal,dia,parcelar} from './valores.js';
import {condicaoCompetencia,lerCompetencia} from './competencia.js';
import {comprasCartao,documento,impedimento,parcelasDiretas} from './documentos.js';
import {recurringService} from './recorrencias.js';
import {contaBeneficio,rotasCalendario} from './receitas-recorrentes.js';
import {indicadoresReceitas} from './projecoes.js';
import {rotasTitulos} from './titulos.js';
import {rotasCentralFinanceira} from './central-financeira.js';
import {repository} from './config.js';

const hoje="(now() AT TIME ZONE 'America/Sao_Paulo')::date";
function id(value){
  if(!/^[1-9]\d{0,17}$/.test(String(value))) reject(400,'Identificador inválido.');
  return String(value);
}
function positivo(value){
  const amount=centavos(value);
  if(amount<=0n) reject(400,'O valor deve ser positivo.');
  return amount;
}
async function reference(ctx,table,value,active=true){
  const [row]=await ctx.q('SELECT * FROM '+table+' WHERE grupo_id=$1 AND id=$2'+(active?' AND ativo':'')+' FOR SHARE',[ctx.group,id(value)]);
  if(!row) reject(400,'Referência indisponível nesta família.');
  return row;
}
async function movement(ctx,account,date,value,type,description){
  dia(date);
  const [valid]=await ctx.q(`SELECT 1 FROM movimentacoes_conta WHERE conta_id=$1 AND grupo_id=$2 AND natureza='abertura' AND data_efetiva<=$3 AND $3::date<=${hoje}`,[account,ctx.group,date]);
  if(!valid) reject(400,'A data efetiva deve estar entre a abertura da conta e hoje.');
  if(!value) return null;
  const [row]=await ctx.q('INSERT INTO movimentacoes_conta(grupo_id,conta_id,natureza,data_efetiva,valor,criado_por,operacao_id,descricao) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',[ctx.group,account,type,date,decimal(value),ctx.user.id,ctx.op,description]);
  return row.id;
}
async function parcela(ctx,value){
  const [row]=await ctx.q('SELECT *,vencimento::text AS vencimento FROM parcelas_posicao WHERE grupo_id=$1 AND id=$2',[ctx.group,id(value)]);
  if(!row) reject(404,'Parcela não encontrada.');
  return row;
}
function situacaoParcela(p){
  if(centavos(p.pendente)===0n) return centavos(p.cancelado)>0n?'Cancelado':'Liquidado';
  return centavos(p.baixado)>0n?'Parcial':'Pendente';
}
async function liquidar(ctx,b){
  const p=await parcela(ctx,b.parcela_id);
  if(b.saldo_esperado!==undefined&&centavos(b.saldo_esperado)!==centavos(p.pendente))reject(409,'O saldo mudou. Confira o título novamente.');
  const legacy=b.principal===undefined;
  const discount=centavos(b.desconto||'0'),interest=centavos(b.juros||'0'),fine=centavos(b.multa||'0'),date=dia(b.data);
  const principal=legacy?positivo(b.valor)+discount:positivo(b.principal);
  const amount=principal+interest+fine-discount;
  if(amount<0n||amount>=10n**18n) reject(400,'Valor efetivo fora do intervalo permitido.');
  const [doc]=await ctx.q('SELECT pagamento_id,receita_recorrente_id,receita_recorrente_regra FROM lancamentos_financeiros WHERE id=$1',[p.documento_id]);
  const close=legacy&&b.confirmar_integral===true&&!!doc.receita_recorrente_id;
  if(b.confirmar_integral===true&&!close) reject(400,'A confirmação com diferença é exclusiva das receitas recorrentes.');
  if(centavos(p.pendente)<=0n||(!close&&principal>centavos(p.pendente))) reject(409,'Valor superior ao saldo pendente.');
  if(legacy&&discount&&(p.natureza!=='Despesa'||date>=p.vencimento)) reject(400,'Desconto de antecipação exige pagamento anterior ao vencimento.');
  const account=await reference(ctx,'contas_financeiras',b.conta_id||(legacy?p.conta_id:null));
  const method=await reference(ctx,'tipos_pagamento',b.pagamento_id||(legacy?doc.pagamento_id:null),!legacy||!!b.pagamento_id);
  if(method.exige_cartao) reject(400,'Uma baixa direta exige um meio que não utilize cartão de crédito.');
  if(doc.receita_recorrente_id&&await contaBeneficio(ctx,account)!==(doc.receita_recorrente_regra.natureza_receita==='Benefício')){
    reject(400,'Selecione uma conta compatível com a natureza da receita.');
  }
  const income=p.natureza==='Receita';
  const [item]=await ctx.q(`INSERT INTO liquidacoes(grupo_id,parcela_id,operacao_id,conta_id,data,valor,desconto,encerra_previsao,
    principal,juros,multa,pagamento_id,observacoes,comprovante)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
  [ctx.group,p.id,ctx.op,account.id,date,decimal(amount),decimal(discount),close,decimal(principal),decimal(interest),
    decimal(fine),method.id,b.observacoes?clean(b.observacoes,1000):null,b.comprovante?clean(b.comprovante,100):null]);
  const movimento_id=await movement(ctx,account.id,date,income?amount:-amount,income?'recebimento':'pagamento',p.descricao);
  const depois=await parcela(ctx,p.id);
  const result={...item,parcela_id:p.id,documento_id:p.documento_id,natureza:p.natureza,conta_id:account.id,
    pagamento_id:method.id,movimento_id,principal:decimal(principal),efetivo:decimal(amount),
    saldo_anterior:p.pendente,saldo_novo:depois.pendente,situacao_anterior:situacaoParcela(p),situacao_nova:situacaoParcela(depois)};
  return close?{...result,valor_previsto:p.valor,valor_recebido:decimal(centavos(p.efetivo)+amount),
    data_prevista:p.vencimento,data_efetiva:date}:result;
}
async function prepararDocumento(ctx,b,antes){
  if(!['Receita','Despesa'].includes(b.natureza)) reject(400,'Natureza inválida.');
  const ref=(table,value,anterior)=>reference(ctx,table,value,String(value)!==anterior);
  const method=b.pagamento_id?await ref('tipos_pagamento',b.pagamento_id,antes?.pagamento_id):null;
  const count=b.quantidade??1,total=positivo(b.valor);
  const card=method?.exige_cartao?await cartao(ctx.q,ctx.group,b.cartao_id):null;
  const account=!card&&b.conta_id?await ref('contas_financeiras',b.conta_id,antes?.conta_id):null;
  if(b.efetivar&&(!account||!method)) reject(400,'Informe a conta financeira e o meio de liquidação.');
  if(card&&((!card.ativo&&card.id!==antes?.cartao_id)||b.natureza!=='Despesa'||b.efetivar||b.previsto)) reject(400,'Compra de cartão deve gerar obrigação em fatura.');
  if(count>1&&((card&&!method.parcelamento)||(account&&await contaBeneficio(ctx,account)))) reject(400,'O meio ou a conta escolhida não permite parcelamento.');
  if(b.efetivar&&count!==1) reject(400,'Liquide as parcelas individualmente.');
  const splits=b.rateios;
  if(!Array.isArray(splits)||!splits.length||splits.some(r=>!r||typeof r!=='object')||
    splits.reduce((sum,r)=>sum+positivo(r.valor),0n)!==total) reject(400,'A soma dos rateios deve coincidir com o total.');
  const categories=new Set();
  for(const r of splits){
    const previous=antes?.rateios.find(item=>item.categoria_id===String(r.categoria_id));
    const cat=await ref('categorias',r.categoria_id,previous?.categoria_id);
    if(cat.natureza!==b.natureza||categories.has(cat.id)) reject(400,'Categoria repetida ou de natureza incompatível.');
    categories.add(cat.id);
  }
  let party=b.contraparte_id?(await ref('contrapartes',b.contraparte_id,antes?.contraparte_id)).id:null;
  if(b.nova_contraparte){
    if(party) reject(400,'Selecione ou cadastre uma contraparte.');
    const [row]=await ctx.q('INSERT INTO contrapartes(grupo_id,nome,criado_por,alterado_por,papel) VALUES($1,$2,$3,$3,$4) RETURNING id',[ctx.group,clean(b.nova_contraparte),ctx.user.id,b.natureza==='Receita'?'Pagador':'Credor']);
    party=row.id;await audit(ctx.q,ctx.user,'criar_contraparte',party);
  }
  const center=b.centro_id?(await ref('centros_custo',b.centro_id,antes?.centro_id)).id:null;
  if(b.tags!=null&&!Array.isArray(b.tags)) reject(400,'Tags inválidas.');
  const tags=[];
  for(const tag of new Set((b.tags||[]).map(id))) tags.push((await ref('tags',tag,antes?.tags.find(item=>item.id===tag)?.id)).id);
  const fields={
    descricao:clean(b.descricao,200),ocorrencia:dia(b.ocorrencia),competencia:dia(b.competencia),
    valor:decimal(total),conta_id:account?.id??null,pagamento_id:method?.id??null,contraparte_id:party,centro_id:center,
    identificador_documento:b.identificador_documento===undefined?antes?.identificador_documento??null:b.identificador_documento?clean(b.identificador_documento,100):null,
    referencia:b.referencia===undefined?antes?.referencia??null:b.referencia?clean(b.referencia,100):null,
    observacoes:b.observacoes?clean(b.observacoes,1000):null,previsto:b.previsto===true,cartao_id:card?.id??null,
    processamento:card&&b.processamento?dia(b.processamento):null,
    primeira_competencia:card&&b.primeira_competencia?dia(b.primeira_competencia+'-01'):null,
    motivo_ciclo:card&&b.primeira_competencia?clean(b.motivo_ciclo,200):null,
  };
  let parts=null;
  if(card){
    const recalcular=!antes||count!==antes.quantidade||
      ['valor','cartao_id','ocorrencia','processamento','primeira_competencia'].some(k=>fields[k]!==antes[k]);
    if(recalcular){
      if(!card.ativo) reject(409,'Selecione um cartão ativo para recalcular o parcelamento.');
      parts=await planoCompra(ctx.q,ctx.group,card,b);
      if(JSON.stringify(b.previa)!==JSON.stringify(parts.map(p=>[p.competencia,p.vencimento,p.valor,p.fechamento]))) reject(409,'Confira novamente a prévia das faturas.');
    }
  }else if(!antes||antes.cartao_id||count!==antes.quantidade||fields.valor!==antes.valor||b.vencimento!==antes.parcelas[0].vencimento){
    parts=parcelar(total,count,b.vencimento);
    if(antes&&!antes.cartao_id&&count===antes.quantidade&&b.vencimento===antes.parcelas[0].vencimento){
      parts.forEach((p,i)=>{p.vencimento=antes.parcelas[i].vencimento;});
    }
  }
  return {fields,parts,card,total,splits,tags};
}
async function gravarComplementos(ctx,doc,splits,tags){
  for(const r of splits) await ctx.q('INSERT INTO lancamentos_rateios VALUES($1,$2,$3,$4) RETURNING documento_id',[ctx.group,doc,r.categoria_id,r.valor]);
  for(const tag of tags) await ctx.q('INSERT INTO lancamentos_tags VALUES($1,$2,$3) RETURNING tag_id',[ctx.group,doc,tag]);
}
function configurarLiquidacaoAutomatica(ctx,doc,habilitada){
  return ctx.q(`UPDATE lancamentos_financeiros SET liquidacao_automatica_desde=
    CASE WHEN $3::boolean THEN coalesce(liquidacao_automatica_desde,${hoje}) END
    WHERE grupo_id=$1 AND id=$2 RETURNING id`,[ctx.group,doc,habilitada??false]);
}
async function gravarParcelas(ctx,doc,{parts,card,total,fields},{edicao=false,efetivar=false,data}={}){
  if(!parts) return;
  if(card){
    const known=await ctx.q('SELECT id,complemento,valor_confirmado FROM posicao_faturas WHERE grupo_id=$1 AND id=ANY($2::bigint[])',
      [ctx.group,parts.map(p=>p.id).filter(Boolean)]);
    const byId=new Map(known.map(f=>[f.id,f]));
    const covered=parts.reduce((sum,p)=>{
      const current=byId.get(p.id);
      if(current?.valor_confirmado==null) return sum;
      const value=centavos(p.valor),free=centavos(current.complemento);
      return sum+(value<free?value:free);
    },0n);
    if(total-covered>0n&&total-covered>centavos((await limite(ctx.q,ctx.group,card)).disponivel,true)) reject(409,'Compra excede o limite disponível.');
  }
  for(const part of parts){
    const invoice=card?await materializar(ctx,card,part):null;
    if(edicao&&invoice) await verificarDestino(ctx,invoice);
    const [row]=await ctx.q('INSERT INTO parcelas(grupo_id,documento_id,numero,vencimento,valor,fatura_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[ctx.group,doc,part.numero,part.vencimento,part.valor,invoice]);
    if(efetivar){
      const result=await liquidar(ctx,{parcela_id:row.id,data,principal:part.valor,conta_id:fields.conta_id,pagamento_id:fields.pagamento_id});
      await audit(ctx.q,ctx.user,'liquidar',result.id,{operacao:ctx.op,...result});
    }
  }
}
async function verificarDestino(ctx,invoice){
  const [vinculo]=await ctx.q(`SELECT 1 FROM eventos_fatura WHERE grupo_id=$1 AND
    ((fatura_id=$2 AND (valor<0 OR tipo='Reversão de pagamento')) OR
     (origem_id=$2 AND tipo IN ('Reclassificação','Principal refinanciado'))) LIMIT 1`,[ctx.group,invoice]);
  if(vinculo) reject(409,'A fatura de destino tem operações financeiras vinculadas.');
}
async function saveOccurrence(ctx,series,item){
  const {id,parcela_id,valor,excecao=false}=item;
  const bind=[ctx.group,series,item.competencia+'-01',item.descricao,item.ocorrencia,valor,item.conta_id,
    item.pagamento_id,item.contraparte_id,item.observacoes,item.cartao_id,item.dia_vencimento];
  let documentId=id;
  if(id){
    await ctx.q(`UPDATE lancamentos_financeiros SET descricao=$4,ocorrencia=$5,valor=$6,conta_id=$7,pagamento_id=$8,
      contraparte_id=$9,observacoes=$10,cartao_id=$11,recorrencia_dia=$12,recorrencia_excecao=$13,recorrencia_suprimida=false,
      liquidacao_automatica_desde=CASE WHEN $15::boolean THEN coalesce(liquidacao_automatica_desde,${hoje}) END
      WHERE grupo_id=$1 AND recorrencia_id=$2 AND recorrencia_competencia=$3 AND id=$14 RETURNING id`,
    [...bind,excecao,id,item.liquidar_automaticamente??false]);
    await ctx.q('DELETE FROM lancamentos_rateios WHERE grupo_id=$1 AND documento_id=$2 RETURNING documento_id',[ctx.group,id]);
  }else{
    const [operation]=await ctx.q(`INSERT INTO operacoes_financeiras(grupo_id,chave,assinatura,tipo,criado_por)
      VALUES($1,$2,$3,'gerar_despesa_recorrente',$4) RETURNING id`,[ctx.group,randomUUID(),series+':'+item.competencia,ctx.user.id]);
    const [doc]=await ctx.q(`INSERT INTO lancamentos_financeiros(grupo_id,recorrencia_id,recorrencia_competencia,descricao,
      ocorrencia,valor,conta_id,pagamento_id,contraparte_id,observacoes,cartao_id,recorrencia_dia,operacao_id,competencia,natureza,previsto)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$3,'Despesa',false) RETURNING id`,[...bind,operation.id]);
    documentId=doc.id;
    await ctx.q('UPDATE operacoes_financeiras SET resultado=$1 WHERE id=$2 RETURNING id',[JSON.stringify(doc),operation.id]);
  }
  await gravarComplementos(ctx,documentId,[{categoria_id:item.categoria_id,valor}],[]);
  if(!id&&item.liquidar_automaticamente) await configurarLiquidacaoAutomatica(ctx,documentId,true);
  let invoice=null;
  if(item.cartao_id&&!item.manter_fatura){
    invoice=await materializar(ctx,{id:item.cartao_id},item.parte);
    await verificarDestino(ctx,invoice);
  }
  if(id){
    await ctx.q(`UPDATE parcelas SET vencimento=$1,valor=$2,cancelado=0,fatura_id=CASE WHEN $3 THEN fatura_id ELSE $4 END
      WHERE id=$5 RETURNING id`,[item.parte.vencimento,valor,!!item.manter_fatura,invoice,parcela_id]);
  }else{
    await ctx.q('INSERT INTO parcelas(grupo_id,documento_id,numero,vencimento,valor,fatura_id) VALUES($1,$2,1,$3,$4,$5) RETURNING id',
      [ctx.group,documentId,item.parte.vencimento,valor,invoice]);
    await audit(ctx.q,ctx.user,'gerar_titulo_recorrente',documentId,{serie:series,natureza:'Despesa',valor,vencimento:item.parte.vencimento});
  }
  return {documento_id:documentId,fatura_id:invoice};
}
async function saveIncomeOccurrence(ctx,series,item){
  const {id,parcela_id,valor}=item;
  const fields={descricao:item.descricao,ocorrencia:item.ocorrencia,valor,conta_id:item.conta_id,
    pagamento_id:item.pagamento_id,contraparte_id:item.contraparte_id,observacoes:item.observacoes,
    receita_recorrente_regra:JSON.stringify(item.regra),receita_recorrente_memoria:item.memoria?JSON.stringify(item.memoria):null,
    receita_recorrente_excecao:item.excecao??false,receita_recorrente_suprimida:false};
  const keys=Object.keys(fields),bind=[ctx.group,series,item.competencia+'-01',...Object.values(fields)];
  const params=keys.map((_,i)=>'$'+(i+4));
  let documentId=id;
  if(id){
    const [updated]=await ctx.q(`UPDATE lancamentos_financeiros SET ${keys.map((key,i)=>key+'='+params[i]).join(',')}
      WHERE grupo_id=$1 AND receita_recorrente_id=$2 AND receita_recorrente_competencia=$3
        AND id=$${bind.length+1} RETURNING id`,[...bind,id]);
    if(!updated) reject(409,'Lançamento fora da recorrência.');
    await removerVinculos(ctx,id,false);
    await ctx.q('UPDATE parcelas SET vencimento=$1,valor=$2,cancelado=0 WHERE id=$3 AND documento_id=$4 RETURNING id',
      [item.parte.vencimento,valor,parcela_id,id]);
  }else{
    const [operation]=await ctx.q(`INSERT INTO operacoes_financeiras(grupo_id,chave,assinatura,tipo,criado_por)
      VALUES($1,$2,$3,'gerar_receita_recorrente',$4) RETURNING id`,[ctx.group,randomUUID(),series+':'+item.competencia,ctx.user.id]);
    const [doc]=await ctx.q(`INSERT INTO lancamentos_financeiros(grupo_id,receita_recorrente_id,receita_recorrente_competencia,
      ${keys.join(',')},operacao_id,competencia,natureza,previsto)
      VALUES($1,$2,$3,${params.join(',')},$${bind.length+1},$3,'Receita',false) RETURNING id`,[...bind,operation.id]);
    documentId=doc.id;
    await gravarParcelas(ctx,doc.id,{parts:[item.parte]});
    await ctx.q('UPDATE operacoes_financeiras SET resultado=$1 WHERE id=$2 RETURNING id',[JSON.stringify(doc),operation.id]);
    await audit(ctx.q,ctx.user,'gerar_titulo_recorrente',documentId,{serie:series,natureza:'Receita',valor,vencimento:item.parte.vencimento});
  }
  await gravarComplementos(ctx,documentId,[{categoria_id:item.categoria_id,valor}],[]);
  if(id||item.regra.liquidar_automaticamente) await configurarLiquidacaoAutomatica(ctx,documentId,item.regra.liquidar_automaticamente);
  return {documento_id:documentId};
}

async function lancar(ctx,b){
  const prep=await prepararDocumento(ctx,b);
  const params=[ctx.group,ctx.op,b.natureza,...Object.values(prep.fields)];
  const [doc]=await ctx.q('INSERT INTO lancamentos_financeiros(grupo_id,operacao_id,natureza,'+
    Object.keys(prep.fields).join(',')+') VALUES('+params.map((_,i)=>'$'+(i+1)).join(',')+') RETURNING id',params);
  await gravarComplementos(ctx,doc.id,prep.splits,prep.tags);
  await gravarParcelas(ctx,doc.id,prep,{efetivar:b.efetivar,data:b.data});
  await audit(ctx.q,ctx.user,'incluir_titulo',doc.id,{valor:prep.fields.valor,descricao:prep.fields.descricao,
    situacao_nova:b.efetivar?'Liquidado':'Pendente',documento_id:doc.id,operacao:ctx.op});
  if(prep.parts.length>1) await audit(ctx.q,ctx.user,'gerar_parcelas',doc.id,{quantidade:prep.parts.length,valor:prep.fields.valor});
  if(prep.fields.primeira_competencia) await audit(ctx.q,ctx.user,'atribuir_primeira_fatura',doc.id,{competencia:b.primeira_competencia,motivo:prep.fields.motivo_ciclo});
  return doc;
}
async function estornar(ctx,b,compra=false){
  const [l]=await ctx.q(`SELECT l.*,l.data::text AS data,m.conciliacao_id FROM liquidacoes l
    LEFT JOIN movimentacoes_conta m ON m.operacao_id=l.operacao_id AND m.conta_id=l.conta_id
    WHERE l.grupo_id=$1 AND l.id=$2`,[ctx.group,id(b.liquidacao_id)]);
  if(!l||l.estorno_id) reject(409,'Baixa indisponível para estorno.');
  if(l.conciliacao_id) reject(409,'O movimento está conciliado.');
  if(!compra&&(await ctx.q("SELECT 1 FROM operacoes_financeiras WHERE id=$1 AND tipo='comprar_vista'",[l.operacao_id])).length) reject(409,'Cancele a compra em Compras à Vista.');
  const date=dia(b.data),reason=clean(b.justificativa,300);
  if(date<l.data) reject(400,'O estorno deve ocorrer a partir da data da baixa.');
  const p=await parcela(ctx,l.parcela_id);
  const movimento_id=await movement(ctx,l.conta_id,date,centavos(l.valor)*(p.natureza==='Receita'?-1n:1n),'estorno',reason);
  await ctx.q('UPDATE liquidacoes SET estorno_id=$1 WHERE id=$2 RETURNING id',[ctx.op,l.id]);
  const depois=await parcela(ctx,p.id);
  return {id:l.id,parcela_id:p.id,documento_id:p.documento_id,natureza:p.natureza,conta_id:l.conta_id,
    pagamento_id:l.pagamento_id,principal:l.principal,efetivo:l.valor,movimento_id,data:date,
    saldo_anterior:p.pendente,saldo_novo:depois.pendente,situacao_anterior:situacaoParcela(p),situacao_nova:situacaoParcela(depois),justificativa:reason};
}
async function alterarParcela(ctx,b,cancel){
  const p=await parcela(ctx,b.parcela_id),reason=clean(b.justificativa,300);
  if(centavos(p.pendente)<=0n) reject(409,'Parcela encerrada.');
  if(cancel){
    if(centavos(p.baixado)>0n) reject(409,'Estorne as liquidações vigentes antes de cancelar o título.');
    await ctx.q('UPDATE parcelas SET cancelado=cancelado+$1 WHERE id=$2 RETURNING id',[p.pendente,p.id]);
  }
  else {
    const [doc]=await ctx.q('SELECT recorrencia_id,receita_recorrente_id FROM lancamentos_financeiros WHERE id=$1',[p.documento_id]);
    if(doc.receita_recorrente_id) reject(409,'Use Alterar receita recorrente para reprogramar este recebimento.');
    if(doc.recorrencia_id) reject(409,'Use Alterar despesa recorrente para reprogramar esta cobrança.');
    if(centavos(p.baixado)||centavos(p.cancelado)) reject(409,'Parcela com histórico financeiro.');
    await ctx.q('UPDATE parcelas SET vencimento=$1 WHERE id=$2 RETURNING id',[dia(b.data),p.id]);
  }
  return {id:p.id,parcela_id:p.id,documento_id:p.documento_id,natureza:p.natureza,
    anterior:p.vencimento,novo:cancel?null:b.data,valor:cancel?p.pendente:undefined,justificativa:reason,
    situacao_anterior:situacaoParcela(p),situacao_nova:cancel?'Cancelado':situacaoParcela(p)};
}
async function transferir(ctx,b){
  const scheduled=b.agendar===true;
  const origin=await reference(ctx,'contas_financeiras',b.origem),dest=await reference(ctx,'contas_financeiras',b.destino);
  if(origin.id===dest.id) reject(400,'Escolha duas contas diferentes.');
  if(await contaBeneficio(ctx,origin)!==await contaBeneficio(ctx,dest)) reject(400,'As contas da transferência devem ter a mesma natureza de recurso.');
  const [row]=await ctx.q('INSERT INTO transferencias(grupo_id,origem,destino,valor,data,descricao,situacao) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',[ctx.group,origin.id,dest.id,decimal(positivo(b.valor)),dia(b.data),clean(b.descricao,200),'Agendada']);
  if(!scheduled) await concluirTransferencia(ctx,{id:row.id,data:b.data},false);
  return row;
}
async function concluirTransferencia(ctx,b,cancel){
  const [r]=await ctx.q("SELECT * FROM transferencias WHERE grupo_id=$1 AND id=$2 AND situacao='Agendada'",[ctx.group,id(b.id)]);
  if(!r) reject(409,'Transferência indisponível.');
  if(!cancel){
    for(const [account,sign] of [[r.origem,-1n],[r.destino,1n]]){
      await reference(ctx,'contas_financeiras',account);
      await movement(ctx,account,dia(b.data),sign*centavos(r.valor),'transferencia',r.descricao);
    }
  }
  await ctx.q('UPDATE transferencias SET situacao=$1 WHERE id=$2 RETURNING id',[cancel?'Cancelada':'Efetivada',r.id]);
  return {id:r.id};
}
async function ajustar(ctx,b){
  const account=await reference(ctx,'contas_financeiras',b.conta_id),value=centavos(b.valor,true),reason=clean(b.justificativa,300);
  if(!value) reject(400,'Informe a diferença a ajustar.');
  await movement(ctx,account.id,dia(b.data),value,'ajuste',reason);
  return {id:ctx.op,justificativa:reason};
}
async function conciliar(ctx,b){
  const account=await reference(ctx,'contas_financeiras',b.conta_id,false),date=dia(b.data);
  const informed=decimal(centavos(b.informado,true));
  if(!Array.isArray(b.movimentos)||!b.movimentos.length) reject(400,'Selecione os movimentos conferidos.');
  const ids=[...new Set(b.movimentos.map(id))];
  const [r]=await ctx.q(`INSERT INTO conciliacoes(grupo_id,conta_id,operacao_id,data,informado,calculado)
    SELECT $1,$2,$3,$4,$5,coalesce(sum(valor),0) FROM movimentacoes_conta WHERE grupo_id=$1 AND conta_id=$2 AND data_efetiva<=$4
    RETURNING id,calculado,informado-calculado AS diferenca`,[ctx.group,account.id,ctx.op,date,informed]);
  const changed=await ctx.q('UPDATE movimentacoes_conta SET conciliacao_id=$1 WHERE grupo_id=$2 AND conta_id=$3 AND data_efetiva<=$4 AND id=ANY($5::bigint[]) AND conciliacao_id IS NULL RETURNING id',[r.id,ctx.group,account.id,date,ids]);
  if(changed.length!==ids.length) reject(409,'Seleção inválida ou já conciliada.');
  return r;
}
const comprasSQL = `SELECT d.id,d.xmin::text AS versao,d.descricao,d.ocorrencia::text AS data,d.competencia::text,d.valor,
 d.conta_id,d.pagamento_id,d.contraparte_id,d.observacoes,r.categoria_id,p.id AS parcela_id,
 l.id AS liquidacao_id,l.estorno_id,m.conciliacao_id,m.id AS movimento_id
 FROM lancamentos_financeiros d JOIN operacoes_financeiras o ON o.id=d.operacao_id
 JOIN lancamentos_rateios r ON r.documento_id=d.id JOIN parcelas p ON p.documento_id=d.id
 JOIN liquidacoes l ON l.operacao_id=o.id JOIN movimentacoes_conta m ON m.operacao_id=o.id
 WHERE d.grupo_id=$1 AND o.tipo='comprar_vista'`;
async function validarCompra(ctx,b){
  const meio=await reference(ctx,'tipos_pagamento',b.pagamento_id);
  if(meio.exige_cartao||!meio.imediato) reject(400,'Selecione um meio de pagamento imediato.');
}
async function comprarVista(ctx,b){
  await validarCompra(ctx,b);
  return lancar(ctx,{natureza:'Despesa',descricao:b.descricao,conta_id:b.conta_id,pagamento_id:b.pagamento_id,
    contraparte_id:b.contraparte_id,observacoes:b.observacoes,valor:b.valor,data:b.data,
    ocorrencia:b.data,competencia:b.data,vencimento:b.data,efetivar:true,rateios:[{categoria_id:b.categoria_id,valor:b.valor}]});
}
async function manterCompra(ctx,b,cancelar){
  const [antes]=await ctx.q(comprasSQL+' AND d.id=$2',[ctx.group,id(b.id)]);
  if(!antes||antes.estorno_id||antes.conciliacao_id||antes.versao!==b.versao) reject(409,'Compra alterada, cancelada ou conciliada. Atualize a consulta.');
  if(cancelar){
    await estornar(ctx,{liquidacao_id:antes.liquidacao_id,data:antes.data,justificativa:b.justificativa},true);
    await alterarParcela(ctx,{parcela_id:antes.parcela_id,justificativa:b.justificativa},true);
    return {id:antes.id,antes,justificativa:b.justificativa};
  }
  await validarCompra(ctx,b);
  const conta=await reference(ctx,'contas_financeiras',b.conta_id);
  const categoria=await reference(ctx,'categorias',b.categoria_id);
  if(categoria.natureza!=='Despesa') reject(400,'Selecione uma categoria de despesa.');
  const credor=b.contraparte_id?(await reference(ctx,'contrapartes',b.contraparte_id)).id:null;
  const valor=decimal(positivo(b.valor)),data=dia(b.data),descricao=clean(b.descricao,200);
  const observacoes=b.observacoes?clean(b.observacoes,1000):null;
  if(!(await ctx.q(`SELECT 1 FROM movimentacoes_conta WHERE conta_id=$1 AND natureza='abertura' AND data_efetiva<=$2 AND $2::date<=${hoje}`,[conta.id,data])).length) reject(400,'Data fora do período da conta.');
  await ctx.q('UPDATE lancamentos_financeiros SET descricao=$2,valor=$3,conta_id=$4,pagamento_id=$5,ocorrencia=$6,competencia=$6,contraparte_id=$7,observacoes=$8 WHERE id=$1 RETURNING id',[antes.id,descricao,valor,conta.id,b.pagamento_id,data,credor,observacoes]);
  await ctx.q('UPDATE lancamentos_rateios SET valor=$2,categoria_id=$3 WHERE documento_id=$1 RETURNING documento_id',[antes.id,valor,categoria.id]);
  await ctx.q('UPDATE parcelas SET vencimento=$2,valor=$3 WHERE id=$1 RETURNING id',[antes.parcela_id,data,valor]);
  await ctx.q('UPDATE liquidacoes SET conta_id=$2,data=$3,valor=$4,principal=$4,pagamento_id=$5 WHERE id=$1 RETURNING id',
    [antes.liquidacao_id,conta.id,data,valor,b.pagamento_id]);
  await ctx.q('UPDATE movimentacoes_conta SET conta_id=$2,data_efetiva=$3,valor=-($4::numeric),descricao=$5 WHERE id=$1 RETURNING id',[antes.movimento_id,conta.id,data,valor,descricao]);
  return {id:antes.id,antes,depois:{descricao,valor,data,conta_id:conta.id,categoria_id:categoria.id,pagamento_id:b.pagamento_id,contraparte_id:credor,observacoes}};
}
async function versaoDocumento(ctx,b){
  const doc=await documento(ctx.q,ctx.group,id(b.id));
  if(doc.versao!==b.versao) reject(409,'Documento atualizado. Reabra o registro.');
  return doc;
}
async function removerVinculos(ctx,doc,parcelas){
  const bind=[ctx.group,doc];
  if(parcelas) await ctx.q('DELETE FROM parcelas WHERE grupo_id=$1 AND documento_id=$2 RETURNING id',bind);
  await ctx.q('DELETE FROM lancamentos_rateios WHERE grupo_id=$1 AND documento_id=$2 RETURNING documento_id',bind);
  await ctx.q('DELETE FROM lancamentos_tags WHERE grupo_id=$1 AND documento_id=$2 RETURNING documento_id',bind);
}
async function deleteDocument(ctx,id){
  if((await ctx.q('SELECT 1 FROM objetivos WHERE grupo_id=$1 AND (documento_id=$2 OR entrada_id=$2)',[ctx.group,id])).length)
    reject(409,'Documento vinculado ao planejamento. Utilize o cancelamento de parcelas.');
  await removerVinculos(ctx,id,true);
  await ctx.q('DELETE FROM lancamentos_financeiros WHERE grupo_id=$1 AND id=$2 RETURNING id',[ctx.group,id]);
}
async function alterarDocumento(ctx,b){
  const antes=await versaoDocumento(ctx,b);
  if(antes.receita_recorrente_id) reject(409,'Informe o alcance da alteração da receita recorrente.');
  if(antes.recorrencia_id) reject(409,'Informe o alcance da alteração da despesa recorrente.');
  const motivo=impedimento(antes);
  if(!antes.edicao) reject(409,motivo||'Somente documentos pendentes podem ser alterados.');
  const descritiva=['chave','id','versao','descricao','observacoes','identificador_documento','referencia'];
  const apenasDescricao=Object.keys(b).every(k=>descritiva.includes(k)||k==='origem'&&b.origem==='Central Financeira');
  if(antes.edicao==='descritiva'&&!apenasDescricao) reject(409,motivo+' Apenas descrição e observações podem ser alteradas.');
  const bind=[ctx.group,antes.id];
  if(apenasDescricao){
    if(descritiva.slice(3).every(key=>b[key]===undefined)) reject(400,'Informe os dados de identificação ou as observações.');
    const descricao=b.descricao===undefined?antes.descricao:clean(b.descricao,200);
    const observacoes=b.observacoes===undefined?antes.observacoes:b.observacoes?clean(b.observacoes,1000):null;
    const metadata=['identificador_documento','referencia'].map(key=>b[key]===undefined?antes[key]:b[key]?clean(b[key],100):null);
    await ctx.q(`UPDATE lancamentos_financeiros SET descricao=$3,observacoes=$4,identificador_documento=$5,referencia=$6
      WHERE grupo_id=$1 AND id=$2 RETURNING id`,[...bind,descricao,observacoes,...metadata]);
  }else{
    if(b.efetivar||b.previsto||(b.natureza&&b.natureza!==antes.natureza)) reject(400,'A alteração deve preservar a natureza e a situação pendente.');
    const prep=await prepararDocumento(ctx,{...b,natureza:antes.natureza},antes);
    const fields=Object.keys(prep.fields).map((k,i)=>k+'=$'+(i+3));
    await ctx.q('UPDATE lancamentos_financeiros SET '+fields.join(',')+' WHERE grupo_id=$1 AND id=$2 RETURNING id',
      [...bind,...Object.values(prep.fields)]);
    await removerVinculos(ctx,antes.id,Boolean(prep.parts));
    await gravarComplementos(ctx,antes.id,prep.splits,prep.tags);
    await gravarParcelas(ctx,antes.id,prep,{edicao:true});
  }
  const depois=await documento(ctx.q,...bind);
  await audit(ctx.q,ctx.user,'alterar_documento',antes.id,{operacao:ctx.op,antes,depois,...(ctx.origem&&{origem:ctx.origem})});
  return {id:antes.id,versao:depois.versao};
}
async function excluirDocumento({q,user,req}){
  const ctx={q,user,group:user.grupo_id};
  await bloquearManutencao(q,ctx.group);
  const antes=await versaoDocumento(ctx,{id:req.params.id,versao:req.body?.versao});
  if(antes.recorrencia_id||antes.receita_recorrente_id) reject(409,'Lançamentos recorrentes devem permanecer vinculados ao histórico da série.');
  if(antes.edicao!=='integral') reject(409,impedimento(antes)||'Somente documentos pendentes podem ser excluídos.');
  if((await q('SELECT 1 FROM movimentacoes_conta WHERE grupo_id=$1 AND operacao_id=$2',[ctx.group,antes.operacao_id])).length){
    reject(409,'O documento possui movimentações financeiras.');
  }
  try{
    await deleteDocument(ctx,antes.id);
  }catch(error){
    if(error.original?.code==='23503') reject(409,'Existem registros financeiros vinculados ao documento.');
    throw error;
  }
  await audit(q,user,'excluir_documento',antes.id,{entidade:'lancamentos_financeiros',antes,
    ...(req.body?.origem==='Central Financeira'&&{origem:req.body.origem})});
  return {id:antes.id};
}
async function excluirTransferencia({q,user,req}){
  await bloquearManutencao(q,user.grupo_id);
  const bind=[user.grupo_id,id(req.params.id)];
  const [antes]=await q('SELECT * FROM transferencias WHERE grupo_id=$1 AND id=$2 FOR UPDATE',bind);
  if(!antes) reject(404,'Transferência não encontrada.');
  if(antes.situacao!=='Agendada') reject(409,'Somente transferências agendadas podem ser excluídas.');
  await q('DELETE FROM transferencias WHERE grupo_id=$1 AND id=$2 RETURNING id',bind);
  await audit(q,user,'excluir_transferencia',antes.id,{entidade:'transferencias',antes});
  return {id:antes.id};
}
const recurring=recurringService({reference,saveOccurrence,deleteOccurrence:deleteDocument});
const incomeRecurring=recurringService({reference,saveOccurrence:saveIncomeOccurrence,deleteOccurrence:deleteDocument,
  revenue:true,readIndicators:indicadoresReceitas});
export async function processarRecorrencias(db,current,report){
  await recurring.run(db,current,report);
  await incomeRecurring.run(db,current,report);
  await liquidarRecorrencias(db,report);
}
const debitosAutomaticos=`SELECT p.id,p.parcela_id,p.saldo::text,p.vencimento::text,p.grupo_id,p.conta_id,p.pagamento_id,
  coalesce(e.criado_por,r.criado_por) AS usuario_id
  FROM titulos_financeiros_posicao p JOIN lancamentos_financeiros d ON d.id=p.documento_id
  LEFT JOIN despesas_recorrentes e ON e.id=d.recorrencia_id LEFT JOIN receitas_recorrentes r ON r.id=d.receita_recorrente_id
  WHERE p.parcela_id IS NOT NULL AND p.saldo>0 AND NOT p.cancelado
    AND p.vencimento BETWEEN d.liquidacao_automatica_desde AND ${hoje}
    AND NOT EXISTS(SELECT 1 FROM liquidacoes l WHERE l.parcela_id=p.parcela_id)`;
export async function liquidarRecorrencias(db,report=console.error){
  const candidatos=await repository(db)(debitosAutomaticos+' ORDER BY p.grupo_id,p.vencimento,p.id');
  for(const item of candidatos){
    try{
      await db.transaction(async tx=>{
        const q=repository(db,tx);
        const [user]=await q(`SELECT u.id,g.grupo_id,g.perfil FROM usuarios u JOIN usuarios_grupos g ON g.usuario_id=u.id
          WHERE u.id=$1 AND g.grupo_id=$2 AND u.ativo AND g.ativo AND NOT u.trocar_senha FOR UPDATE OF u,g`,[item.usuario_id,item.grupo_id]);
        if(!user)return;
        await exigirPermissao(q,user,'movimentar');
        await bloquearManutencao(q,item.grupo_id);
        const [p]=await q(debitosAutomaticos+' AND p.grupo_id=$1 AND p.id=$2',[item.grupo_id,item.id]);
        if(!p)return;
        const [op]=await q(`INSERT INTO operacoes_financeiras(grupo_id,chave,assinatura,tipo,criado_por)
          VALUES($1,$2,$3,'liquidar',$4) RETURNING id`,[p.grupo_id,randomUUID(),'recorrencia:'+p.id,user.id]);
        const result=await liquidar({q,user,group:p.grupo_id,op:op.id},{parcela_id:p.parcela_id,data:p.vencimento,
          conta_id:p.conta_id,pagamento_id:p.pagamento_id,principal:p.saldo});
        await q('UPDATE operacoes_financeiras SET resultado=$1 WHERE id=$2 RETURNING id',[JSON.stringify(result),op.id]);
        await audit(q,user,'liquidar',result.id,{...result,operacao:op.id,automatico:true});
      });
    }catch(error){report('Falha na liquidação automática de '+item.id,error);}
  }
}
const cards=comandosCartao({movement,reference,positivo});
async function liquidarFatura(ctx,b){
  const [before]=await ctx.q(`SELECT f.saldo,f.pago,f.estado,f.valor_confirmado,c.modalidade FROM posicao_faturas f
    JOIN cartoes_credito c ON c.id=f.cartao_id WHERE f.grupo_id=$1 AND f.id=$2`,[ctx.group,id(b.fatura_id)]);
  if(!before)reject(404,'Fatura não encontrada.');
  if(b.saldo_esperado!==undefined&&centavos(b.saldo_esperado)!==centavos(before.saldo,true))reject(409,'O saldo mudou. Confira a fatura novamente.');
  if(ctx.origem&&before.estado==='Aberta'&&before.modalidade==='Consolidado'&&before.valor_confirmado==null){
    reject(409,'Informe e confirme o valor da fatura consolidada antes de pagar.');
  }
  const result=await cards.pagar_fatura(ctx,{...b,pagamento_id:id(b.pagamento_id),conta_id:id(b.conta_id)});
  const after=centavos(before.saldo,true)-centavos(result.efetivo);
  return {...result,saldo_anterior:before.saldo,saldo_novo:decimal(after),
    situacao_anterior:centavos(before.pago)>0n?'Parcial':'Pendente',situacao_nova:after===0n?'Liquidado':'Parcial'};
}
async function liquidarLote(ctx,b){
  if(!['Receita','Despesa'].includes(b.natureza)||!Array.isArray(b.titulos)||!b.titulos.length||b.titulos.length>100||
    b.titulos.some(item=>!item||typeof item.id!=='string')||new Set(b.titulos.map(item=>item.id)).size!==b.titulos.length){
    reject(400,'Selecione de 1 a 100 títulos distintos.');
  }
  const ids=b.titulos.map(item=>item.id);
  const titulos=await ctx.q(`SELECT id,parcela_id,fatura_id,saldo FROM titulos_financeiros_posicao
    WHERE grupo_id=$1 AND natureza=$2 AND id=ANY($3::text[]) AND saldo>0 AND NOT cancelado
    ORDER BY fatura_id NULLS LAST,parcela_id`,[ctx.group,b.natureza,ids]);
  const confirmation=new Map(b.titulos.map(item=>[item.id,item]));
  const principal=item=>positivo(item.principal??item.saldo);
  if(titulos.length!==ids.length||titulos.some(item=>{
    const reviewed=confirmation.get(item.id),balance=positivo(reviewed.saldo);
    return centavos(item.saldo)!==balance||principal(reviewed)>balance;
  })){
    reject(409,'A seleção ou os saldos do lote mudaram. Confira os títulos novamente.');
  }
  const details=titulos.map(item=>{
    const reviewed=confirmation.get(item.id),value=principal(reviewed);
    const adjustments=['juros','multa','desconto'].map(key=>centavos(reviewed[key]??'0'));
    const [juros,multa,desconto]=adjustments,efetivo=value+juros+multa-desconto;
    if(efetivo<0n||item.fatura_id&&adjustments.some(value=>value>0n))reject(400,'Ajuste inválido para o título selecionado.');
    return {item,valor:decimal(value),efetivo,juros:decimal(juros),multa:decimal(multa),desconto:decimal(desconto)};
  });
  const total=details.reduce((sum,item)=>sum+item.efetivo,0n);
  if(total!==centavos(b.total,false,18))reject(409,'O total do lote mudou. Confira os valores individuais.');
  const resultados=[];
  for(const {item,valor,juros,multa,desconto} of details){
    const type=item.fatura_id?'pagar_fatura':'liquidar';
    const [op]=await ctx.q(`INSERT INTO operacoes_financeiras(grupo_id,chave,assinatura,tipo,criado_por)
      VALUES($1,$2,$3,$4,$5) RETURNING id`,[ctx.group,randomUUID(),ctx.op+':'+item.id,type,ctx.user.id]);
    const dados={data:b.data,conta_id:id(b.conta_id),pagamento_id:id(b.pagamento_id)};
    const result=item.fatura_id
      ?await liquidarFatura({...ctx,op:op.id},{...dados,fatura_id:item.fatura_id,valor})
      :await liquidar({...ctx,op:op.id},{...dados,parcela_id:item.parcela_id,principal:valor,juros,multa,desconto});
    await ctx.q('UPDATE operacoes_financeiras SET resultado=$1 WHERE id=$2 RETURNING id',[JSON.stringify(result),op.id]);
    await audit(ctx.q,ctx.user,type,result.id,{...result,operacao:op.id,lote:ctx.op,...(ctx.origem&&{origem:ctx.origem})});
    resultados.push({titulo:item.id,liquidacao:result.id,operacao:op.id,movimento:result.movimento_id});
  }
  return {id:ctx.op,total:decimal(total),resultados};
}
const commands={...comandosObjetivos(lancar,{recurring,incomeRecurring}),planejar,classificar_fatura_previsoes:classificarFatura,
  ...recurring.commands,...incomeRecurring.commands,...cards,lancar,liquidar,estornar,liquidar_lote:liquidarLote,transferir,ajustar,conciliar,
 central_gerar_despesa:recurring.gerarOcorrencia,central_gerar_receita:incomeRecurring.gerarOcorrencia,
 liquidar_fatura:liquidarFatura,
 alterar_documento:alterarDocumento,
 comprar_vista:comprarVista,alterar_compra:(c,b)=>manterCompra(c,b,false),cancelar_compra:(c,b)=>manterCompra(c,b,true),
 cancelar:(c,b)=>alterarParcela(c,b,true),reprogramar:(c,b)=>alterarParcela(c,b,false),
 efetivar_transferencia:(c,b)=>concluirTransferencia(c,b,false),cancelar_transferencia:(c,b)=>concluirTransferencia(c,b,true)};
async function command({q,user,req}){
  const type=req.params.tipo,b=req.body,group=user.grupo_id;
  if(!Object.hasOwn(commands,type)) reject(404,'Operação desconhecida.');
  await exigirPermissao(q,user,'movimentar');
  if(!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(b?.chave??'')) reject(400,'Chave de operação inválida.');
  await bloquearManutencao(q,group);
  const signature=digest(JSON.stringify([type,b]));
  const [old]=await q('SELECT assinatura,resultado FROM operacoes_financeiras WHERE grupo_id=$1 AND chave=$2',[group,b.chave]);
  if(old){if(old.assinatura!==signature) reject(409,'Chave utilizada para outro pedido.');return old.resultado;}
  const [op]=await q('INSERT INTO operacoes_financeiras(grupo_id,chave,assinatura,tipo,criado_por) VALUES($1,$2,$3,$4,$5) RETURNING id',[group,b.chave,signature,type,user.id]);
  const origem=b.origem==='Central Financeira'||type.startsWith('central_')?'Central Financeira':null;
  const result=await commands[type]({q,user,group,op:op.id,origem},b);
  await q('UPDATE operacoes_financeiras SET resultado=$1 WHERE id=$2 RETURNING id',[JSON.stringify(result),op.id]);
  if(type!=='alterar_documento') await audit(q,user,type,result.id,{operacao:op.id,...result,...(origem&&{origem})});
  return result;
}
export function financialRoutes(api,handle){
  rotasCartao(api,handle);
  rotasTitulos(api,handle);
  rotasCentralFinanceira(api,handle,{recurring,incomeRecurring});
  rotasObjetivos(api,handle,{recurring,incomeRecurring}); rotasAvisos(api,handle);
  api.get('/financeiro/planejamento',handle(planejamento));
  api.post('/financeiro/previsoes/previa',handle(async({q,user,req})=>{
    await exigirPermissao(q,user,'consultar');
    await bloquearManutencao(q,user.grupo_id,{leitura:true});
    return previaPrevisao(q,user.grupo_id,req.body??{});
  }));
  api.get('/cartoes/faturas/:id/classificacao-previsoes',handle(async({q,user,req})=>{
    await exigirPermissao(q,user,'consultar');
    return classificacaoFatura(q,user.grupo_id,id(req.params.id));
  }));
  api.get('/financeiro/previsoes/:id/historico',handle(async({q,user,req})=>{
    await exigirPermissao(q,user,'consultar');
    const target=id(req.params.id);
    return q(`SELECT a.id,a.operacao,a.instante,a.detalhes,u.nome AS usuario
      FROM auditoria a JOIN usuarios u ON u.id=a.usuario_id
      JOIN planos p ON p.id=$2::bigint AND p.grupo_id=a.grupo_id AND p.tipo='previsao'
      WHERE a.grupo_id=$1 AND a.alvo=p.id::text AND a.operacao='planejar' ORDER BY a.id DESC`,[user.grupo_id,target]);
  }));
  api.get('/financeiro/orcamentos',handle(listarOrcamentos));
  recurring.routes(api,handle);
  rotasCalendario(api,handle);
  incomeRecurring.routes(api,handle);
  api.get('/financeiro/compras-vista',handle(({q,user,req})=>{
    const params=[user.grupo_id];
    const periodo=condicaoCompetencia('d.competencia',params,lerCompetencia(req.query));
    return q(comprasSQL+periodo+' ORDER BY d.ocorrencia DESC,d.id DESC',params);
  }));
  api.post('/financeiro/:tipo',handle(command));
  api.get('/financeiro/parcelas',handle(({q,user,req})=>{
    const natureza=req.query.natureza??null;
    if(natureza!==null&&!['Despesa','Receita'].includes(natureza))reject(400,'Natureza inválida.');
    return parcelasDiretas(q,user.grupo_id,natureza,lerCompetencia(req.query));
  }));
  api.get('/financeiro/despesas',handle(async({q,user,req})=>{
    const grupo=user.grupo_id;
    await bloquearManutencao(q,grupo,{leitura:true});
    const competencia=lerCompetencia(req.query);
    return [...await parcelasDiretas(q,grupo,'Despesa',competencia),...await comprasCartao(q,grupo,competencia)];
  }));
  api.get('/financeiro/transferencias',handle(({q,user})=>q('SELECT *,data::text AS data FROM transferencias t WHERE grupo_id=$1 ORDER BY t.data DESC,id DESC',[user.grupo_id])));
  api.delete('/financeiro/transferencias/:id',handle(excluirTransferencia,{exclusao:true}));
  api.get('/financeiro/baixas/:id',handle(({q,user,req})=>q(`SELECT l.id,l.valor,l.desconto,l.data::text,l.estorno_id,m.conciliacao_id
    FROM liquidacoes l LEFT JOIN movimentacoes_conta m ON m.operacao_id=l.operacao_id
    WHERE l.grupo_id=$1 AND l.parcela_id=$2 ORDER BY l.id`,[user.grupo_id,id(req.params.id)])));
  api.get('/financeiro/documentos/:id',handle(async({q,user,req})=>{
    await bloquearManutencao(q,user.grupo_id,{leitura:true});
    return documento(q,user.grupo_id,id(req.params.id));
  }));
  api.delete('/financeiro/documentos/:id',handle(excluirDocumento,{exclusao:true}));
  api.get('/financeiro/extrato',handle(async({q,user,req})=>{
    const account=req.query.conta?id(req.query.conta):null,end=dia(req.query.ate||new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date()));
    const start=req.query.de?dia(req.query.de):'1000-01-01';
    if(start>end) reject(400,'Período inválido.');
    const bind=[user.grupo_id,account,end];
    const base=' FROM movimentacoes_conta m WHERE grupo_id=$1 AND ($2::bigint IS NULL OR conta_id=$2) AND data_efetiva<=$3';
    const [totals]=await q(`SELECT coalesce(sum(m.valor),0) AS saldo,
      coalesce(sum(m.valor) FILTER(WHERE NOT t.beneficio),0) AS saldo_livre,
      coalesce(sum(m.valor) FILTER(WHERE t.beneficio),0) AS saldo_beneficios,
      coalesce(sum(m.valor) FILTER(WHERE a.consolidar),0) AS saldo_consolidado
      FROM movimentacoes_conta m JOIN contas_financeiras a ON a.id=m.conta_id JOIN tipos_conta t ON t.id=a.tipo_id
      WHERE m.grupo_id=$1 AND ($2::bigint IS NULL OR m.conta_id=$2) AND m.data_efetiva<=$3`,bind);
    const rows=await q('SELECT *,data_efetiva::text AS data FROM (SELECT m.*,sum(valor) OVER(ORDER BY data_efetiva,id) AS acumulado'+base+') s WHERE data_efetiva>=$4 ORDER BY data_efetiva DESC,id DESC',[...bind,start]);
    const conciliacoes=await q('SELECT *,data::text AS data,informado-calculado AS diferenca FROM conciliacoes c WHERE grupo_id=$1 AND ($2::bigint IS NULL OR conta_id=$2) AND data<=$3 ORDER BY c.data DESC,id DESC',bind);
    return {...totals,rows,conciliacoes};
  }));
}


