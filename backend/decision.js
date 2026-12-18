import {centavos,decimal,dia,parcelar} from './valores.js';
import {clean,digest,reject} from './services.js';
import {planejamento,serie} from './planejamento.js';
import {abaterCompraPrevista} from './previsoes.js';
import {planoCompra,calendario,mes,dataDoMes} from './ciclos.js';
import {limite} from './faturas.js';
import {obrigacoesDecision} from './central-financeira.js';

const cents=x=>centavos(x,true,24);
const min=(a,b)=>a<b?a:b;
const money=x=>centavos(x||'0');
const shift=(date,n)=>new Date(Date.parse(date)+86400000*n).toISOString().slice(0,10);
const scores=['Compatível','Atenção','Não recomendada','Dados insuficientes'];

export const necessidades=['Essencial','Necessária','Planejada','Desejo pessoal','Supérflua','Emergencial'];
const horizontes=[30,60,90,180,365,730];
const preferencias=['equilibrio','custo','parcela','prazo','liquidez'];
const inteiro=(value,min,max)=>{
  const n=Number(value);
  if(!Number.isInteger(n)||n<min||n>max)reject(400,'Parâmetro de simulação fora do intervalo.');
  return n;
};
const texto=(value,max)=>value==null||value===''?null:clean(value,max);

export function configuracao(b={}){
  if(typeof b!=='object'||b===null||Array.isArray(b))reject(400,'Configuração inválida.');
  const horizonte=Number(b.horizonte??365),preferencia=b.preferencia??'equilibrio';
  const alerta=inteiro(b.alerta??100,1,1000),comprometimento=inteiro(b.comprometimento??100,alerta,1000);
  if(!horizontes.includes(horizonte)||!preferencias.includes(preferencia))reject(400,'Horizonte ou preferência inválida.');
  if(!Array.isArray(b.protegidas??[])||(b.protegidas?.length??0)>50)reject(400,'Confira as contas protegidas.');
  return {horizonte,preferencia,alerta,comprometimento,reserva:decimal(money(b.reserva)),
    margem:decimal(money(b.margem)),reflexao_padrao:inteiro(b.reflexao_padrao??0,0,366),
    imprevisto_padrao:decimal(centavos(b.imprevisto_padrao||'500')),max_parcelas:inteiro(b.max_parcelas??12,1,120),utilizacao:inteiro(b.utilizacao??100,1,100),
    incluir_incertas:b.incluir_incertas===true,alertar_reflexao:b.alertar_reflexao===true,alertar_data:b.alertar_data===true,protegidas:[...new Set((b.protegidas??[]).map(ident))].sort()};
}

function imprevistos(items=[]){
  if(!Array.isArray(items)||items.length>8)reject(400,'Informe até oito imprevistos.');
  return items.map(item=>{
    if(!item||typeof item!=='object')reject(400,'Confira o imprevisto.');
    const tipo=item.tipo;
    if(!['despesa','renda','atraso','recorrentes'].includes(tipo))reject(400,'Tipo de imprevisto inválido.');
    return {tipo,data:dia(item.data),duracao:inteiro(item.duracao??30,1,730),
      ...(tipo==='despesa'?{valor:decimal(centavos(item.valor))}:tipo==='atraso'?
        {dias:inteiro(item.dias??7,1,365)}:{percentual:inteiro(item.percentual,1,100)})};
  });
}

