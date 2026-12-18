import {calendario,dataDoMes,mes} from './ciclos.js';
import {centavos,decimal,dia} from './valores.js';
import {clean,reject} from './services.js';

export const hoje="(now() AT TIME ZONE 'America/Sao_Paulo')::date";
const passoMes={mensal:1,bimestral:2,trimestral:3,semestral:6,anual:12};
const passoDia={semanal:7,quinzenal:14};
const quantia=value=>centavos(value??'0',true,20);
const max=(a,b)=>a>b?a:b;
const min=(a,b)=>a<b?a:b;
const shift=(date,d)=>new Date(Date.parse(date)+d*86400000).toISOString().slice(0,10);
const monthIndex=date=>Number(date.slice(0,4))*12+Number(date.slice(5,7))-1;
const monthEnd=month=>dataDoMes(month,31);
const key=({natureza,competencia})=>[natureza,competencia.slice(0,7)].join(':');
const round=(n,d)=>n<0n?-round(-n,d):(n+d/2n)/d;

export function opcoesPrevisao(b,data){
  const natureza=b.natureza??'Despesa',periodicidade=b.periodicidade??'unica',metodo=b.metodo??'media';
  const distribuicao=b.distribuicao??'data',margem=Number(b.margem??0),cartao_id=b.cartao_id||null;
  const fim=periodicidade!=='unica'&&b.fim?dia(b.fim):null;
  const dias=distribuicao==='personalizada'&&Array.isArray(b.dias_projetados)?b.dias_projetados.map(Number):null;
  if(!['Despesa','Receita'].includes(natureza)||
    !['unica',...Object.keys(passoDia),...Object.keys(passoMes)].includes(periodicidade)||
    !['media','mediana','maximo','ponderada'].includes(metodo)||
    !['data','inicio','fim','semanal','uniforme','personalizada'].includes(distribuicao)||
    !Number.isInteger(margem)||margem<0||margem>100||fim&&fim<data||
    cartao_id&&(b.conta_id||natureza!=='Despesa')||passoDia[periodicidade]&&distribuicao!=='data'||
    distribuicao==='personalizada'&&(!dias?.length||dias.length>31||dias.some(d=>!Number.isInteger(d)||d<1||d>31)))
    reject(400,'Confira natureza, recorrência, estimativa e projeção.');
  return {natureza,periodicidade,fim,metodo,margem,distribuicao,dias_projetados:dias,cartao_id,
    incluir_subcategorias:b.incluir_subcategorias===true,
    restringir_consumo:Boolean(b.restringir_consumo&&(b.conta_id||cartao_id)),observacoes:b.observacoes?clean(b.observacoes,1000):null};
}

