import {calendario,dataDoMes,mes,mesReferenciaFatura} from './ciclos.js';
import {bloquearManutencao,exigirPermissao,reject} from './services.js';
import {detalhesTitulos} from './titulos.js';
import {centavos,decimal,dia} from './valores.js';
import {saldoContaAte} from './saldos-contas.js';
import {calcularPrevisoes} from './previsoes.js';

const amount=value=>value==null?0n:centavos(value,true,20);
const max=(a,b)=>a>b?a:b;
const min=(a,b)=>a<b?a:b;
const between=(value,de,ate)=>value!=null&&value>=de&&value<=ate;
const closed=row=>row.cancelado||['Cancelado','Liquidado','Sem crédito'].includes(row.situacao);
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
const shift=(day,offset)=>new Date(Date.parse(day+'T00:00:00Z')+offset*86400000).toISOString().slice(0,10);

function invoiceRow(f){
  return {...f,id:f.fatura_id?'fatura-'+f.fatura_id:`ciclo-${f.cartao_id}-${f.competencia.slice(0,7)}`,
    natureza:'Despesa',origem:'Fatura',descricao:'Fatura · '+f.cartao,contraparte:f.cartao,baixa_direta:false,
    saldo:null,valor:null,estado_fatura:f.estado_fatura??'Aberta',situacao:'Valor da fatura não informado'};
}

async function invoices(q,group,rows,de,ate,hoje){
  const cards=await q(`SELECT c.*,a.nome AS conta,coalesce(a.projetar,true) AS projetar,cat.nome AS categoria
    FROM cartoes_credito c LEFT JOIN contas_financeiras a ON a.id=c.conta_id
    LEFT JOIN categorias cat ON cat.id=c.categoria_consolidada_id WHERE c.grupo_id=$1`,[group]);
  const stored=await q(`SELECT f.id AS fatura_id,f.cartao_id,f.competencia::text,f.vencimento::text,
    f.estado AS estado_fatura,f.valor_informado,f.valor_confirmado,f.valor_previsto,f.incremento_previsto,f.divergente,
    f.detalhado,f.complemento,f.pago AS baixado,f.observacoes,
    cat.nome AS categorias,CASE WHEN cat.id IS NOT NULL THEN ARRAY[cat.id::text] END AS categoria_ids,
    c.conta_id,c.nome AS cartao,a.nome AS conta,coalesce(a.projetar,true) AS projetar
    FROM posicao_faturas f JOIN cartoes_credito c ON c.id=f.cartao_id LEFT JOIN contas_financeiras a ON a.id=c.conta_id
    LEFT JOIN categorias cat ON cat.id=coalesce(f.categoria_consolidada_id,c.categoria_consolidada_id)
    WHERE f.grupo_id=$1 AND f.estado<>'Cancelada' AND f.total<=0 AND f.pago=0
      AND (f.vencimento BETWEEN $2 AND $3 OR f.competencia BETWEEN $2 AND $3
        OR (f.vencimento<$4 AND (f.valor_previsto>0 OR (c.modalidade='Consolidado' AND f.estado='Aberta'))))`,[group,de,ate,hoje]);
  const key=row=>`${row.cartao_id}:${row.competencia.slice(0,7)}`;
  const catalog=new Map(cards.map(card=>[card.id,card]));
  const byCycle=new Map(rows.filter(r=>r.fatura_id).map(row=>[key(row),row]));
  for(const row of byCycle.values())row.modalidade=catalog.get(row.cartao_id)?.modalidade;
  for(const row of stored){
    const card=catalog.get(row.cartao_id);
    const expected=card.ativo&&card.modalidade==='Consolidado'&&row.estado_fatura==='Aberta';
    if(row.valor_confirmado==null&&(expected||row.valor_previsto!=null||row.valor_informado!=null)){
      byCycle.set(key(row),invoiceRow({...row,modalidade:card.modalidade}));
    }
  }
  if(ate>=hoje.slice(0,7)+'-01'){
    for(const card of cards.filter(card=>card.ativo&&card.modalidade==='Consolidado')){
      const cal=await calendario(q,group,card);
      const first=max(de,hoje.slice(0,7)+'-01').slice(0,7);
      for(let slot=first==='1000-01'?first:mes(first,-1);slot<=ate.slice(0,7);slot=mes(slot,1)){
        const cycle=cal.ciclo(slot);
        if(!cycle.id&&cycle.vencimento>=hoje.slice(0,7)+'-01'&&
          (between(cycle.vencimento,de,ate)||between(cycle.competencia,de,ate))){
          const row=invoiceRow({...cycle,cartao_id:card.id,cartao:card.nome,conta_id:card.conta_id,conta:card.conta,projetar:card.projetar,
            modalidade:card.modalidade,categorias:card.categoria,categoria_ids:card.categoria_consolidada_id?[card.categoria_consolidada_id]:[]});
          byCycle.set(key(row),row);
        }
        if(slot==='9999-12')break;
      }
    }
  }
  return {byCycle,catalog};
}