export function premissas(b){
  const valor=centavos(b.valor),entrada=money(b.entrada),desconto=money(b.desconto);
  const quantidade=inteiro(b.quantidade??1,1,120),taxa=money(b.taxa);
  if(taxa>10000n)reject(400,'Informe uma taxa mensal de até 100%.');
  const principal=valor-desconto-entrada;
  // Juros simples mensais sobre o saldo financiado durante o prazo informado.
  const encargos=b.total_parcelado?centavos(b.total_parcelado)-principal:taxa?(principal*taxa*BigInt(quantidade)+5000n)/10000n:money(b.encargos);
  const total=valor+encargos-desconto;
  const data=dia(b.data),vencimento=dia(b.cartao_id?data:b.vencimento||data);
  const descontoVista=money(b.desconto_vista||b.desconto);
  if(descontoVista>=valor)reject(400,'O desconto à vista deve ser menor que o preço.');
  if(encargos<0n||desconto>=valor||entrada>=valor-desconto||
    total>=10n**18n||total-entrada<BigInt(quantidade)||vencimento<data)reject(400,'Confira preço, entrada, desconto, encargos, parcelas e datas.');
  if(b.final)dia(b.final);
  const necessidade=b.necessidade||null;
  if(necessidade&&!necessidades.includes(necessidade))reject(400,'Grau de necessidade inválido.');
  return {descricao:b.descricao?clean(b.descricao):'Compra simulada',data,vencimento,final:b.final||null,quantidade,valor:decimal(valor),entrada:decimal(entrada),
    encargos:decimal(encargos),desconto:decimal(desconto),desconto_vista:decimal(descontoVista),total:decimal(total),categoria_id:b.categoria_id,
    conta_id:b.conta_id,cartao_id:b.cartao_id||null,origem_id:b.origem_id||null,
    pagamento_id:b.pagamento_id?ident(b.pagamento_id):null,contraparte_id:b.contraparte_id?ident(b.contraparte_id):null,
    observacoes:texto(b.observacoes,500),necessidade,prioridade:inteiro(b.prioridade??3,1,5),taxa:decimal(taxa),
    total_parcelado:b.total_parcelado?decimal(centavos(b.total_parcelado)):null,
    configuracao:configuracao(b.configuracao),imprevistos:imprevistos(b.imprevistos),rendimento:decimal(money(b.rendimento))};
}