export async function manterOcorrencia(q,group,old,b){
  const [{data:today}]=await q(`SELECT ${hoje}::text data`);
  const action=b.excluir===true?'cancelar':b.acao;
  if(['fechar','revisar','reprocessar'].includes(action)){
    const month=dia(b.competencia);
    if(!month.endsWith('-01')||action==='fechar'&&month>=today.slice(0,7)+'-01')
      reject(400,'Selecione uma competência anterior para encerrar.');
    const [existing]=await q(`SELECT fechamento,revisao FROM previsoes_competencias
      WHERE grupo_id=$1 AND plano_id=$2 AND competencia=$3`,[group,old.id,month]);
    if(action==='reprocessar'&&!existing?.fechamento)reject(409,'Encerre a competência antes de reprocessar.');
    if(action!=='reprocessar'&&existing?.fechamento)reject(409,'Esta competência já está encerrada.');
    const motivo=action==='reprocessar'?clean(b.motivo,500):null;
    const {planos}=await calcularPrevisoes({q,group,inicio:today,de:month,fim:month,
      reprocessar:action==='reprocessar'?old.id:null});
    const occurrence=planos.find(row=>row.plano_id===old.id&&row.competencia===month);
    if(!occurrence)reject(404,'Ocorrência indisponível.');
    const value=action!=='revisar'?occurrence:{valor:decimal(centavos(b.valor)),historico:0,margem:Number(b.margem??old.margem),
      original:existing?.revisao?.original??occurrence.estimativa};
    if(action==='revisar'&&(!centavos(value.valor)||!Number.isInteger(value.margem)||value.margem<0||value.margem>100))
      reject(400,'Confira o valor revisado e a margem.');
    const column=action==='revisar'?'revisao':'fechamento';
    await q(`INSERT INTO previsoes_competencias(grupo_id,plano_id,competencia,${column}) VALUES ($1,$2,$3,$4)
      ON CONFLICT (grupo_id,plano_id,competencia) DO UPDATE SET ${column}=excluded.${column} RETURNING plano_id`,[group,old.id,month,JSON.stringify(value)]);
    await q('UPDATE planos SET versao=versao+1 WHERE id=$1 RETURNING id',[old.id]);
    return {id:old.id,competencia:month,acao:action,motivo,anterior:existing?.fechamento??existing?.revisao??null,novo:value};
  }
  const status={pausar:'Pausada',reativar:'Ativa',encerrar:'Encerrada',cancelar:'Cancelada'}[action];
  if(!status||!['Ativa','Pausada'].includes(old.situacao)||
    action==='pausar'&&old.situacao!=='Ativa'||action==='reativar'&&old.situacao!=='Pausada')
    reject(409,'Ação indisponível para esta previsão.');
  if(action==='pausar')await q(`INSERT INTO previsoes_pausas VALUES ($1,$2,$3,NULL)
    ON CONFLICT (grupo_id,plano_id,inicio) DO UPDATE SET retomada=NULL RETURNING plano_id`,[group,old.id,today]);
  if(action==='reativar')await q('UPDATE previsoes_pausas SET retomada=$3 WHERE grupo_id=$1 AND plano_id=$2 AND retomada IS NULL RETURNING plano_id',[group,old.id,today]);
  const [row]=await q(`UPDATE planos SET situacao=$3,versao=versao+1,
    fim=CASE WHEN $3 IN ('Encerrada','Cancelada') THEN greatest(data,least(coalesce(fim,$4::date-1),$4::date-1)) ELSE fim END
    WHERE grupo_id=$1 AND id=$2 RETURNING id,situacao,versao`,[group,old.id,status,today]);
  return {...row,acao:action,anterior:{situacao:old.situacao},excluido:b.excluir===true};
}

export async function classificacaoFatura(q,group,id){
  const [position]=await q(`SELECT fatura_id,competencia::text,complemento,classificado,revisar,restante,versao
    FROM faturas_classificacao_previsoes_posicao WHERE grupo_id=$1 AND fatura_id=$2`,[group,id]);
  if(!position)reject(404,'Fatura confirmada indisponível.');
  const itens=await q(`SELECT categoria_id,competencia::text,valor FROM faturas_classificacao_previsoes_itens
    WHERE grupo_id=$1 AND fatura_id=$2 ORDER BY competencia,categoria_id`,[group,id]);
  return {...position,itens};
}

export async function classificarFatura({q,group},b){
  if(!/^[1-9]\d{0,17}$/.test(String(b.fatura_id)))reject(400,'Identificador inválido.');
  const id=b.fatura_id;
  await q('SELECT id FROM faturas_cartao WHERE grupo_id=$1 AND id=$2 FOR UPDATE',[group,id]);
  const previous=await classificacaoFatura(q,group,id);
  if(previous.versao!==b.versao)reject(409,'A classificação foi alterada. Atualize a fatura.');
  if(!Array.isArray(b.itens)||b.itens.length>30)reject(400,'Informe até 30 classificações.');
  const items=new Map();
  for(const entry of b.itens){
    if(!/^[1-9]\d{0,17}$/.test(String(entry?.categoria_id)))reject(400,'Selecione uma categoria de despesa.');
    const category=String(entry.categoria_id);
    const competence=dia(entry.competencia||previous.competencia).slice(0,7)+'-01';
    const value=centavos(entry.valor);
    const k=category+':'+competence;
    if(!value||items.has(k))reject(400,'Informe valores positivos e categorias distintas por competência.');
    const [valid]=await q("SELECT ativo FROM categorias WHERE grupo_id=$1 AND id=$2 AND natureza='Despesa'",[group,category]);
    if(!valid||!valid.ativo&&!previous.itens.some(r=>r.categoria_id===category))reject(400,'Categoria de despesa indisponível.');
    items.set(k,{category,competence,value});
  }
  const total=[...items.values()].reduce((sum,row)=>sum+row.value,0n);
  if(total>quantia(previous.complemento))reject(400,'O total classificado supera o complemento disponível.');
  await q(`INSERT INTO faturas_classificacao_previsoes(grupo_id,fatura_id) VALUES ($1,$2)
    ON CONFLICT (grupo_id,fatura_id) DO UPDATE SET versao=faturas_classificacao_previsoes.versao+1 RETURNING versao`,[group,id]);
  await q('DELETE FROM faturas_classificacao_previsoes_itens WHERE grupo_id=$1 AND fatura_id=$2 RETURNING fatura_id',[group,id]);
  for(const item of items.values())await q(`INSERT INTO faturas_classificacao_previsoes_itens VALUES ($1,$2,$3,$4,$5)
    RETURNING fatura_id`,[group,id,item.category,item.competence,decimal(item.value)]);
  return {id,fatura_id:id,anterior:previous,novo:await classificacaoFatura(q,group,id)};
}