function includeRecurrences(items,natureza,rows,invoiceData,refs){
  for(const item of items){
    const origin=natureza==='Receita'?'receita':'despesa';
    const {parte,serie_id,competencia,erro_geracao}=item;
    const row={id:`previsao-${origin}-${serie_id}-${competencia}`,serie_id,natureza,origem:'Recorrência',
      descricao:item.descricao,competencia:competencia+'-01',vencimento:parte.vencimento,valor:item.valor,
      saldo:null,valor_estimado:erro_geracao?null:item.valor,situacao:'Ocorrência não gerada',recorrente:true,
      erro_geracao,beneficio:item.natureza_receita==='Benefício',conta_id:item.conta_id,pagamento_id:item.pagamento_id,
      contraparte_id:item.contraparte_id,contraparte:refs.people.get(item.contraparte_id),
      categoria_ids:[item.categoria_id],categorias:refs.categories.get(item.categoria_id),
      conta:refs.accounts.get(item.conta_id)?.nome,projetar:refs.accounts.get(item.conta_id)?.projetar??true};
    if(item.cartao_id&&parte.competencia){
      const key=`${item.cartao_id}:${parte.competencia.slice(0,7)}`;
      const card=invoiceData.catalog.get(item.cartao_id);
      const invoice=invoiceData.byCycle.get(key)??invoiceRow({fatura_id:parte.id,cartao_id:card.id,cartao:card.nome,
        competencia:parte.competencia,vencimento:parte.vencimento,conta_id:card.conta_id,conta:card.conta,projetar:card.projetar,modalidade:card.modalidade});
      if(!invoiceData.byCycle.has(key)&&card.modalidade!=='Consolidado')invoice.situacao='Fatura prevista';
      invoice.ocorrencias_previstas=[...(invoice.ocorrencias_previstas??[]),row];
      invoiceData.byCycle.set(key,invoice);
    }else rows.push({...row,cartao_id:item.cartao_id});
  }
}