export function comparar(base,p,parts,available,extra=0n,detalhar=true){
  const config=p.configuracao??configuracao();
  const total=cents(p.total),month=p.data.slice(0,7);
  const plans=base.planos.filter(x=>p.categoria_id&&x.categoria_id===p.categoria_id&&x.data.startsWith(month));
  const budget=plans.find(x=>x.tipo==='orcamento');
  const end=[base.fim||base.janela,p.final||'',...parts.map(x=>x.vencimento)].sort().at(-1);
  const {events,coberto}=abaterCompraPrevista(base.calendario.filter(e=>e.data<=end),p,total);
  for(const part of parts)events.push({data:part.vencimento,valor:'-'+part.valor,conta_id:p.conta_id,descricao:p.descricao});
  const accounts=extra?base.contas.map(a=>a.id===p.conta_id?{...a,saldo:decimal(cents(a.saldo)+extra)}:a):base.contas;
  const after=serie(accounts,events,base.planos,base.inicio,end,true);
  const account=accounts.find(a=>a.id===p.conta_id);
  const transfers=new Map();
  for(const event of base.calendario)if(event.natureza==='Transferência'&&event.data<=end&&!base.contas.find(a=>a.id===event.conta_id)?.beneficio){
    const date=event.data<base.inicio?base.inicio:event.data,v=cents(event.valor);
    const totals=transfers.get(date)??{in:0n,out:0n};
    if(v>0n)totals.in+=v;
    else totals.out-=v;
    transfers.set(date,totals);
  }
  const reasons=new Set(),months=new Map(),daily=[];
  let low=null,oldLow=null,first=null,previous=null,score=0,income=0n,out=0n,oldOut=0n;
  function flag(level,text){score=Math.max(level,score);reasons.add(text);}
  if(base.calendario.some(e=>e.data<=end&&e.falha))flag(3,'Há faturas sem valor ou ocorrências com falha na projeção.');
  if(base.calendario.some(e=>e.data<=end&&!e.conta_id&&!e.previsao_id&&cents(e.valor)<0n))
    flag(3,'Há saídas sem conta financeira definida.');
  if(config.incluir_incertas&&base.calendario.some(e=>e.data<=end&&e.incerto))flag(1,'O cenário inclui receitas estimadas.');
  if(config.protegidas.includes(p.conta_id))flag(2,'A conta escolhida está protegida.');
  const remaining=available==null?null:cents(available)-total+cents(p.entrada);
  if(remaining!=null&&base.credito_total){
    const used=cents(base.credito_total)-remaining;
    if(used*100n>cents(base.credito_total)*BigInt(config.utilizacao))flag(1,'Utilização do cartão acima do percentual desejado.');
    if(base.credito_alerta&&cents(base.credito_alerta)>0n&&used>=cents(base.credito_alerta))flag(1,'Limite de alerta do cartão atingido.');
  }
  if(base.planos.some(x=>x.status==='Sem histórico'&&x.data<=end&&!config.protegidas.includes(x.conta_id)))flag(3,'Previsão sem histórico.');
  if(available!=null&&total-cents(p.entrada)>cents(available))flag(2,'Limite do cartão excedido.');
  if(budget&&total>cents(budget.disponivel))flag(1,'Orçamento da categoria excedido.');
  const goals=base.planos.filter(x=>x.tipo==='meta'&&x.conta_id===p.conta_id).sort((a,b)=>a.data.localeCompare(b.data));
  const reserves=base.planos.filter(x=>x.tipo==='provisao'&&x.conta_id===p.conta_id&&cents(x.reservado)>0n);
  let deficitDays=0,accountLow=null,lastDeficit=null,monthlyLow=null;
  const deficitMonths=new Set(),goalImpacts=new Map(),uncovered=new Map();
  for(let i=0;i<after.length;i++){
    const d=after[i],b=base.antes[i],v=cents(d.livre),old=cents(b.livre);
    const a=cents(d.posicoes[p.conta_id]),prior=cents(b.posicoes[p.conta_id]);
    if(old<0n&&!previous)previous={data:d.data,valor:b.livre};
    if(v<0n&&!first)first={data:d.data,valor:d.livre};
    accountLow=accountLow===null?a:min(a,accountLow);
    if(v<0n||a<0n){deficitDays++;deficitMonths.add(d.data.slice(0,7));lastDeficit=d.data;}
    if(v<0n&&v<old)flag(2,old<0n?'Déficit agravado.':'Novo déficit.');
    if(v<0n&&v>=old)flag(1,'Déficit preexistente permanece na projeção.');
    if(v<cents(config.reserva)&&v<old)flag(2,'Reserva mínima configurada comprometida.');
    else if(v<cents(config.reserva)+cents(config.margem)&&v<old)flag(1,'O saldo ficou abaixo da margem de segurança.');
    if(a<prior&&a<0n)flag(2,'Saldo livre insuficiente em '+account.nome+'.');
    if(a<prior&&a<cents(account.minimo))flag(1,'Margem mínima violada.');
    if(a<prior){
      let required=0n;
      for(const g of goals){
        if(d.data>=g.data)required+=cents(g.valor)-cents(g.reservado);
        if((d.data>=g.data&&a<required)||(a<0n&&cents(g.reservado)>0n)){
          flag(1,'Meta em risco · '+g.descricao);
          if(!goalImpacts.has(g.id))goalImpacts.set(g.id,{id:g.id,descricao:g.descricao,data:g.data,
            reducao:decimal(min(prior-a,required>a?required-a:prior-a)),atraso:null});
        }
      }
      if(a<0n)for(const r of reserves)if(d.data<r.data)flag(1,'Reserva em risco · '+r.descricao);
    }
    low=low===null?v:min(low,v);oldLow=oldLow===null?old:min(oldLow,old);
    const transfer=transfers.get(d.data)??{in:0n,out:0n};
    const entrada=cents(d.entradas)-transfer.in,saida=cents(d.saidas)-transfer.out,saidaBase=cents(b.saidas)-transfer.out;
    income+=entrada;out+=saida;oldOut+=saidaBase;
    if(detalhar&&(v<0n||Object.entries(d.posicoes).some(([id,value])=>id!=='null'&&cents(value)<0n)))uncovered.set(d.data,d);
    const row={id:d.data,data:d.data,antes:b.livre,depois:d.livre,diferenca:decimal(v-old),conta:d.posicoes[p.conta_id]};
    if(detalhar)daily.push({...row,entradas:decimal(entrada),saidas:decimal(saida),saidas_base:decimal(saidaBase),reserva:d.reserva,reserva_base:b.reserva});
    const key=d.data.slice(0,7);
    if(detalhar){
      const m=months.get(key);
      months.set(key,{...row,id:key,mes:key,minimo:decimal(m?min(cents(m.minimo),v):v),
        entradas:decimal(cents(m?.entradas??'0')+entrada),saidas:decimal(cents(m?.saidas??'0')+saida),
        saidas_base:decimal(cents(m?.saidas_base??'0')+saidaBase),reserva:d.reserva,reserva_base:b.reserva});
    }
  }
  if(previous)reasons.add('Déficit preexistente em '+previous.data+'.');
  if(income>0n&&out>oldOut&&out*100n>income*BigInt(config.alerta)&&(config.alerta!==100||config.comprometimento!==100))
    flag(1,out*100n>income*BigInt(config.comprometimento)?'Comprometimento da renda acima do objetivo.':'Comprometimento da renda acima do alerta.');
  if(!detalhar)return {status:scores[score],minimo:decimal(low),minimo_conta:decimal(accountLow),limite_restante:remaining==null?null:decimal(remaining),motivos:[...reasons]};
  for(const month of months.values())monthlyLow=monthlyLow===null?cents(month.depois):min(monthlyLow,cents(month.depois));
  const compromissos_expostos=base.calendario.filter(event=>{
    const date=event.data<base.inicio?base.inicio:event.data,d=uncovered.get(date);
    return d&&event.natureza!=='Transferência'&&cents(event.valor)<0n&&cents(d.posicoes[event.conta_id]??d.livre)<0n;
  }).slice(0,20).map(event=>({data:event.data,descricao:event.descricao,valor:event.valor}));
  const percent=x=>income?decimal(x*10000n/income)+'%':'Sem entradas';
  const confirmed=serie(base.contas,base.calendario.filter(e=>!e.previsao_id&&!e.incerto),base.planos,base.inicio,end);
  const conservative=serie(accounts,events.filter(e=>!e.incerto),base.planos,base.inicio,end);
  return {status:scores[score],motivos:[...reasons],minimo:decimal(low),anterior:decimal(oldLow),primeiro:first,preexistente:previous,
    coberto_por_previsao:coberto,saldo_final_sem_previsoes:confirmed.at(-1).livre,saldo_final_conservador:conservative.at(-1).livre,
    entradas:decimal(income),saidas:decimal(out),saidas_base:decimal(oldOut),comprometimento:percent(out),comprometimento_base:percent(oldOut),
    dias:daily,meses:[...months.values()],parcelas:parts,limite:available,limite_restante:remaining==null?null:decimal(remaining),
    saldo_atual:account?.saldo,minimo_conta:decimal(accountLow),saldo_final:after.at(-1).livre,saldo_final_base:base.antes[after.length-1].livre,
    minimo_mensal:decimal(monthlyLow),reserva:after.at(-1).reserva,meses_afetados:new Set(parts.map(row=>row.vencimento.slice(0,7))).size,
    dias_insuficientes:deficitDays,meses_insuficientes:deficitMonths.size,
    recuperacao:lastDeficit&&lastDeficit<end?shift(lastDeficit,1):null,compromissos_expostos,metas:[...goalImpacts.values()]};
}