export function datasRecorrencia(p,from,to){
  if(p.periodicidade==='unica')return p.data>=from&&p.data<=to?[p.data]:[];
  const dates=[];
  const end=min(to,p.fim??to);
  const step=passoDia[p.periodicidade];
  if(step){
    const skip=max(0,Math.ceil((Date.parse(from)-Date.parse(p.data))/(86400000*step)));
    for(let date=shift(p.data,skip*step);date<=end;date=shift(date,step))dates.push(date);
  }else{
    const step=passoMes[p.periodicidade];
    const skip=max(0,Math.ceil((monthIndex(from)-monthIndex(p.data))/step));
    for(let i=skip*step;i<=monthIndex(end)-monthIndex(p.data);i+=step){
      const date=dataDoMes(mes(p.data.slice(0,7),i),Number(p.data.slice(8)));
      if(date>=from&&date<=end)dates.push(date);
    }
  }
  return dates.filter(date=>!(p.pausas??[]).some(s=>date>=s.inicio&&(!s.retomada||date<s.retomada)));
}

function datasDistribuicao(p,dates){
  if(dates.length>1||passoDia[p.periodicidade]||p.distribuicao==='data')return dates;
  const month=dates[0].slice(0,7),last=Number(monthEnd(month).slice(8));
  if(p.distribuicao==='inicio')return [month+'-01'];
  if(p.distribuicao==='fim')return [monthEnd(month)];
  if(p.distribuicao==='personalizada')return [...new Set(p.dias_projetados.map(day=>dataDoMes(month,day)))].sort();
  const step=p.distribuicao==='semanal'?7:1;
  return Array.from({length:Math.ceil(last/step)},(_,i)=>dataDoMes(month,1+i*step));
}

function corresponde(p,row){
  return !p.restringir_consumo||(p.cartao_id?p.cartao_id===row.cartao_id:p.conta_id===row.conta_id);
}
const categoriaCompativel=(p,row)=>(p.categorias_escopo??[p.categoria_id]).includes(row.categoria_id);
const prioridade=(a,b)=>(a.categorias_escopo?.length??1)-(b.categorias_escopo?.length??1)||
  Number(b.restringir_consumo)-Number(a.restringir_consumo);

export function estimar(p,rows,current,occurrences){
  const reference=min(p.competencia.slice(0,7),current.slice(0,7));
  const history=rows.filter(r=>!r.previsto&&corresponde(p,r)&&r.competencia.slice(0,7)<reference);
  const totals=new Map();
  for(const item of history){
    const month=item.competencia.slice(0,7);
    totals.set(month,(totals.get(month)??0n)+quantia(item.valor));
  }
  const first=[...totals.keys()].sort()[0];
  const memoria=Array.from({length:p.historico},(_,i)=>{
    const [year,monthly]=reference.split('-').map(Number);
    const month=new Date(Date.UTC(year,monthly-1+i-p.historico,1)).toISOString().slice(0,7);
    const value=totals.get(month);
    return {mes:month,valor:value==null&&(!first||month<first)?null:decimal(value??0n),com_movimento:value!=null};
  });
  const insuficiente=memoria.some(m=>m.valor===null);
  let base=quantia(p.valor);
  if(p.historico&&!insuficiente){
    const values=memoria.map(m=>quantia(m.valor));
    const n=BigInt(values.length),sum=values.reduce((a,b)=>a+b,0n);
    if(p.metodo==='mediana'){
      const sorted=values.toSorted((a,b)=>a<b?-1:a>b?1:0),middle=Math.floor(sorted.length/2);
      base=sorted.length%2?sorted[middle]:round(sorted[middle-1]+sorted[middle],2n);
    }else if(p.metodo==='maximo')base=values.reduce(max);
    else if(p.metodo==='ponderada')base=round(values.reduce((a,b,i)=>a+b*BigInt(i+1),0n),n*(n+1n)/2n);
    else base=round(sum,n);
  }
  if(insuficiente&&!base)return {estimativa:null,memoria,historico_insuficiente:true};
  base=max(0n,base)*(p.historico?1n:BigInt(occurrences));
  const margem=round(base*BigInt(p.margem),100n);
  return {estimativa:decimal(base+margem),valor_base:decimal(base),valor_margem:decimal(margem),memoria,historico_insuficiente:insuficiente};
}