function normalize(row,hoje,de,write,canDelete){
  const pendente=amount(row.saldo)>0n&&!closed(row);
  const fatura=row.origem==='Fatura';
  const faturaPrevista=fatura&&row.estado_fatura==='Aberta'&&row.valor_confirmado==null&&row.valor_informado==null&&row.valor_previsto!=null;
  const nao_informado=!faturaPrevista&&(row.situacao==='Valor da fatura não informado'||
    (fatura&&row.estado_fatura==='Aberta'&&row.valor_confirmado==null&&row.modalidade==='Consolidado'));
  const somaOcorrencias=(row.ocorrencias_previstas??[]).reduce((sum,occ)=>sum+amount(occ.valor_estimado),0n);
  const estimativa=fatura?max(amount(row.incremento_previsto),row.valor_confirmado==null?somaOcorrencias:0n):amount(row.valor_estimado);
  const vencido=pendente&&row.vencimento<hoje;
  const grupo=vencido?(row.vencimento<de?'1 · Vencidos de períodos anteriores':'2 · Vencidos no período'):
    row.situacao==='Liquidado'?'6 · Liquidados':row.cancelado||row.situacao==='Sem crédito'?'7 · Encerrados':
      row.vencimento===hoje?'3 · Vencendo hoje':between(row.vencimento,hoje,shift(hoje,7))?'4 · Próximos sete dias':'5 · Demais vencimentos';
  const actions=[...(row.documento_id||row.fatura_id||row.serie_id?['view']:[]),...(row.parcela_id||row.fatura_id&&row.saldo!=null?['history']:[])];
  if(write){
    if(pendente&&row.baixa_direta&&!nao_informado&&!faturaPrevista) actions.push('settle');
    const originalRecurrence=row.recorrencia_id||row.receita_recorrente_id;
    if(row.edicao&&row.documento_id&&(!originalRecurrence||row.edicao==='integral')) actions.push('edit');
    if(canDelete&&row.edicao==='integral'&&row.documento_id&&!originalRecurrence&&!row.vinculado_planejamento) actions.push('delete');
    if(amount(row.baixado)>0n&&actions.includes('history'))actions.push('reverse');
    if(fatura&&row.estado_fatura!=='Cancelada'&&!amount(row.baixado)) actions.push('invoice');
    if(row.serie_id&&!row.erro_geracao) actions.push('generate');
  }
  const grupo_pendente=row.natureza==='Receita'?'receber':fatura?'faturas':'pagar';
  const saldo_simulavel=pendente?decimal(amount(row.saldo)):null;
  return {...row,pendente,vencido,nao_informado,grupo,actions,grupo_pendente,saldo_simulavel,
    ...(fatura&&{mes_referencia:mesReferenciaFatura(row.vencimento)}),
    situacao:faturaPrevista?'Prevista':row.situacao,
    saldo_exibido:faturaPrevista?decimal(max(amount(row.valor_previsto),amount(row.saldo))):row.saldo,
    estimado:Boolean(faturaPrevista||row.serie_id||row.previsto||estimativa>0n),
    valor_estimado:estimativa>0n||row.valor_estimado==='0.00'?decimal(estimativa):null,
    recorrente:Boolean(row.recorrente||row.recorrencia_id||row.receita_recorrente_id||row.contem_recorrencia||row.ocorrencias_previstas?.length),
    referencia_origem:row.documento_id?{tipo:'documento',id:row.documento_id}:fatura?
      {tipo:'fatura',id:row.fatura_id,cartao_id:row.cartao_id,competencia:row.competencia}:{tipo:'recorrencia',id:row.serie_id}};
}

function businessFilter(query,hoje){
  const choices={natureza:['Receita','Despesa'],origem:['Avulso','Parcelamento','Empréstimo ou financiamento','Recorrência','Compra à vista','Fatura'],
    situacao:['Pendente','Parcial','Liquidado','Sem crédito','Cancelado','Prevista','Valor da fatura não informado','Ocorrência não gerada','Fatura prevista']};
  const ids=['conta_id','cartao_id','contraparte_id','categoria_id'];
  const flags=['recorrente','vencido','hoje','semana','nao_informado','parcial'];
  for(const [key,list] of Object.entries(choices))if(query[key]!==undefined&&!list.includes(query[key]))reject(400,'Filtro de compromisso inválido.');
  for(const key of ids)if(query[key]!==undefined&&!/^[1-9]\d{0,17}$/.test(query[key]))reject(400,'Identificador de filtro inválido.');
  for(const key of flags)if(query[key]!==undefined&&query[key]!=='1')reject(400,'Filtro de atenção inválido.');
  const low=query.min===undefined?null:centavos(query.min),high=query.max===undefined?null:centavos(query.max);
  if(low!==null&&high!==null&&low>high)reject(400,'Faixa de valores inválida.');
  const fields=[...Object.keys(choices),...ids.filter(key=>key!=='categoria_id')].filter(key=>query[key]!==undefined);
  const week=shift(hoje,7);
  return row=>fields.every(key=>row[key]===query[key])&&(!query.categoria_id||row.categoria_ids?.includes(query.categoria_id))&&
    (low===null||row.valor!=null&&amount(row.valor)>=low)&&(high===null||row.valor!=null&&amount(row.valor)<=high)&&
    (!query.recorrente||row.recorrente)&&(!query.vencido||row.vencido)&&(!query.hoje||row.pendente&&row.vencimento===hoje)&&
    (!query.semana||row.pendente&&between(row.vencimento,hoje,week))&&(!query.nao_informado||row.nao_informado)&&(!query.parcial||row.situacao==='Parcial');
}

function totals(rows,periodRows){
  const result={receber:0n,pagar:0n,faturas:0n,recebido:0n,pago:0n,vencido:0n,resultado:0n};
  let pendentes=0,desconhecidos=0;
  for(const row of rows){
    if(row.nao_informado)desconhecidos++;
    if(!row.pendente)continue;
    pendentes++;
    const value=amount(row.saldo);
    result[row.grupo_pendente]+=value;
    if(row.vencido)result.vencido+=value;
  }
  for(const row of periodRows)result[row.natureza==='Receita'?'recebido':'pago']+=amount(row.liquidado_periodo);
  result.resultado=result.receber-result.pagar-result.faturas;
  return {...Object.fromEntries(Object.entries(result).map(([key,value])=>[key,decimal(value)])),pendentes,desconhecidos};
}