function ordem(a,b){return cents(a)<cents(b)?-1:cents(a)>cents(b)?1:0;}
const risco=status=>['Compatível','Atenção','Dados insuficientes','Não recomendada'].indexOf(status);
const resumo=r=>({minimo:r.minimo,dias_insuficientes:r.dias_insuficientes,meses_insuficientes:r.meses_insuficientes,
  recuperacao:r.recuperacao,reserva:r.reserva,compromissos_expostos:r.compromissos_expostos,credito_adicional:decimal(-min(0n,min(cents(r.minimo),cents(r.minimo_conta))))});

function pontuar(r,p,stress){
  if(r.status==='Dados insuficientes')return null;
  const fatores=[
    ['Liquidez e fluxo de caixa',30,r.dias_insuficientes?0:30],
    ['Preservação da reserva',20,cents(r.minimo)<cents(p.configuracao.reserva)?0:20],
    ['Comprometimento da renda',15,r.entradas==='0.00'?null:
      cents(r.saidas)*100n<=cents(r.entradas)*BigInt(p.configuracao.alerta)?15:5],
    ['Endividamento e crédito',10,r.limite_restante!=null&&cents(r.limite_restante)<0n?0:10],
    ['Resistência a imprevistos',10,stress?stress.dias_insuficientes?0:10:null],
    ['Impacto nas metas',10,r.metas.length?0:10],
    ['Custo financeiro',5,cents(p.encargos)>0n?0:5]
  ].map(([fator,peso,pontos])=>({fator,peso,pontos}));
  const known=fatores.filter(f=>f.pontos!==null);
  let valor=Math.round(100*known.reduce((n,f)=>n+f.pontos,0)/known.reduce((n,f)=>n+f.peso,0));
  if(r.status==='Não recomendada')valor=Math.min(valor,39);
  if(r.status==='Atenção')valor=Math.min(valor,79);
  const faixa=valor>=80?'Favorável':valor>=60?'Atenção':valor>=40?'Risco elevado':'Desfavorável';
  return {valor,faixa,fatores,limitado_por:r.status==='Compatível'?null:r.status};
}