export function distribuirPrevisao(total,dates,today){
  const future=dates.filter(date=>date>=today);
  const slots=future.length?future:[today];
  const count=BigInt(slots.length),value=total/count,remainder=total%count;
  return slots.map((data,i)=>({data,valor:value+(BigInt(i)<remainder?1n:0n)})).filter(e=>e.valor>0n);
}

export function alocarConsumo(plans,rows){
  const ordered=plans.toSorted((a,b)=>prioridade(a,b)||
    a.data.localeCompare(b.data)||String(a.id).localeCompare(String(b.id),'en',{numeric:true}));
  const result=new Map(ordered.map(p=>[p.id,{realizado:0n,compromisso:0n,itens:[]}]));
  function add(p,row,value){
    if(!value)return;
    const entry=result.get(p.id);
    entry[row.previsto?'compromisso':'realizado']+=value;
    entry.itens.push({...row,considerado:decimal(value)});
  }
  // Créditos recompõem o espaço antes da distribuição dos débitos.
  for(const row of rows.toSorted((a,b)=>Number(quantia(b.valor)<0n)-Number(quantia(a.valor)<0n))){
    let remaining=quantia(row.valor);
    const candidates=ordered.filter(p=>categoriaCompativel(p,row)&&corresponde(p,row));
    for(const p of candidates){
      if(remaining<=0n)break;
      const entry=result.get(p.id);
      const portion=min(remaining,max(0n,quantia(p.estimativa)-entry.realizado-entry.compromisso));
      add(p,row,portion);
      remaining-=portion;
    }
    if(remaining&&candidates.length)add(candidates[0],row,remaining);
  }
  return result;
}