function projection(rows,eligible,transfers,hoje,de,ate,account,{details=false}={}){
  const historical=ate<hoje;
  const start=eligible.reduce((sum,row)=>sum+amount(row.saldo_inicial),0n);
  const movements=new Map();
  if(historical){
    for(const item of eligible)for(const move of item.historico??[]){
      movements.set(move.data,(movements.get(move.data)??0n)+amount(move.valor));
    }
  }
  let entradas=0n,saidas=0n,faturas=0n,confirmados=0n,estimados=0n,naoAlocado=0,desconhecidos=0;
  let anterior=0n,resultadoPeriodo=0n,estimativas=0;
  const compromissos=[];
  for(const row of historical?[]:rows){
    if(closed(row)||row.vencimento>ate||(!account&&(!row.projetar||row.beneficio)))continue;
    const unknown=row.nao_informado||row.erro_geracao;
    if(unknown)desconhecidos++;
    const sign=row.natureza==='Receita'?1n:-1n;
    const estimated=amount(row.valor_estimado)+(row.previsto?amount(row.saldo):0n);
    const total=valorProjetado(row);
    if(!row.conta_id&&(total||unknown))naoAlocado++;
    if(row.estimado&&(total||unknown))estimativas++;
    if(details&&(total||unknown))compromissos.push({...row,valor_projetado:total?decimal(total*sign):null,
      vencido_anterior:sign<0n&&row.vencimento<hoje&&row.vencimento<de});
    if(!total)continue;
    if(sign<0n&&row.vencimento<hoje&&row.vencimento<de)anterior-=total;
    if(row.vencimento>=de)resultadoPeriodo+=total;
    estimados+=estimated;
    if(!row.previsto)confirmados+=amount(row.saldo);
    if(sign>0n)entradas+=total;
    else if(row.origem==='Fatura')faturas-=total;
    else saidas-=total;
    const date=max(hoje,row.vencimento);
    movements.set(date,(movements.get(date)??0n)+total);
  }
  const accountIds=new Set(eligible.map(row=>row.id));
  let transferTotal=0n;
  for(const item of transfers){
    if(!accountIds.has(item.conta_id))continue;
    const date=max(hoje,item.data),value=amount(item.valor);
    transferTotal+=value;
    movements.set(date,(movements.get(date)??0n)+value);
  }
  let balance=start,lowest=start,lowestDate=historical?de:hoje;
  let periodLowest=null,periodLowestDate=null;
  const days=[];
  for(let date=historical?de:hoje;date<=ate;date=shift(date,1)){
    const variation=movements.get(date)??0n;
    balance+=variation;
    if(balance<lowest){lowest=balance;lowestDate=date;}
    if(date>=de&&(periodLowest===null||balance<periodLowest)){periodLowest=balance;periodLowestDate=date;}
    days.push({id:date,data:date,variacao:decimal(variation),saldo:decimal(balance)});
    if(date==='9999-12-31')break;
  }
  return {historico:historical,conta:account,saldo_inicial:decimal(start),saldo_final:decimal(balance),
    resultado:decimal(balance-start),entradas:decimal(entradas),saidas:decimal(saidas),faturas:decimal(faturas),transferencias:decimal(transferTotal),
    confirmados:decimal(confirmados),estimados:decimal(estimados),nao_alocados:naoAlocado,desconhecidos,estimativas,
    vencido_anterior:historical?null:decimal(anterior),resultado_periodo:historical?null:decimal(resultadoPeriodo),
    ...(details?{compromissos}:{}),
    menor_saldo:decimal(lowest),data_menor_saldo:lowestDate,
    menor_saldo_periodo:decimal(periodLowest??lowest),data_menor_saldo_periodo:periodLowestDate??lowestDate,
    insuficiencias:days.filter(row=>amount(row.saldo)<0n).map(row=>row.data),dias:days};
}

function groupByAccount(rows){
  const groups=new Map();
  for(const row of rows){
    if(!row.conta_id)continue;
    if(!groups.has(row.conta_id))groups.set(row.conta_id,[]);
    groups.get(row.conta_id).push(row);
  }
  return groups;
}