function stressEvents(base,p){
  let events=base.calendario;
  for(const e of p.imprevistos){
    if(e.tipo==='despesa'){
      events=[...events,{data:e.data,conta_id:p.conta_id,valor:'-'+e.valor,descricao:'Despesa imprevista',natureza:'Despesa'}];
      continue;
    }
    const end=shift(e.data,e.duracao);
    events=events.map(row=>{
      if(row.data<e.data||row.data>=end)return row;
      if(e.tipo==='atraso'&&row.natureza==='Receita')return {...row,data:shift(row.data,e.dias)};
      if(e.tipo==='renda'&&row.natureza==='Receita'||e.tipo==='recorrentes'&&row.natureza==='Despesa'&&row.recorrente)
        return {...row,valor:decimal(cents(row.valor)*BigInt(e.tipo==='renda'?100-e.percentual:100+e.percentual)/100n)};
      return row;
    });
  }
  return events;
}
function repartir(v,total){
  const split=parcelar(total-cents(v.p.entrada),v.p.quantidade,v.p.data);
  return v.parts.map(x=>x.numero?{...x,valor:split[x.numero-1].valor}:x);
}

export async function decidir(ctx,input,completo=true,poder=false){
  const {q,group,user,recorrencias}=ctx;
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
  const p=premissas({...input,data:input.data||today});
  if(p.data<today||[p.data,p.vencimento,p.final||'',...p.imprevistos.map(x=>x.data)].some(d=>d>shift(today,3660))||
    p.imprevistos.some(x=>x.data<today))reject(400,'Informe datas de hoje até dez anos.');
  const cards=await q('SELECT * FROM cartoes_credito WHERE grupo_id=$1 AND ativo ORDER BY id',[group]);
  const methods=await q('SELECT id,exige_cartao,parcelamento FROM tipos_pagamento WHERE grupo_id=$1 AND ativo ORDER BY id',[group]);
  const defaultCredit=methods.find(m=>m.exige_cartao&&m.parcelamento);
  const accounts=await q('SELECT a.id FROM contas_financeiras a JOIN tipos_conta t ON t.id=a.tipo_id WHERE a.grupo_id=$1 AND a.ativo AND a.projetar AND NOT t.beneficio ORDER BY a.id',[group]);
  const eligible=id=>accounts.some(a=>a.id===id)&&!p.configuracao.protegidas.includes(id);
  if(p.configuracao.protegidas.some(id=>!accounts.some(a=>a.id===id)))reject(400,'Confira as contas protegidas.');
  if(p.categoria_id&&!(await q("SELECT 1 FROM categorias WHERE grupo_id=$1 AND id=$2 AND ativo AND natureza='Despesa'",[group,ident(p.categoria_id)])).length)reject(400,'Categoria indisponível.');
  if(p.contraparte_id&&!(await q('SELECT 1 FROM contrapartes WHERE grupo_id=$1 AND id=$2 AND ativo',[group,p.contraparte_id])).length)reject(400,'Estabelecimento indisponível.');
  if(p.origem_id&&!(await q("SELECT 1 FROM objetivos WHERE grupo_id=$1 AND id=$2 AND tipo='desejo' AND NOT encerrado AND documento_id IS NULL",[group,ident(p.origem_id)])).length)reject(409,'Desejo indisponível.');
  const quick=()=>({versao_motor:2,status:'Dados insuficientes',motivos:['Selecione a conta financeira para projetar a compra.'],premissas:p,capacidade:[]});
  if(!p.cartao_id&&!p.conta_id){
    const options=accounts.filter(a=>eligible(a.id));
    if(!options.length||options.length!==1&&!poder)return quick();
    p.conta_id=options[0].id;
  }
  const limits=new Map(),calendars=new Map();
  async function schedule(v){
    const card=v.cartao_id&&cards.find(c=>c.id===v.cartao_id);
    const method=v.pagamento_id?methods.find(m=>m.id===v.pagamento_id):card?defaultCredit:null;
    if(v.pagamento_id&&!method||method&&(Boolean(card)!==method.exige_cartao||v.quantidade>1&&!method.parcelamento))
      reject(400,'Meio de pagamento incompatível com as condições.');
    if(v.cartao_id&&(!card||!method||!card.conta_id))reject(400,'Cartão, conta da fatura ou meio de crédito indisponível.');
    if(card)v.conta_id=card.conta_id;
    if(!eligible(v.conta_id))reject(400,'Escolha uma conta ativa de projeção sem benefício e sem proteção.');
    const entry=cents(v.entrada),financed=cents(v.total)-entry;
    if(card&&!calendars.has(card.id))calendars.set(card.id,await calendario(q,group,card));
    const parts=card?await planoCompra(q,group,card,{ocorrencia:v.data,valor:decimal(financed),quantidade:v.quantidade},calendars.get(card.id)):
      parcelar(financed,v.quantidade,v.vencimento);
    if(card&&!limits.has(card.id))limits.set(card.id,(await limite(q,group,card)).disponivel);
    if(entry)parts.unshift({numero:0,vencimento:v.data,valor:v.entrada});
    return {p:v,parts,available:card?limits.get(card.id):null,credit:card?.limite,alert:card?.alerta,cardName:card?.nome,preferredDay:card?.melhor_dia,method:method?.id??null};
  }
  const main=await schedule(p),variants=[];
  async function add(label,changes,kind){
    try{variants.push({...await schedule(premissas({...p,...changes})),label,kind});}
    catch(e){if(![400,409].includes(e.status))throw e;}
  }
  const horizon=shift(today,p.configuracao.horizonte),searchEnd=shift(p.data,p.configuracao.horizonte);
  if(completo&&!poder){
    const scan=await q('SELECT DISTINCT vencimento::text AS data FROM titulos_financeiros_posicao WHERE grupo_id=$1 AND NOT cancelado AND saldo>0 AND vencimento BETWEEN $2 AND $3 ORDER BY 1',[group,p.data,searchEnd]);
    const dates=new Set([searchEnd,...[30,60,90,180].filter(n=>n<p.configuracao.horizonte).map(n=>shift(p.data,n))]);
    for(const {data} of scan)dates.add(data);
    if(p.cartao_id){
      const cal=calendars.get(p.cartao_id);
      for(let month=p.data.slice(0,7);month<=searchEnd.slice(0,7);month=mes(month,1)){
        const cycle=cal.ciclo(month);
        dates.add(cycle.fechamento);dates.add(shift(cycle.fechamento,1));
        if(main.preferredDay)dates.add(dataDoMes(month,main.preferredDay));
      }
    }
    const offset=Math.round((Date.parse(p.vencimento)-Date.parse(p.data))/86400000);
    if(p.data>today)await add('Comprar hoje',{data:today,vencimento:shift(today,offset)},'data');
    for(const date of [...dates].sort())if(date>p.data&&date<=searchEnd)
      await add('Adiar compra',{data:date,vencimento:shift(date,offset)},'data');
    await add('À vista',{cartao_id:null,pagamento_id:null,entrada:'0',encargos:'0',desconto:p.desconto_vista,
      taxa:'0',total_parcelado:null,vencimento:p.data,quantidade:1},'pagamento');
    if(p.cartao_id||p.quantidade>1){
      for(const n of new Set([1,2,3,6,10,12,p.configuracao.max_parcelas]))
        if(n!==p.quantidade&&n<=p.configuracao.max_parcelas&&!p.total_parcelado)
          await add(n+' parcelas',{quantidade:n},'parcelas');
    }
    for(const c of cards)if(c.id!==p.cartao_id&&eligible(c.conta_id))
      await add(c.nome,{cartao_id:c.id,pagamento_id:null},'cartao');
  }
  if(poder){
    for(const a of accounts.filter(a=>eligible(a.id)))for(const days of [0,30,90,180]){
      const data=shift(today,days);
      await add(a.id,{conta_id:a.id,data,vencimento:data},'conta');
    }
    for(const c of cards)if(eligible(c.conta_id))await add(c.nome,{cartao_id:c.id,quantidade:p.configuracao.max_parcelas},'credito');
  }
  const endFor=v=>[horizon,v.p.final||'',v.parts.at(-1).vencimento,...v.p.imprevistos.map(e=>shift(e.data,e.duracao+(e.dias??0)))].sort().at(-1);
  const end=[endFor(main),...variants.map(endFor)].sort().at(-1);
  async function carregarProjecao(fim){
    const base=await planejamento({q,user,req:{query:{}}},fim,options=>obrigacoesDecision(ctx,{...options,...recorrencias}));
    base.contas.push({id:null,saldo:'0',nome:'Sem conta',minimo:'0'});
    base.contas=base.contas.filter(a=>!p.configuracao.protegidas.includes(a.id));
    base.calendario=base.calendario.filter(e=>p.configuracao.incluir_incertas||!e.incerto||e.falha);
    base.calendario=base.calendario.flatMap(e=>{
      if(!p.configuracao.protegidas.includes(e.conta_id))return [e];
      return (e.falha||cents(e.valor)<0n&&e.natureza!=='Transferência')?[{...e,conta_id:null}]:[];
    });
    base.antes=serie(base.contas,base.calendario,base.planos,base.inicio,fim,true);
    return base;
  }
  const base=await carregarProjecao(end);
  if(completo&&!poder){
    const dates=new Set(variants.filter(v=>v.kind==='data').map(v=>v.p.data));
    const offset=Math.round((Date.parse(p.vencimento)-Date.parse(p.data))/86400000);
    for(const date of new Set(base.calendario.map(row=>row.data)))if(date>p.data&&date<=searchEnd&&!dates.has(date)){
      await add('Adiar compra',{data:date,vencimento:shift(date,offset)},'data');
      if(variants.at(-1)?.p.data===date&&endFor(variants.at(-1))>end)variants.pop();
    }
  }
  const contextFor=(v,fim)=>({...base,fim,credito_total:v.credit,credito_alerta:v.alert});
  if(poder){
    return {capacidade:variants.map(v=>{
      const expiry=endFor(v),financial=contextFor(v,expiry),account=base.contas.find(a=>a.id===v.p.conta_id);
      const bound=v.available!=null?cents(v.available):cents(account.saldo)+base.calendario
        .filter(e=>e.data<=expiry&&e.conta_id===account.id&&cents(e.valor)>0n).reduce((sum,e)=>sum+cents(e.valor),0n);
      let lo=BigInt(v.p.quantidade),hi=bound,max=0n;
      const empty=comparar(financial,{...v.p,total:'0.00'},[],v.available,0n,false);
      while(lo<=hi){
        const price=(lo+hi)/2n;
        const r=comparar(financial,{...v.p,total:decimal(price)},repartir(v,price),v.available,0n,false);
        if(r.status==='Compatível'){max=price;lo=price+1n;}else hi=price-1n;
      }
      const pagamento=repartir(v,max||BigInt(v.p.quantidade)).at(-1).valor;
      return {id:[v.kind,v.p.cartao_id||v.p.conta_id,v.p.data].join('-'),tipo:v.kind,nome:v.kind==='credito'?v.label:account.nome,
        data:v.p.data,conta_id:v.p.conta_id,cartao_id:v.p.cartao_id,parcelas:v.p.quantidade,saldo:account.saldo,limite:v.available,
        maximo:empty.status==='Dados insuficientes'?null:decimal(max),parcela_maxima:max?pagamento:'0.00',horizonte:expiry,motivos:empty.motivos};
    })};
  }
  const mainEnd=endFor(main);
  const original=mainEnd===end?base:await carregarProjecao(mainEnd);
  const mainBase={...original,credito_total:main.credit,credito_alerta:main.alert};
  const result=comparar(mainBase,p,main.parts,main.available);
  const assinatura=digest(JSON.stringify([2,p,result,main.method,
    original.contas.map(a=>[a.id,a.saldo,a.minimo]).sort(),original.planos.map(a=>[a.tipo,a.id,a.valor,a.reservado,a.versao])]));
  const report={versao_motor:2,data_base:base.inicio,premissas:p,...result,assinatura,pagamento_id:main.method};
  if(!completo)return report;
  if(p.imprevistos.length){
    const calendar=stressEvents(mainBase,p);
    const stress={...mainBase,calendario:calendar,antes:serie(mainBase.contas,calendar,mainBase.planos,mainBase.inicio,mainBase.fim,true)};
    const neutral={...p,categoria_id:null,total:'0.00',entrada:'0.00'};
    report.imprevistos={normal:resumo(comparar(mainBase,neutral,[],null)),compra:resumo(result),
      imprevisto:resumo(comparar(stress,neutral,[],null)),compra_imprevisto:resumo(comparar(stress,p,main.parts,main.available))};
  }
  if((p.necessidade==='Desejo pessoal'||p.necessidade==='Supérflua')&&result.status!=='Compatível')
    report.reflexao='Use a lista de desejos para definir uma data de reavaliação.';
  if((p.necessidade==='Essencial'||p.necessidade==='Emergencial')&&result.status==='Não recomendada')
    report.reflexao='Compare alternativas de menor valor ou outros vencimentos para atender à necessidade.';
  report.score=pontuar(result,p,report.imprevistos?.compra_imprevisto);
  const alternative=(v,i)=>{
    const r=comparar(contextFor(v,end),v.p,v.parts,v.available,0n,false);
    return {id:i+1,descricao:v.label||(v.cardName?'Original · '+v.cardName:'Original'),tipo:v.kind||'original',status:r.status,total:v.p.total,
      minimo:r.minimo,parcela:v.parts.at(-1).valor,limite_restante:r.limite_restante,motivos:r.motivos,
      primeiro:v.parts.find(x=>x.numero)?.vencimento,data:v.parts.at(-1).vencimento,premissas:v.p};
  };
  const preference=p.configuracao.preferencia;
  report.alternativas=[main,...variants].map(alternative).sort((a,b)=>{
    const risk=risco(a.status)-risco(b.status);
    if(risk)return risk;
    const liquidity=ordem(b.minimo,a.minimo),cost=ordem(a.total,b.total),term=a.data.localeCompare(b.data);
    return (preference==='liquidez'?liquidity:preference==='parcela'?ordem(a.parcela,b.parcela):
      preference==='prazo'?term:preference==='equilibrio'?cost||liquidity:cost)||cost||term||liquidity;
  });
  const dates=report.alternativas.filter(x=>x.tipo==='data'&&x.status==='Compatível');
  const current=report.alternativas.find(x=>x.tipo==='original');
  const compatible=[current,...dates].filter(x=>x.status==='Compatível');
  const first=[...compatible].sort((a,b)=>a.premissas.data.localeCompare(b.premissas.data))[0];
  const best=compatible.sort((a,b)=>ordem(b.minimo,a.minimo)||
    a.premissas.data.localeCompare(b.premissas.data))[0];
  report.datas={primeira:first?.premissas.data??null,
    melhor:best?.premissas.data??null,minimo:best?.minimo??null,
    dias:best?Math.round((Date.parse(best.premissas.data)-Date.parse(today))/86400000):null};
  const cash=report.alternativas.find(x=>x.tipo==='pagamento'),rate=cents(p.rendimento);
  report.oportunidade={vista:cash?.total??null,economia_vista:cash?decimal(cents(p.total)-cents(cash.total)):null,
    aporte_alternativo:p.total,valor_futuro:rate?decimal(cents(p.total)*(10000n+rate)/10000n):null};
  function viable(price,savings){
    const total=price+cents(p.encargos)-cents(p.desconto);
    return comparar(mainBase,{...p,total:decimal(total)},repartir(main,total),main.available,savings,false).status==='Compatível';
  }
  const price=cents(p.valor);
  let lo=cents(p.entrada)+cents(p.desconto)+1n,hi=price;
  const floor=lo+BigInt(p.quantidade)-1n-cents(p.encargos);
  if(floor>lo)lo=floor;
  while(lo<=hi){
    const mid=(lo+hi)/2n;
    if(viable(mid,0n)){report.maximo=decimal(mid);lo=mid+1n;}else hi=mid-1n;
  }
  lo=0n;hi=price+cents(p.encargos);
  while(lo<=hi){
    const mid=(lo+hi)/2n;
    if(viable(price,mid)){report.poupanca=decimal(mid);hi=mid-1n;}else lo=mid+1n;
  }
  return report;
}

export function ident(v){
  if(!/^[1-9]\d{0,17}$/.test(String(v)))reject(400,'Identificador inválido.');
  return String(v);
}