export const consumoPrevisoesSql=`
 WITH documentos AS (
   SELECT d.id,d.natureza,d.conta_id,d.cartao_id,d.competencia,d.ocorrencia,d.descricao,d.valor,d.recorrencia_id,
     CASE WHEN d.previsto THEN greatest(0,sum(coalesce(x.pendente,p.valor-p.cancelado))) ELSE 0 END compromisso,
     CASE WHEN d.previsto THEN sum(coalesce(x.baixado,0)) ELSE sum(p.valor-p.cancelado) END realizado
   FROM lancamentos_financeiros d JOIN parcelas p ON p.documento_id=d.id
   LEFT JOIN parcelas_posicao x ON d.previsto AND x.id=p.id
   WHERE d.grupo_id=$1 AND d.competencia<=$2
   GROUP BY d.id
 ), rateios AS (
   SELECT d.*,r.categoria_id,r.valor rateio,
     sum(r.valor) OVER(PARTITION BY d.id ORDER BY r.categoria_id) acumulado
   FROM documentos d JOIN lancamentos_rateios r ON r.documento_id=d.id
 )
 SELECT 'documento-'||r.id||'-'||r.categoria_id||'-'||s.previsto id,r.id documento_id,NULL::bigint fatura_id,r.natureza,
   r.categoria_id,r.conta_id,r.cartao_id,r.competencia::text,r.ocorrencia::text data,r.descricao,s.previsto,
   round(r.acumulado*s.valor/r.valor,2)-round((r.acumulado-r.rateio)*s.valor/r.valor,2) valor,r.recorrencia_id
 FROM rateios r CROSS JOIN LATERAL (VALUES (false,r.realizado),(true,r.compromisso)) s(previsto,valor)
 WHERE s.valor>0
 UNION ALL
 SELECT 'fatura-'||f.id||'-'||rates.categoria_id||'-'||rates.competencia,NULL,f.id,'Despesa',rates.categoria_id,c.conta_id,c.id,
   rates.competencia::text,f.fechamento::text,'Complemento · '||c.nome,false,rates.valor,NULL
 FROM posicao_faturas f JOIN cartoes_credito c ON c.id=f.cartao_id
 LEFT JOIN faturas_classificacao_previsoes_posicao g ON g.grupo_id=f.grupo_id AND g.fatura_id=f.id
 CROSS JOIN LATERAL (
   SELECT i.categoria_id,i.valor,i.competencia FROM faturas_classificacao_previsoes_itens i
     WHERE i.grupo_id=f.grupo_id AND i.fatura_id=f.id AND NOT g.revisar
   UNION ALL SELECT r.categoria_id,r.valor,f.competencia FROM faturas_rateios r
     WHERE r.fatura_id=f.id AND NOT f.revisar_rateio AND coalesce(g.versao,0)=0
   UNION ALL SELECT f.categoria_consolidada_id,f.complemento,f.competencia
     WHERE coalesce(g.versao,0)=0 AND (f.revisar_rateio OR NOT EXISTS(SELECT 1 FROM faturas_rateios r WHERE r.fatura_id=f.id))
 ) rates
 WHERE f.grupo_id=$1 AND rates.competencia<=$2 AND f.complemento>0 AND rates.categoria_id IS NOT NULL
 UNION ALL
 SELECT 'ajuste-'||e.id||'-'||coalesce(cat.categoria_id,f.categoria_consolidada_id,c.categoria_consolidada_id),NULL,
   f.id,'Despesa',coalesce(cat.categoria_id,f.categoria_consolidada_id,c.categoria_consolidada_id),
   c.conta_id,c.id,coalesce(cat.competencia,f.competencia)::text,e.data::text,e.tipo||' · '||c.nome,false,
   coalesce(cat.valor,e.valor),NULL
 FROM eventos_fatura e JOIN faturas_cartao f ON f.id=e.fatura_id JOIN cartoes_credito c ON c.id=f.cartao_id
 LEFT JOIN LATERAL (
   SELECT r.categoria_id,d.competencia,
     round(sum(r.valor) OVER w*e.valor/d.valor,2)-
       round((sum(r.valor) OVER w-r.valor)*e.valor/d.valor,2) valor
   FROM parcelas p JOIN lancamentos_financeiros d ON d.id=p.documento_id
   JOIN lancamentos_rateios r ON r.documento_id=d.id WHERE p.id=e.parcela_id
   WINDOW w AS (ORDER BY r.categoria_id)
 ) cat ON true
 WHERE f.grupo_id=$1 AND coalesce(cat.competencia,f.competencia)<=$2 AND f.estado<>'Cancelada'
   AND coalesce(cat.categoria_id,f.categoria_consolidada_id,c.categoria_consolidada_id) IS NOT NULL
   AND e.tipo IN ('Crédito','Estorno','Juros','Multa','Encargo')
 ORDER BY 8,9,1`;
export async function regrasPrevisao(q,group){
  return q(`SELECT p.*,p.data::text,p.fim::text,c.nome categoria,a.nome conta,cc.nome cartao,
    coalesce((SELECT jsonb_agg(jsonb_build_object('inicio',s.inicio,'retomada',s.retomada) ORDER BY s.inicio)
      FROM previsoes_pausas s WHERE s.plano_id=p.id),'[]') pausas
    FROM planos p JOIN categorias c ON c.id=p.categoria_id
    LEFT JOIN contas_financeiras a ON a.id=p.conta_id LEFT JOIN cartoes_credito cc ON cc.id=p.cartao_id
    WHERE p.grupo_id=$1 AND p.tipo='previsao' ORDER BY p.data,p.id`,[group]);
}

function agrupar(rows,toKey){
  const groups=new Map();
  for(const row of rows){
    const k=toKey(row);
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(row);
  }
  return groups;
}
function escopo(p,byParent){
  const ids=new Set([p.categoria_id]);
  if(p.incluir_subcategorias)for(const id of ids){
    for(const child of byParent.get(id)??[])ids.add(child.id);
  }
  return [...ids];
}