function accountBalances(accounts,reference,openingDate){
  const sum=(field,dateField)=>decimal(accounts.reduce((total,row)=>total+(row[field]?amount(row[dateField]):0n),0n));
  const composition=accounts.map(({id,nome,instituicao,tipo,minimo,ativo,saldo,saldo_inicial,consolidar,disponivel})=>
    ({id,nome,instituicao,tipo,minimo,ativo,saldo,saldo_inicial,consolidar,disponivel,
      atencao:amount(saldo)<0n?'Saldo negativo':amount(saldo)<amount(minimo)?'Abaixo do mínimo':''}));
  return {referencia:reference,patrimonial:sum('consolidar','saldo'),disponivel:sum('disponivel','saldo'),
    disponivel_atual:sum('disponivel','saldo_atual'),disponivel_inicial:sum('disponivel','saldo_inicial'),
    referencia_inicial:openingDate,contas:composition};
}

async function comporAgenda(context,{rows,accounts,from,de,ate,hoje,write,canDelete,recurring,incomeRecurring}){
  const {q,group}=context;
  const invoiceData=await invoices(q,group,rows,from,ate,hoje);
  const refs={accounts:new Map(accounts.map(a=>[a.id,a])),
    categories:new Map((await q('SELECT id,nome FROM categorias WHERE grupo_id=$1',[group])).map(row=>[row.id,row.nome])),
    people:new Map((await q('SELECT id,nome FROM contrapartes WHERE grupo_id=$1',[group])).map(row=>[row.id,row.nome]))};
  // O deslocamento do mês de recebimento pode ser seguido de ajuste de dia útil na virada do mês.
  const recurrenceStart=(from.slice(0,7)<='1000-03'?'1000-01':mes(from.slice(0,7),-2))+'-01';
  const recurrenceEnd=dataDoMes(ate.slice(0,7)>='9999-10'?'9999-12':mes(ate.slice(0,7),2),31);
  const objectives=await q('SELECT documento_id,entrada_id,tipo FROM objetivos WHERE grupo_id=$1',[group]);
  const linkedDocuments=new Set(objectives.flatMap(row=>[row.documento_id,row.entrada_id]).filter(Boolean));
  const consolidated=rows.filter(row=>!row.fatura_id).map(row=>({...row,
    vinculado_planejamento:linkedDocuments.has(row.documento_id)}));
  includeRecurrences(await recurring.prever(context,recurrenceStart,recurrenceEnd),'Despesa',consolidated,invoiceData,refs);
  includeRecurrences(await incomeRecurring.prever(context,recurrenceStart,recurrenceEnd),'Receita',consolidated,invoiceData,refs);
  consolidated.push(...invoiceData.byCycle.values());
  return consolidated.map(row=>normalize(row,hoje,de,write,canDelete));
}

const valorProjetado=row=>(amount(row.saldo)+amount(row.valor_estimado))*(row.natureza==='Receita'?1n:-1n);

const consumoVirtual=row=>(row.origem==='Fatura'?(row.valor_confirmado==null?
  row.ocorrencias_previstas??[]:[]):row.serie_id?[row]:[])
  .filter(item=>item.valor_estimado!=null).map(item=>({id:item.id,competencia:item.competencia,data:item.vencimento,
    descricao:item.descricao,natureza:item.natureza,previsto:true,conta_id:item.conta_id,cartao_id:item.cartao_id,
    categoria_id:item.categoria_ids[0],valor:item.valor_estimado}));

export async function obrigacoesDecision(context,{contas,inicio,fim,recurring,incomeRecurring}){
  const from=inicio.slice(0,7)+'-01';
  const rows=await context.q(`${detalhesTitulos(true)} WHERE t.grupo_id=$1 AND t.saldo>0 AND NOT t.cancelado AND t.vencimento<=$2`,[context.group,fim,from,fim]);
  const all=await comporAgenda(context,{rows,accounts:contas,from,de:from,ate:fim,hoje:inicio,recurring,incomeRecurring});
  return all.filter(row=>!closed(row)&&row.vencimento<=fim&&(row.vencimento>=from||row.pendente||!row.serie_id&&!row.ocorrencias_previstas?.length))
    .map(row=>({id:row.id,data:row.vencimento,conta_id:row.conta_id,documento_id:row.documento_id,descricao:row.descricao,
      natureza:row.natureza,recorrente:row.recorrente,valor:decimal(valorProjetado(row)),incerto:(row.serie_id||row.previsto)&&row.natureza==='Receita',
      consumo_virtual:consumoVirtual(row),
      falha:Boolean(row.nao_informado||row.erro_geracao||row.ocorrencias_previstas?.some(item=>item.erro_geracao))}));
}

export function rotasCentralFinanceira(api,handle,{recurring,incomeRecurring}){
  api.get('/financeiro/central',handle(async({q,user,req})=>{
    await exigirPermissao(q,user,'consultar');
    await bloquearManutencao(q,user.grupo_id,{leitura:true});
    const group=user.grupo_id,hoje=today(),month=hoje.slice(0,7);
    const de=dia(req.query.de??month+'-01'),ate=dia(req.query.ate??dataDoMes(month,31));
    const field=req.query.data??'vencimento',account=req.query.projecao_conta??null;
    if(de>ate||Date.parse(ate)-Date.parse(de)>366*86400000)reject(400,'Selecione um período de até um ano.');
    const historical=ate<hoje;
    const project=historical||Date.parse(ate)-Date.parse(hoje)<=366*86400000;
    if(!['vencimento','competencia','data_liquidacao'].includes(field)||account!==null&&!/^[1-9]\d{0,17}$/.test(account))reject(400,'Filtros da Central inválidos.');
    const matches=businessFilter(req.query,hoje);
    const permissions=new Set((await q(`SELECT permissao FROM perfis_permissoes WHERE perfil=$1
      AND permissao IN ('movimentar','excluir_definitivamente')`,[user.perfil])).map(row=>row.permissao));
    const write=permissions.has('movimentar'),canDelete=user.perfil==='Administrador'&&permissions.has('excluir_definitivamente');
    const from=project&&!historical?min(de,month+'-01'):de;
    const rows=await q(`${detalhesTitulos(true,' AND data BETWEEN $3::date AND $4::date')} WHERE t.grupo_id=$1 AND (
      (t.vencimento BETWEEN $2 AND $4) OR (t.saldo>0 AND NOT t.cancelado AND t.vencimento<$5)
      OR coalesce(d.competencia,f.competencia) BETWEEN $3 AND $4 OR lp.total IS NOT NULL
      OR t.ultima_liquidacao BETWEEN $3 AND $4)`,[group,from,de,ate,hoje]);
    const reference=historical?ate:hoje;
    // As duas datas históricas separam a composição de fechamento da abertura da série diária.
    const accounts=await q(`SELECT a.id,a.nome,a.projetar,a.ativo,a.minimo,a.consolidar,t.beneficio,
      a.saldo_disponivel AND NOT t.beneficio AS disponivel,b.nome AS instituicao,t.nome AS tipo,
      ${saldoContaAte('a','$2::date')} AS saldo_atual${historical?`,
      ${saldoContaAte('a','$3::date')} AS saldo,${saldoContaAte('a','($4::date-1)')} AS saldo_inicial`:''}
      FROM contas_financeiras a JOIN tipos_conta t ON t.id=a.tipo_id
      LEFT JOIN bancos b ON b.id=a.banco_id WHERE a.grupo_id=$1 ORDER BY a.nome,a.id`,historical?[group,hoje,ate,de]:[group,hoje]);
    if(!historical)for(const item of accounts)item.saldo=item.saldo_inicial=item.saldo_atual;
    if(account&&!accounts.some(item=>item.id===account))reject(404,'Conta financeira indisponível.');
    if(historical){
      const moves=await q(`SELECT conta_id,data_efetiva::text AS data,sum(valor) AS valor FROM movimentacoes_conta
        WHERE grupo_id=$1 AND data_efetiva BETWEEN $2 AND $3 GROUP BY conta_id,data_efetiva`,[group,de,ate]);
      const byAccount=new Map(accounts.map(item=>[item.id,item]));
      for(const move of moves){const item=byAccount.get(move.conta_id);(item.historico??=[]).push(move);}
    }
    const all=await comporAgenda({q,group,user},{rows,accounts,from,de,ate,hoje,write,canDelete,recurring,incomeRecurring});
    const settled=all.filter(row=>amount(row.liquidado_periodo)!==0n||between(row.data_liquidacao,de,ate));
    const inPeriod=all.filter(row=>between(row.vencimento,de,ate)||row.vencido&&row.vencimento<de);
    const liquidacoes_periodo=settled.filter(row=>matches(row)&&(field!=='competencia'||between(row.competencia,de,ate)));
    const visible=field==='data_liquidacao'?[...liquidacoes_periodo]:field==='vencimento'?inPeriod.filter(matches):
      all.filter(row=>between(row.competencia,de,ate)&&matches(row));
    visible.sort((a,b)=>Number(b.vencido)-Number(a.vencido)||a.vencimento.localeCompare(b.vencimento)||a.id.localeCompare(b.id));
    const abaixo_minimo=historical?[]:accounts.filter(row=>row.ativo&&amount(row.saldo)<amount(row.minimo));
    const transfers=!project||historical?[]:await q(`SELECT x.data::text,l.conta_id,l.valor FROM transferencias x
      CROSS JOIN LATERAL (VALUES(x.origem,-x.valor),(x.destino,x.valor)) l(conta_id,valor)
      WHERE x.grupo_id=$1 AND x.situacao='Agendada' AND x.data<=$2`,[group,ate]);
    const saldos=accountBalances(accounts,reference,historical?shift(de,-1):hoje);
    const base={hoje,de,ate,rows:visible,liquidacoes_periodo,totalizadores:totals(visible,liquidacoes_periodo),
      totalizadores_periodo:totals(inPeriod,settled),
      totalizadores_vencimento:totals(inPeriod.filter(row=>row.vencimento>=de&&matches(row)),liquidacoes_periodo),
      atrasos_anteriores:totals(inPeriod.filter(row=>row.vencimento<de&&matches(row)),[]),
      pode_movimentar:write,pode_excluir:canDelete,abaixo_minimo,saldos};
    if(!project)return {...base,projecao:null,projecao_disponivel:null,projecoes_contas:[]};
    const commitments=all.filter(row=>row.vencimento>=from||row.pendente||!row.serie_id&&!row.ocorrencias_previstas?.length);
    const available=accounts.filter(row=>row.disponivel);
    const projectableAccounts=new Set(accounts.filter(row=>row.projetar).map(row=>row.id));
    const forecast=historical?{eventos:[]}:await calcularPrevisoes({q,group,inicio:hoje,fim:ate,
      virtuais:commitments.filter(row=>!closed(row)).flatMap(consumoVirtual)});
    const accountNames=new Map(accounts.map(row=>[row.id,row.nome]));
    const forecasts=forecast.eventos.map(e=>({...e,vencimento:e.data,natureza:e.natureza_previsao,origem:'Previsão financeira',
      conta:accountNames.get(e.conta_id),
      projetar:e.conta_id==null||projectableAccounts.has(e.conta_id),situacao:'Prevista',estimado:true,previsto:true,
      valor_estimado:decimal(e.valor.startsWith('-')?-amount(e.valor):amount(e.valor)),actions:[]}));
    const planned=[...commitments,...forecasts];
    const byAccount=groupByAccount(planned),transfersByAccount=groupByAccount(transfers);
    const projecao_disponivel=projection(commitments,available,[],hoje,de,ate,null,{details:true});
    const projecao_com_previsoes=projection(planned,available,[],hoje,de,ate,null,{details:true});
    const projecoes_contas=accounts.map(row=>{
      const {saldo_final,entradas,saidas,faturas,menor_saldo,menor_saldo_periodo}=projection(byAccount.get(row.id)??[],[row],
        row.projetar?transfersByAccount.get(row.id)??[]:[],hoje,de,ate,row.id);
      return {id:row.id,nome:row.nome,saldo:row.saldo,minimo:row.minimo,saldo_final,entradas,saidas,faturas,menor_saldo,menor_saldo_periodo,
        saidas_totais:decimal(amount(saidas)+amount(faturas)),
        insuficiencia:!historical&&amount(menor_saldo)<amount(row.minimo)};
    });
    const projecao=account?projection(byAccount.get(account)??[],accounts.filter(row=>row.id===account),
      projectableAccounts.has(account)?transfersByAccount.get(account)??[]:[],hoje,de,ate,account):
      projection(planned,available,transfers.filter(move=>projectableAccounts.has(move.conta_id)),hoje,de,ate,null);
    return {...base,projecao,projecao_disponivel,projecao_com_previsoes,projecoes_contas,previsoes_financeiras:forecasts};
  }));
}