export function recorrenciasVariaveis(rows,active,plans,month){
  const from=mes(month,-6),ids=new Set(active);
  const candidates=rows.filter(row=>row.natureza==='Despesa'&&!row.previsto&&ids.has(row.recorrencia_id)&&
    row.competencia.slice(0,7)>=from&&row.competencia.slice(0,7)<month);
  const alerts=[];
  for(const [recorrencia,items] of agrupar(candidates,row=>row.recorrencia_id)){
    const totals=[...agrupar(items,row=>row.competencia.slice(0,7)).values()]
      .map(entries=>entries.reduce((sum,row)=>sum+quantia(row.valor),0n)).filter(value=>value>0n);
    if(totals.length<3||totals.reduce(max)*100n<=totals.reduce(min)*120n)continue;
    if(plans.some(plan=>plan.natureza==='Despesa'&&plan.competencia.slice(0,7)===month&&
      plan.estimativa!=null&&items.some(row=>categoriaCompativel(plan,row)&&corresponde(plan,row))))continue;
    alerts.push({recorrencia,descricao:items.at(-1).descricao});
  }
  return alerts;
}

export async function previaPrevisao(q,group,b){
  const data=dia(b.data),options=opcoesPrevisao(b,data),month=data.slice(0,7),limit=monthEnd(month);
  const historico=Number(b.historico??0);
  if(![0,3,6,12].includes(historico))reject(400,'Janela histórica inválida.');
  const valor=decimal(centavos(b.valor||'0'));
  const [{data:today}]=await q(`SELECT ${hoje}::text data`);
  const categories=await q('SELECT id,superior_id FROM categorias WHERE grupo_id=$1 AND natureza=$2',[group,options.natureza]);
  const categoria_id=String(b.categoria_id??'');
  if(!categories.some(row=>row.id===categoria_id))reject(400,'Selecione a categoria da previsão.');
  const plan={...options,categoria_id,conta_id:b.conta_id||null,data,competencia:month+'-01',historico,valor};
  plan.categorias_escopo=escopo(plan,agrupar(categories,row=>row.superior_id));
  const dates=datasRecorrencia(plan,data,limit);
  const rows=historico?await q(consumoPrevisoesSql,[group,limit]):[];
  const estimation=estimar(plan,rows.filter(row=>row.natureza===plan.natureza&&categoriaCompativel(plan,row)),today,dates.length);
  const displayFrom=month<today.slice(0,7)?month+'-01':today;
  const slots=distribuirPrevisao(quantia(estimation.estimativa),datasDistribuicao(plan,dates),displayFrom);
  let cycles;
  if(plan.cartao_id){
    if(!/^[1-9]\d{0,17}$/.test(String(plan.cartao_id)))reject(400,'Selecione o cartão da previsão.');
    const [card]=await q('SELECT * FROM cartoes_credito WHERE grupo_id=$1 AND id=$2 AND ativo',[group,plan.cartao_id]);
    if(!card)reject(400,'Selecione um cartão ativo desta família.');
    cycles=await calendario(q,group,card);
  }
  return {...estimation,competencia:plan.competencia,distribuicao:slots.map(slot=>({
    data:slot.data,vencimento:cycles?cycles.ciclo(cycles.competencia(slot.data)).vencimento:slot.data,valor:decimal(slot.valor)
  }))};
}

export async function calcularPrevisoes({q,group,inicio,fim,de,virtuais=[],cenario=100,reprocessar=null,sugerir=false}){
  const from=de??inicio.slice(0,7)+'-01';
  const rules=await regrasPrevisao(q,group);
  if(!rules.length&&!sugerir)return {regras:[],planos:[],eventos:[],faturas_incompletas:[]};
  const categories=await q('SELECT id,superior_id,nome FROM categorias WHERE grupo_id=$1',[group]);
  const byParent=agrupar(categories,r=>r.superior_id);
  const categoryNames=new Map(categories.map(row=>[row.id,row.nome]));
  const incomplete=await q(`SELECT g.fatura_id,g.restante,g.revisar,g.competencia::text
    FROM faturas_classificacao_previsoes_posicao g JOIN posicao_faturas f ON f.id=g.fatura_id
    WHERE g.grupo_id=$1 AND g.competencia BETWEEN date_trunc('month',$2::date)::date AND $3 AND
      ((g.versao>0 AND g.restante>0) OR (g.versao=0 AND g.complemento>0 AND
        (f.revisar_rateio OR NOT EXISTS(SELECT 1 FROM faturas_rateios r WHERE r.fatura_id=g.fatura_id))))`,[group,from,fim]);
  const rows=await q(consumoPrevisoesSql,[group,monthEnd(fim.slice(0,7))]);
  const snapshotFrom=de?from:rules.filter(rule=>rule.periodicidade==='unica').reduce((earliest,rule)=>min(earliest,rule.data),from);
  const overrides=await q(`SELECT plano_id,competencia::text,revisao,fechamento FROM previsoes_competencias
    WHERE grupo_id=$1 AND competencia BETWEEN date_trunc('month',$2::date)::date AND $3 ORDER BY competencia`,[group,snapshotFrom,fim]);
  const revisions=new Map(overrides.map(r=>[r.plano_id+':'+r.competencia,r]));
  const history=agrupar(rows,r=>r.natureza);
  const byMonth=agrupar([...rows,...virtuais],key);
  const plans=[];
  for(const p of rules){
    // Previsões legadas continuam disponíveis no histórico, fora da janela das recorrências.
    const lower=p.periodicidade==='unica'&&!de?p.data:from;
    const inactive=['Cancelada','Encerrada'].includes(p.situacao);
    const dates=inactive&&p.periodicidade==='unica'&&p.data>=inicio.slice(0,7)+'-01'?[]:datasRecorrencia(p,lower,monthEnd(fim.slice(0,7)))
      .filter(date=>!inactive||date<inicio);
    for(const [month,slots] of agrupar(dates,date=>date.slice(0,7))){
      const competencia=month+'-01',rev=revisions.get(p.id+':'+competencia);
      if(rev?.fechamento)continue;
      const plan={...p,...rev?.revisao,plano_id:p.id,categorias_escopo:escopo(p,byParent),
        id:p.periodicidade==='unica'?p.id:p.id+'@'+month,competencia,data:slots[0]};
      const historical=(history.get(plan.natureza)??[]).filter(row=>categoriaCompativel(plan,row));
      const result=estimar(plan,historical,inicio,slots.length);
      const average=estimar({...plan,historico:6,metodo:'media',valor:'0',margem:0},historical,inicio,1).estimativa;
      plans.push({...plan,...result,media_seis_meses:average,datas:datasDistribuicao(plan,slots)});
    }
  }
  if(reprocessar){
    const snapshot=overrides.find(row=>row.plano_id===reprocessar&&row.fechamento)?.fechamento;
    if(snapshot)plans.push({...snapshot,itens_consumo:[],fechada:true});
  }
  const frozen=overrides.filter(row=>row.fechamento&&row.plano_id!==reprocessar).map(row=>row.fechamento);
  const events=[],cards=new Map();
  for(const [k,groupPlans] of agrupar(plans,key)){
    const scaled=groupPlans.map(p=>({...p,estimativa:p.estimativa==null?null:decimal(round(quantia(p.estimativa)*BigInt(cenario),100n))}));
    const alreadyAllocated=new Map();
    for(const closed of frozen.filter(row=>key(row)===k))for(const item of closed.itens_consumo??[]){
      alreadyAllocated.set(item.id,(alreadyAllocated.get(item.id)??0n)+quantia(item.considerado));
    }
    const eligible=(byMonth.get(k)??[]).map(row=>{
      const value=quantia(row.valor),taken=alreadyAllocated.get(row.id)??0n;
      return {...row,valor:decimal(value>=0n?value-min(value,max(0n,taken)):value-max(value,min(0n,taken)))};
    });
    const allocation=alocarConsumo(scaled,eligible);
    for(const p of groupPlans){
      const {realizado,compromisso,itens}=allocation.get(p.id);
      const total=max(0n,realizado+compromisso);
      const estimate=quantia(scaled.find(row=>row.id===p.id).estimativa);
      const encerrada=p.competencia.slice(0,7)<inicio.slice(0,7);
      const remaining=p.estimativa==null?0n:max(0n,estimate-total);
      Object.assign(p,{estimativa:p.estimativa==null?null:decimal(estimate),realizado:decimal(realizado),
        compromisso:decimal(compromisso),consumido:decimal(total),complemento:decimal(encerrada?0n:remaining),
        excedido:p.estimativa==null?null:decimal(max(0n,total-estimate)),desvio:p.estimativa==null?null:decimal(total-estimate),
        percentual:estimate?Number(round(total*1000n,estimate))/10:null,
        abaixo_media:p.natureza==='Despesa'&&estimate>0n&&estimate*100n<quantia(p.media_seis_meses)*80n,
        aumento_consumo:p.natureza==='Despesa'&&quantia(p.media_seis_meses)>0n&&realizado*100n>quantia(p.media_seis_meses)*120n,
        itens_consumo:itens.map(item=>({...item,categoria:categoryNames.get(item.categoria_id)})),
        sobreposicao:groupPlans.some(other=>other.id!==p.id&&other.categorias_escopo.some(id=>p.categorias_escopo.includes(id))),
        status:encerrada?'Encerrada':p.estimativa==null?'Sem histórico':total>estimate?'Excedida':
          total===estimate?'Integralmente consumida':total?'Parcialmente consumida':'Não iniciada'});
      if(!remaining||encerrada)continue;
      if(p.cartao_id&&!cards.has(p.cartao_id)){
        const [card]=await q('SELECT * FROM cartoes_credito WHERE grupo_id=$1 AND id=$2',[group,p.cartao_id]);
        cards.set(p.cartao_id,{card,ciclos:await calendario(q,group,card)});
      }
      const card=p.cartao_id?cards.get(p.cartao_id):null;
      for(const slot of distribuirPrevisao(remaining,p.datas,inicio)){
        const cashDate=card?card.ciclos.ciclo(card.ciclos.competencia(slot.data)).vencimento:slot.data;
        if(cashDate>fim)continue;
        events.push({id:'plano-'+p.id+(p.datas.length>1?'-'+slot.data:''),previsao_id:p.id,plano_id:p.plano_id,
          categoria_id:p.categoria_id,categorias_escopo:p.categorias_escopo,cartao_id:p.cartao_id,restringir_consumo:p.restringir_consumo,
          data:max(inicio,cashDate),ocorrencia:slot.data,competencia:p.competencia,
          conta_id:card?card.card.conta_id:p.conta_id,descricao:p.descricao,natureza:'Previsão',
          natureza_previsao:p.natureza,incerto:p.natureza==='Receita',valor:decimal(slot.valor*(p.natureza==='Receita'?1n:-1n))});
      }
    }
  }
  plans.push(...frozen.map(row=>({...row,status:'Encerrada',complemento:'0.00',fechada:true})));
  let recorrencias_variaveis=[];
  if(sugerir&&rows.some(row=>row.recorrencia_id)){
    const active=await q(`SELECT r.id FROM despesas_recorrentes r WHERE r.grupo_id=$1
      AND r.inicio<=date_trunc('month',$2::date)::date
      AND (r.fim IS NULL OR r.fim>=date_trunc('month',$2::date)::date)
      AND (r.interrupcao IS NULL OR r.interrupcao>date_trunc('month',$2::date)::date)
      AND NOT EXISTS(SELECT 1 FROM despesas_recorrentes_suspensoes s WHERE s.recorrencia_id=r.id
        AND s.inicio<=$2::date AND (s.retomada IS NULL OR s.retomada>$2::date))`,[group,inicio]);
    recorrencias_variaveis=recorrenciasVariaveis(rows,active.map(row=>row.id),plans,inicio.slice(0,7));
  }
  return {regras:rules,planos:plans.sort((a,b)=>a.data.localeCompare(b.data)),eventos:events,
    faturas_incompletas:incomplete,recorrencias_variaveis};
}

export function abaterCompraPrevista(events,p,total){
  let remaining=total;
  const eligible=events.filter(e=>(e.previsao_id||e.id?.startsWith('plano-'))&&e.natureza_previsao!=='Receita'&&
    p.categoria_id&&categoriaCompativel(e,p)&&e.competencia?.slice(0,7)===p.data.slice(0,7)&&corresponde(e,p))
    .sort((a,b)=>prioridade(a,b)||
      Number(b.ocorrencia>=p.data)-Number(a.ocorrencia>=p.data)||a.data.localeCompare(b.data));
  const values=new Map();
  for(const e of eligible){
    const reduction=min(remaining,max(0n,-quantia(e.valor)));
    values.set(e.id,decimal(quantia(e.valor)+reduction));
    remaining-=reduction;
    if(!remaining)break;
  }
  return {events:events.map(e=>values.has(e.id)?{...e,valor:values.get(e.id)}:e),coberto:decimal(total-remaining)};
}
