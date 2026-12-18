import {isDeepStrictEqual} from 'node:util';
import {calendario,dataDoMes,mes} from './ciclos.js';
import {cartao} from './faturas.js';
import {repository} from './config.js';
import {audit,bloquearManutencao,clean,digest,exigirPermissao,reject} from './services.js';
import {centavos,decimal,dia} from './valores.js';
import {fluxoPrevistoSql} from './projecoes.js';
import {planejadorReceita,receitaFields,validarReceita} from './receitas-recorrentes.js';

const commonFields=['descricao','observacoes','contraparte_id','categoria_id','conta_id','pagamento_id','valor','periodicidade','liquidar_automaticamente'];
const expenseFields=[...commonFields,'cartao_id','dia_vencimento'];
const actions=['suspender','reativar','encerrar','cancelar','prorrogar'];
const dateZone="(now() AT TIME ZONE 'America/Sao_Paulo')::date";
const clock=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date()).slice(0,7);
const index=month=>Number(month.slice(0,4))*12+Number(month.slice(5,7));
const max=(a,b)=>a>b?a:b;
const monthOf=value=>value?.slice(0,7)??null;
const civil=value=>value?value+'-01':null;
const ruleAt=(rules,month)=>rules.findLast(r=>r.vigencia<=month);
const suspended=(series,month)=>series.suspensoes.some(s=>s.inicio<=month&&(!s.retomada||s.retomada>month));
const ahead=(month,steps)=>mes(month,Math.min(steps,index('9999-12')-index(month)));
const until=(series,current)=>series.fim??series.interrupcao??ahead(max(series.inicio,current),windowSize()-1);
const total=rows=>rows.reduce((sum,row)=>sum+centavos(row.valor),0n);

function windowSize(){
  const months=Number(process.env.RECORRENCIAS_JANELA_MESES||12);
  if(!Number.isInteger(months)||months<1||months>120) throw Error('RECORRENCIAS_JANELA_MESES deve estar entre 1 e 120.');
  return months;
}

function eligible(series,month){
  if(month<series.inicio||(series.fim&&month>series.fim)||(series.interrupcao&&month>=series.interrupcao)||suspended(series,month)) return false;
  const rule=ruleAt(series.vigencias,month);
  return (index(month)-index(rule.ancora))%rule.periodicidade===0;
}

function schedule(series,current,from=series.inicio){
  const end=until(series,current);
  const result=[];
  for(let slot=max(series.inicio,from);slot<=end;slot=mes(slot,1)){
    if(eligible(series,slot)) result.push([slot,ruleAt(series.vigencias,slot)]);
    if(slot===end||slot==='9999-12') break;
  }
  return result;
}

function impactoReceita(plan,rows){
  const updates=new Map(plan.editar.map(item=>[item.id,item.valor]));
  const cancellations=new Set(plan.cancelar.map(item=>item.id));
  return [...rows.map(row=>{
    const anterior=row.situacao==='Cancelada'?null:row.valor;
    return {competencia:monthOf(row.competencia),anterior,
      novo:cancellations.has(row.id)?null:updates.get(row.id)??anterior,
      acao:cancellations.has(row.id)?'Cancelar':updates.has(row.id)?row.suprimida?'Reabrir':'Alterar':'Preservar'};
  }),
  ...plan.incluir.map(item=>({competencia:item.competencia,anterior:null,novo:item.valor,acao:'Gerar'}))]
    .sort((a,b)=>a.competencia.localeCompare(b.competencia));
}

function period(start,end){
  if(end&&(end<start||index(end)-index(start)>=600)) reject(400,'Informe um término válido em até 600 competências.');
}

export function recurringService({reference,saveOccurrence,deleteOccurrence,revenue=false,readIndicators=indicators}){
  const table=revenue?'receitas_recorrentes':'despesas_recorrentes';
  const link=revenue?'receita_recorrente':'recorrencia';
  const root=revenue?'/financeiro/receitas-recorrentes':'/financeiro/recorrencias';
  const prefix=revenue?'receita_recorrencia':'recorrencia';
  const fields=revenue?[...commonFields,...receitaFields]:expenseFields;
  const configOf=row=>Object.fromEntries(fields.map(key=>[key,row[key]]));
  const occurrenceConfig=row=>revenue?{...row.regra,liquidar_automaticamente:row.liquidar_automaticamente}:configOf(row);
  const referenceDate=revenue?`greatest(r.inicio,${dateZone})`:dateZone;
  const selectSeries=`SELECT r.id,r.criado_por,r.inicio::text,r.fim::text,r.interrupcao::text,r.motivo_interrupcao,r.versao,r.erro_geracao,
      CASE WHEN r.interrupcao<=${dateZone} THEN r.motivo_interrupcao WHEN r.fim<date_trunc('month',${dateZone}) THEN 'Encerrada'
        WHEN r.inicio>${dateZone} THEN 'Programada' WHEN EXISTS (
          SELECT 1 FROM ${table}_suspensoes s WHERE s.recorrencia_id=r.id AND s.inicio<=${dateZone}
            AND (s.retomada IS NULL OR s.retomada>${dateZone})) THEN 'Suspensa' ELSE 'Ativa' END AS situacao,
      v.descricao,v.observacoes,v.valor,v.periodicidade,v.dia_vencimento,v.conta_id,v.categoria_id,v.contraparte_id,v.pagamento_id,v.liquidar_automaticamente,
      ${revenue?'v.natureza_receita,v.tipo_calculo,v.regra_data,v.deslocamento,':'v.cartao_id,'}
      c.nome AS categoria,${revenue?'a.nome':'coalesce(a.nome,k.nome)'} AS conta,t.nome AS pagamento,p.nome AS contraparte,
      n.vencimento::text AS proximo_vencimento,n.valor AS proximo_valor,
      EXISTS(SELECT 1 FROM ${table}_suspensoes s WHERE s.recorrencia_id=r.id) AS tem_suspensoes,
      NOT EXISTS(SELECT 1 FROM lancamentos_financeiros d JOIN documentos_posicao s ON s.id=d.id
        WHERE d.${link}_id=r.id AND s.edicao IS DISTINCT FROM 'integral') AS pode_excluir
    FROM ${table} r
    JOIN LATERAL (SELECT * FROM ${table}_vigencias v WHERE v.recorrencia_id=r.id
      ORDER BY (v.vigencia>${referenceDate}),CASE WHEN v.vigencia<=${referenceDate} THEN v.vigencia END DESC,v.vigencia LIMIT 1) v ON true
    JOIN categorias c ON c.id=v.categoria_id JOIN tipos_pagamento t ON t.id=v.pagamento_id
    LEFT JOIN contas_financeiras a ON a.id=v.conta_id LEFT JOIN contrapartes p ON p.id=v.contraparte_id
    ${revenue?'':'LEFT JOIN cartoes_credito k ON k.id=v.cartao_id'}
    LEFT JOIN LATERAL (
      SELECT p.vencimento,p.valor FROM lancamentos_financeiros d JOIN parcelas p ON p.documento_id=d.id
      JOIN documentos_posicao s ON s.id=d.id
      WHERE d.${link}_id=r.id AND s.pendente>0 AND p.vencimento>=${dateZone}
      ORDER BY p.vencimento,p.id LIMIT 1
    ) n ON true WHERE r.grupo_id=$1`;
  
  async function getSeries(ctx,id){
    if(!/^[1-9]\d{0,17}$/.test(String(id))) reject(400,'Identificador inválido.');
    const bind=[ctx.group,id];
    const [row]=await ctx.q(selectSeries+' AND r.id=$2',bind);
    if(!row) reject(404,revenue?'Receita recorrente não encontrada.':'Despesa recorrente não encontrada.');
    const rules=await ctx.q(`SELECT vigencia::text,ancora::text,${fields.join(',')} FROM ${table}_vigencias
      WHERE grupo_id=$1 AND recorrencia_id=$2 ORDER BY vigencia`,bind);
    const pauses=await ctx.q(`SELECT inicio::text,retomada::text FROM ${table}_suspensoes
      WHERE grupo_id=$1 AND recorrencia_id=$2 ORDER BY inicio`,bind);
    return {...row,inicio:monthOf(row.inicio),fim:monthOf(row.fim),interrupcao:monthOf(row.interrupcao),
      vigencias:rules.map(rule=>({...rule,vigencia:monthOf(rule.vigencia),ancora:monthOf(rule.ancora)})),
      suspensoes:pauses.map(p=>({inicio:monthOf(p.inicio),retomada:monthOf(p.retomada)}))};
  }
  
  function occurrences(ctx,series){
    return ctx.q(`SELECT d.id,d.${link}_competencia::text AS competencia,d.ocorrencia::text,
      ${revenue?`d.receita_recorrente_regra AS regra,d.receita_recorrente_memoria AS memoria,
        a.nome AS conta,l.contas AS contas_recebimento,l.data::text AS data_recebimento,coalesce(l.valor,0) AS valor_recebido,
        CASE WHEN l.data IS NOT NULL THEN l.valor-d.valor END AS diferenca,`:'d.recorrencia_dia AS dia_vencimento,'}
      d.${link}_excecao AS excecao,d.${link}_suprimida AS suprimida,
      (d.liquidacao_automatica_desde IS NOT NULL) AS liquidar_automaticamente,
      d.descricao,d.observacoes,d.contraparte_id,d.conta_id,d.pagamento_id,d.cartao_id,d.valor,
      p.id AS parcela_id,p.vencimento::text,p.fatura_id,r.categoria_id,s.versao,${revenue?"CASE WHEN d.valor=0 AND d.receita_recorrente_suprimida THEN NULL ELSE s.edicao END AS edicao":'s.edicao'},
      s.impedimento,s.pendente,
      CASE ${revenue?`WHEN d.valor=0 THEN CASE WHEN d.receita_recorrente_suprimida THEN 'Cancelada' ELSE 'Sem crédito' END
        WHEN s.situacao='Parcialmente paga' THEN 'Parcialmente recebida'`:''} WHEN s.situacao='Pendente' AND p.vencimento<${dateZone} THEN 'Vencida' ELSE s.situacao END AS situacao,
      (f.estado='Aberta' AND NOT EXISTS (SELECT 1 FROM eventos_fatura e WHERE e.parcela_id=p.id OR
        (e.fatura_id=f.id AND (e.valor<0 OR e.tipo='Reversão de pagamento')) OR
        (e.origem_id=f.id AND e.tipo IN ('Reclassificação','Principal refinanciado')))) AS fatura_disponivel
      FROM lancamentos_financeiros d JOIN parcelas p ON p.documento_id=d.id
      JOIN lancamentos_rateios r ON r.documento_id=d.id JOIN documentos_posicao s ON s.id=d.id
      LEFT JOIN faturas_cartao f ON f.id=p.fatura_id
      ${revenue?`JOIN contas_financeiras a ON a.id=d.conta_id
      LEFT JOIN LATERAL (SELECT max(l.data) AS data,sum(l.valor) AS valor,string_agg(DISTINCT a.nome,', ' ORDER BY a.nome) AS contas
        FROM liquidacoes l JOIN contas_financeiras a ON a.id=l.conta_id WHERE l.parcela_id=p.id AND l.estorno_id IS NULL) l ON true`:''}
      WHERE d.grupo_id=$1 AND d.${link}_id=$2 ORDER BY d.${link}_competencia`,[ctx.group,series.id]);
  }
  
  function restorable(row){
    return row.suprimida&&(!row.fatura_id||row.fatura_disponivel);
  }
  
  function writeRule(ctx,id,rule){
    const bind=[ctx.group,id,civil(rule.vigencia),civil(rule.ancora),...fields.map(key=>rule[key])];
    return ctx.q(`INSERT INTO ${table}_vigencias(grupo_id,recorrencia_id,vigencia,ancora,${fields.join(',')})
      VALUES(${bind.map((_,i)=>'$'+(i+1))}) ON CONFLICT(recorrencia_id,vigencia) DO UPDATE
      SET ${['ancora',...fields].map(key=>key+'=excluded.'+key)} RETURNING vigencia`,bind);
  }
  
  function calculate(plan,rows,intent){
    const affected=new Set([...plan.editar,...plan.cancelar].map(entry=>entry.id));
    const prior=rows.filter(r=>r.situacao!=='Cancelada');
    const before=total(prior);
    const after=total(prior.filter(row=>!affected.has(row.id)))+total(plan.editar)+total(plan.incluir);
    const due=plan.incluir.map(p=>p.parte.vencimento).sort();
    return {alterados:affected.size,incluidos:plan.incluir.length,cancelados:plan.cancelar.length,
      preservados:rows.length-affected.size,excecoes:plan.excecoes,
      total_anterior:decimal(before),total_novo:decimal(after),diferenca:decimal(after-before),
      primeiro_vencimento:due[0]??null,ultimo_vencimento:due.at(-1)??null,
      assinatura:digest(JSON.stringify([intent,plan,rows.map(row=>[row.id,row.versao,row.situacao,row.pendente,row.fatura_disponivel])]))};
  }

  async function validate(ctx,b,previous={}){
    const find=(table,value,key)=>reference(ctx,table,value,String(value)!==previous[key]);
    const category=await find('categorias',b.categoria_id,'categoria_id');
    if(category.natureza!==(revenue?'Receita':'Despesa')) reject(400,revenue?'Selecione uma categoria de receita.':'Selecione uma categoria de despesa.');
    const party=b.contraparte_id?await find('contrapartes',b.contraparte_id,'contraparte_id'):null;
    const value=centavos(b.valor),cadence=b.periodicidade??1;
    if(value<=0n) reject(400,'O valor deve ser positivo.');
    if(![1,2,3,6,12].includes(cadence)) reject(400,'Periodicidade inválida.');
    const observations=b.observacoes;
    if(b.liquidar_automaticamente!==undefined&&typeof b.liquidar_automaticamente!=='boolean') reject(400,'Configuração de liquidação automática inválida.');
    const common={descricao:clean(b.descricao,200),observacoes:observations==null||(typeof observations==='string'&&!observations.trim())?null:clean(observations,1000),
      liquidar_automaticamente:b.liquidar_automaticamente??previous.liquidar_automaticamente??false,
      contraparte_id:party?.id??null,categoria_id:category.id,valor:decimal(value),periodicidade:cadence};
    if(revenue) return {...common,...await validarReceita(ctx,b,find)};
    const payment=await find('tipos_pagamento',b.pagamento_id,'pagamento_id');
    const card=payment.exige_cartao?await cartao(ctx.q,ctx.group,b.cartao_id):null;
    if(card&&common.liquidar_automaticamente) reject(400,'Compras recorrentes no cartão são liquidadas pela fatura.');
    if(card&&!card.ativo&&card.id!==previous.cartao_id) reject(400,'Selecione um cartão ativo.');
    const account=card?null:await find('contas_financeiras',b.conta_id,'conta_id');
    const day=b.dia_vencimento;
    if(!Number.isInteger(day)||day<1||day>31) reject(400,'Informe um dia de 1 a 31.');
    return {...common,conta_id:account?.id??null,pagamento_id:payment.id,cartao_id:card?.id??null,dia_vencimento:day};
  }

  function occurrencePlanner(ctx){
    if(revenue) return planejadorReceita(ctx,configOf);
    const cards=new Map();
    return async (rule,slot,row={})=>{
      const date=dataDoMes(slot,rule.dia_vencimento);
      let part={numero:1,valor:rule.valor,vencimento:date};
      if(rule.cartao_id){
        if(!cards.has(rule.cartao_id)){
          const card=await cartao(ctx.q,ctx.group,rule.cartao_id);
          cards.set(card.id,{card,cal:await calendario(ctx.q,ctx.group,card)});
        }
        const {card,cal}=cards.get(rule.cartao_id);
        if(row.cartao_id===rule.cartao_id&&row.ocorrencia===date){
          return {...configOf(rule),competencia:slot,ocorrencia:date,parte:{...part,vencimento:row.vencimento},manter_fatura:true};
        }
        if(!card.ativo) reject(409,'Selecione um cartão ativo para gerar a cobrança.');
        const cycle=cal.ciclo(cal.competencia(date));
        if(cycle.estado!=='Aberta') reject(409,'A fatura do ciclo '+cycle.competencia.slice(0,7)+' está encerrada.');
        part={...part,...cycle};
      }
      return {...configOf(rule),competencia:slot,ocorrencia:date,parte:part};
    };
  }

  async function planChanges(ctx,series,rows,{current,update,remove,allowExceptions=false,cancel=false,restore,refreshCalendar=false}){
    const plan={editar:[],incluir:[],cancelar:[],excecoes:0};
    const byMonth=new Map(rows.map(row=>[monthOf(row.competencia),row]));
    const make=occurrencePlanner(ctx);
    for(const [slot,rule] of schedule(series,current)){
      const row=byMonth.get(slot);
      if(!row) plan.incluir.push(await make(rule,slot));
      else if((update?.(slot)&&row.edicao==='integral')||(restore?.(slot)&&restorable(row))){
        if(row.excecao&&update?.(slot)){
          plan.excecoes++;
          if(!allowExceptions) continue;
        }
        const preserveException=row.excecao&&!update?.(slot);
        const restoredRule=preserveException?{...rule,...occurrenceConfig(row),periodicidade:rule.periodicidade}:rule;
        const next=await make({...restoredRule,recalcular:refreshCalendar},slot,row);
        if(row.suprimida||row.excecao||row.vencimento!==next.parte.vencimento||row.ocorrencia!==next.ocorrencia||
          (revenue?!isDeepStrictEqual(next.memoria,row.memoria)||fields.some(key=>next.regra[key]!==row.regra[key]):
          fields.some(key=>key!=='periodicidade'&&next[key]!==row[key]))){
          plan.editar.push({...next,id:row.id,parcela_id:row.parcela_id,excecao:preserveException});
        }
      }
    }
    for(const row of rows){
      const slot=monthOf(row.competencia);
      if(!remove?.(slot)||eligible(series,slot)||row.edicao!=='integral') continue;
      if(row.excecao) plan.excecoes++;
      if(cancel&&(!row.excecao||allowExceptions)) plan.cancelar.push({id:row.id,parcela_id:row.parcela_id});
    }
    return plan;
  }

  async function apply(ctx,series,plan){
    for(const item of plan.cancelar){
      await ctx.q('UPDATE parcelas SET cancelado=valor WHERE id=$1 RETURNING id',[item.parcela_id]);
      await ctx.q(`UPDATE lancamentos_financeiros SET ${link}_suprimida=true WHERE id=$1 RETURNING id`,[item.id]);
      await audit(ctx.q,ctx.user,'cancelar_por_recorrencia',item.id,{serie:series.id});
    }
    for(const item of [...plan.editar,...plan.incluir]){
      await saveOccurrence(ctx,series.id,item);
      if(item.id) await audit(ctx.q,ctx.user,'alterar_por_recorrencia',item.id,{serie:series.id,novo:item.valor,vencimento:item.parte.vencimento});
    }
  }

  async function create(ctx,b,preview){
    const rule=await validate(ctx,b);
    const start=mes(b.inicio),end=b.sem_termino===true?null:mes(b.fim);
    period(start,end);
    if(!end&&index(clock())-index(start)>=600) reject(400,'A competência inicial deve estar dentro dos últimos 600 meses.');
    const initial={...rule,vigencia:start,ancora:start};
    const series={inicio:start,fim:end,interrupcao:null,suspensoes:[],vigencias:[initial]};
    const plan=await planChanges(ctx,series,[],{current:clock()});
    const [labels]=await ctx.q(`SELECT t.nome AS pagamento,a.nome AS conta,c.nome AS cartao,p.nome AS contraparte
      FROM tipos_pagamento t LEFT JOIN cartoes_credito c ON c.id=$3
      LEFT JOIN contas_financeiras a ON a.id=coalesce($2::bigint,c.conta_id)
      LEFT JOIN contrapartes p ON p.id=$4 WHERE t.id=$1`,
    [rule.pagamento_id,rule.conta_id,rule.cartao_id??null,rule.contraparte_id]);
    const summary={...calculate(plan,[],[initial,end]),valor:rule.valor,sem_termino:!end,
      conta:labels.conta,pagamento:[labels.pagamento,labels.cartao].filter(Boolean).join(' · '),
      custo_mensal:decimal((centavos(rule.valor)+BigInt(Math.floor(rule.periodicidade/2)))/BigInt(rule.periodicidade)),
      projecao_anual:decimal(centavos(rule.valor)*BigInt(12/rule.periodicidade)),
      ...(revenue?{descricao:rule.descricao,contraparte:labels.contraparte,tipo_calculo:rule.tipo_calculo,
        ...(preview?{ocorrencias:plan.incluir.map(item=>({competencia:item.competencia,vencimento:item.parte.vencimento,valor:item.valor,memoria:item.memoria})),
          ...(!end?{janela:windowSize(),total_janela:decimal(total(plan.incluir.filter(item=>item.competencia>=max(start,clock()))))}:{})}:{})}:{})};
    if(preview) return summary;
    checkPreview(b,summary);
    const [created]=await ctx.q(`INSERT INTO ${table}(grupo_id,criado_por,inicio,fim) VALUES($1,$2,$3,$4) RETURNING id`,
      [ctx.group,ctx.user.id,civil(start),civil(end)]);
    await writeRule(ctx,created.id,initial);
    await apply(ctx,created,plan);
    return {...summary,id:created.id,vigencia:start,depois:{...initial,fim:end}};
  }

  function checkPreview(b,summary){
    if(summary.assinatura!==b.assinatura) reject(409,'As condições mudaram. Confira a prévia novamente.');
  }

  async function edit(ctx,b,preview){
    const series=await getSeries(ctx,b.id);
    const rows=await occurrences(ctx,series);
    const current=clock();
    const scope=b.alcance??'serie';
    if(!['serie','individual','a_partir','proximos'].includes(scope)) reject(400,'Escolha o alcance da alteração.');
    const selected=scope==='serie'?null:rows.find(row=>row.id===String(b.documento_id));
    if(scope!=='serie'&&(!selected||selected.versao!==b.versao_documento||selected.edicao!=='integral')) reject(409,'Lançamento indisponível para alteração.');
    const origin=selected?monthOf(selected.competencia):mes(b.vigencia);
    if(origin<series.inicio||(series.interrupcao&&origin>=series.interrupcao)||(series.fim&&origin>series.fim)){
      if(scope!=='individual') reject(400,'Informe uma competência dentro da vigência.');
    }
    const rule=ruleAt(series.vigencias,origin);
    const effective=scope==='proximos'?nextApplicable(series,origin,current):origin;
    const effectiveRule=ruleAt(series.vigencias,effective);
    const previous=selected?{...occurrenceConfig(selected),periodicidade:rule.periodicidade}:rule;
    let input=selected?{...b,periodicidade:rule.periodicidade}:b;
    if(revenue&&b.reajuste!=null&&b.reajuste!==''){
      if(scope==='individual') reject(400,'Aplique o reajuste percentual à série.');
      const percent=centavos(b.reajuste,true);
      if(percent<=-10000n) reject(400,'O reajuste deve ser superior a -100%.');
      input={...input,valor:decimal((centavos(effectiveRule.valor)*(10000n+percent)+5000n)/10000n)};
    }
    const config=await validate(ctx,input,previous);
    let plan,next=series,revision=null;
    if(scope==='individual'){
      if(revenue){
        const days=config.tipo_calculo==='Dia útil'?b.dias_manuais??null:null;
        if(days!==null&&(!Number.isInteger(days)||days<0||days>31)) reject(400,'Informe de 0 a 31 dias considerados.');
        config.dias_manuais=days;
        config.recalcular=b.recalcular===true;
      }
      const item=await occurrencePlanner(ctx)(config,origin,selected);
      plan={editar:[{...item,id:selected.id,parcela_id:selected.parcela_id,excecao:true}],incluir:[],cancelar:[],excecoes:0};
    }else{
      const base=effectiveRule;
      const nextVersion=series.vigencias.find(r=>r.vigencia>effective)?.vigencia;
      const patch=Object.fromEntries(fields.filter(key=>config[key]!==previous[key]).map(key=>[key,config[key]]));
      if(!Object.keys(patch).length&&!(revenue&&b.recalcular===true)) reject(400,'Altere pelo menos um campo da recorrência.');
      revision={...base,...patch,vigencia:effective,ancora:patch.periodicidade?effective:base.ancora};
      if(revenue) revision={...revision,...await validate(ctx,revision,base)};
      next={...series,vigencias:[...series.vigencias.filter(r=>r.vigencia!==effective),revision].sort((a,b)=>a.vigencia.localeCompare(b.vigencia))};
      const affected=slot=>slot>=effective&&(!nextVersion||slot<nextVersion);
      plan=await planChanges(ctx,next,rows,{current,update:affected,remove:affected,cancel:true,
        restore:patch.periodicidade?affected:undefined,allowExceptions:b.substituir_excecoes===true,
        refreshCalendar:revenue&&b.recalcular===true});
    }
    const before=revenue&&revision?effectiveRule:previous;
    const after=revision??config;
    const summary={...calculate(plan,rows,[series.versao,scope,after]),valor_anterior:before.valor,valor_novo:revenue?after.valor:config.valor,
      vigencia:revision?.vigencia??origin,
      ...(revenue?{...(preview?{impacto:impactoReceita(plan,rows)}:{}),memoria_nova:scope==='individual'?plan.editar[0].memoria:undefined}:{})};
    if(preview) return summary;
    if(series.versao!==b.versao) reject(409,'Recorrência atualizada. Reabra a consulta.');
    checkPreview(b,summary);
    if(revision) await writeRule(ctx,series.id,revision);
    await apply(ctx,series,plan);
    await touch(ctx,next);
    return {...summary,id:series.id,alcance:scope,documento_id:selected?.id,antes:configOf(before),
      depois:configOf(after),campos:fields.filter(key=>before[key]!==(revenue?after[key]:config[key])),
      ...(revenue?{motivo:b.motivo?clean(b.motivo,300):null,dias_manuais:config.dias_manuais,reajuste:b.reajuste||undefined,
        memoria_anterior:selected?.memoria,memoria_nova:scope==='individual'?plan.editar[0].memoria:undefined}:{})};
  }

  async function lifecycle(ctx,b,preview){
    const series=await getSeries(ctx,b.id);
    const rows=await occurrences(ctx,series),current=clock(),action=b.acao;
    const changesPeriod=revenue&&action==='alterar_periodo';
    if(!changesPeriod&&!actions.includes(action)) reject(400,'Operação inválida.');
    if(series.interrupcao) reject(409,'A recorrência já tem encerramento ou cancelamento registrado.');
    const date=mes(changesPeriod?b.inicio:b.competencia);
    const next={...series,suspensoes:[...series.suspensoes]};
    let remove,restore,pause,initial;
    if(changesPeriod){
      next.inicio=date;
      next.fim=b.sem_termino===true?null:mes(b.fim);
      period(next.inicio,next.fim);
      if(!next.fim&&index(current)-index(next.inicio)>=600) reject(400,'A competência inicial deve estar dentro dos últimos 600 meses.');
      if(next.inicio===series.inicio&&next.fim===series.fim) reject(400,'Altere a competência inicial ou final.');
      const [first]=series.vigencias;
      if(next.inicio<first.vigencia){
        initial={...first,vigencia:next.inicio,ancora:next.inicio};
        next.vigencias=[initial,...series.vigencias];
      }
      remove=slot=>slot<next.inicio||(next.fim!==null&&slot>next.fim);
      restore=()=>true;
    }else if(action==='suspender'){
      const returnAt=b.retomada?mes(b.retomada):null;
      if(date<max(series.inicio,current)||(series.fim&&date>series.fim)||(returnAt&&returnAt<=date)) reject(400,'Período de suspensão inválido.');
      if(series.suspensoes.some(s=>(!s.retomada||s.retomada>date)&&(!returnAt||s.inicio<returnAt))) reject(409,'O período coincide com outra suspensão.');
      pause={inicio:date,retomada:returnAt};
      next.suspensoes.push(pause);
      remove=slot=>slot>=date&&(!returnAt||slot<returnAt);
    }else if(action==='reativar'){
      const from=mes(b.suspensao);
      const old=series.suspensoes.find(s=>s.inicio===from);
      if(!old||date<from||(date<current&&b.gerar_retroativo!==true)||(old.retomada&&date>=old.retomada)||(series.fim&&date>series.fim)){
        reject(400,'Escolha uma competência de retomada dentro da suspensão.');
      }
      pause={...old,retomada:date};
      next.suspensoes=next.suspensoes.map(s=>s===old?pause:s);
      restore=slot=>slot>=date&&slot>=pause.inicio;
    }else if(action==='prorrogar'){
      if(!series.fim||date<=series.fim) reject(400,'A nova competência final deve ser posterior à atual.');
      period(series.inicio,date);
      next.fim=date;
      if(revenue) restore=slot=>slot>series.fim;
    }else{
      if(date<current||(action==='encerrar'&&date<series.inicio)||(series.fim&&date>ahead(series.fim,1))) reject(400,'Competência de interrupção inválida.');
      if(!series.fim&&index(date)-index(current)>=600) reject(400,'Informe uma interrupção dentro dos próximos 600 meses.');
      next.interrupcao=date;
      next.motivo_interrupcao=action==='cancelar'?'Cancelada':'Encerrada';
      remove=slot=>slot>=date;
    }
    const plan=await planChanges(ctx,next,rows,{current,remove,restore,cancel:changesPeriod||b.cancelar_pendentes===true,
      allowExceptions:!changesPeriod||b.substituir_excecoes===true});
    const previousPeriod={inicio:series.inicio,fim:series.fim};
    const nextPeriod={inicio:next.inicio,fim:next.fim};
    const summary={...calculate(plan,rows,[series.versao,action,date,pause,next.fim,b.motivo,b.cancelar_pendentes,b.substituir_excecoes]),vigencia:date,
      ...(changesPeriod?{periodo_anterior:previousPeriod,periodo_novo:nextPeriod}:{}),
      ...(revenue&&preview?{impacto:impactoReceita(plan,rows)}:{})};
    if(preview) return summary;
    if(series.versao!==b.versao) reject(409,'Recorrência atualizada. Reabra a consulta.');
    checkPreview(b,summary);
    if(initial) await writeRule(ctx,series.id,initial);
    if(pause){
      await ctx.q(`INSERT INTO ${table}_suspensoes(grupo_id,recorrencia_id,inicio,retomada)
        VALUES($1,$2,$3,$4) ON CONFLICT(recorrencia_id,inicio) DO UPDATE SET retomada=excluded.retomada RETURNING inicio`,
      [ctx.group,series.id,civil(pause.inicio),civil(pause.retomada)]);
    }
    await apply(ctx,next,plan);
    await touch(ctx,next);
    return {...summary,id:series.id,acao:action,antes:{...previousPeriod,suspensoes:series.suspensoes},
      depois:{...nextPeriod,interrupcao:next.interrupcao,suspensoes:next.suspensoes},motivo:b.motivo?clean(b.motivo,300):null};
  }

  function nextApplicable(series,origin,current){
    if(origin==='9999-12') reject(409,'Não há uma próxima competência na vigência atual.');
    const start=mes(origin,1);
    const last=[start,until(series,current),...series.suspensoes.map(s=>s.retomada).filter(Boolean),...series.vigencias.map(v=>v.vigencia)].reduce(max);
    const bound=series.fim??ahead(last,12);
    for(let slot=start;slot<=bound;slot=mes(slot,1)){
      if(eligible(series,slot)) return slot;
      if(slot===bound) break;
    }
    reject(409,'Não há uma próxima competência na vigência atual.');
  }

  function touch(ctx,series){
    return ctx.q(`UPDATE ${table} SET versao=versao+1,fim=$3,interrupcao=$4,motivo_interrupcao=$5,inicio=$6
      WHERE grupo_id=$1 AND id=$2 RETURNING id`,
    [ctx.group,series.id,civil(series.fim),civil(series.interrupcao),series.motivo_interrupcao,civil(series.inicio)]);
  }

  async function prever(ctx,de,ate){
    const seriesRows=await ctx.q(`SELECT id FROM ${table} WHERE grupo_id=$1 AND inicio<=$3
      AND (fim IS NULL OR fim>=date_trunc('month',$2::date)::date)
      AND (interrupcao IS NULL OR interrupcao>date_trunc('month',$2::date)::date) ORDER BY id`,[ctx.group,de,ate]);
    const make=occurrencePlanner(ctx),result=[];
    for(const {id} of seriesRows){
      const series=await getSeries(ctx,id);
      const existing=new Set((await ctx.q(`SELECT ${link}_competencia::text AS mes FROM lancamentos_financeiros
        WHERE grupo_id=$1 AND ${link}_id=$2`,[ctx.group,id])).map(row=>monthOf(row.mes)));
      for(let slot=monthOf(de);slot<=monthOf(ate);slot=mes(slot,1)){
        if(!existing.has(slot)&&eligible(series,slot)){
          const rule=ruleAt(series.vigencias,slot);
          try {
            const item=await make(rule,slot);
            result.push({...item,serie_id:id,erro_geracao:null});
          } catch(error) {
            if(!error.status) throw error;
            result.push({...rule,serie_id:id,competencia:slot,parte:{vencimento:dataDoMes(slot,rule.dia_vencimento??1)},erro_geracao:error.message});
          }
        }
        if(slot==='9999-12')break;
      }
    }
    return result;
  }

  async function gerarOcorrencia(ctx,b){
    const slot=mes(b.competencia),series=await getSeries(ctx,b.serie_id);
    if(!eligible(series,slot))reject(409,'A série não prevê uma ocorrência nesta competência.');
    if((await ctx.q(`SELECT id FROM lancamentos_financeiros WHERE grupo_id=$1 AND ${link}_id=$2
      AND ${link}_competencia=$3`,[ctx.group,series.id,dia(slot+'-01')])).length){
      reject(409,'Já existe uma ocorrência para esta competência.');
    }
    const item=await occurrencePlanner(ctx)(ruleAt(series.vigencias,slot),slot);
    if(dia(b.vencimento)!==item.parte.vencimento||centavos(b.valor)!==centavos(item.valor)){
      reject(409,'A previsão foi atualizada. Revise a ocorrência antes de gerar.');
    }
    const result=await saveOccurrence(ctx,series.id,item);
    await touch(ctx,series);
    return {...result,id:series.id,competencia:slot,vencimento:item.parte.vencimento,valor:item.valor};
  }

  const handlers={[`${prefix}_incluir`]:create,[`${prefix}_alterar`]:edit,[`${prefix}_situacao`]:lifecycle};
  function routes(api,handle){
    const context=(q,user)=>({q,user,group:user.grupo_id});
    function read(fn){
      return handle(async ({q,user,req})=>{
        await exigirPermissao(q,user,'consultar');
        await bloquearManutencao(q,user.grupo_id,{leitura:true});
        return fn(context(q,user),req);
      });
    }
    api.get(root,read(ctx=>ctx.q(selectSeries+' ORDER BY v.descricao,r.id',[ctx.group])));
    api.get(root+'/indicadores',read(readIndicators));
    api.post(root+'/previa',handle(async ({q,user,req})=>{
      await exigirPermissao(q,user,'movimentar');
      await bloquearManutencao(q,user.grupo_id,{leitura:true});
      const {tipo,...body}=req.body??{};
      if(!Object.hasOwn(handlers,tipo)) reject(400,'Operação inválida.');
      return handlers[tipo](context(q,user),body,true);
    }));
    api.get(root+'/:id',read((ctx,req)=>getSeries(ctx,req.params.id)));
    api.get(root+'/:id/lancamentos',read(async (ctx,req)=>occurrences(ctx,await getSeries(ctx,req.params.id))));
    api.get(root+'/:id/historico',read(async (ctx,req)=>{
      const {id}=await getSeries(ctx,req.params.id);
      return ctx.q(`SELECT a.id,u.nome AS usuario,a.instante,a.operacao,a.detalhes FROM auditoria a JOIN usuarios u ON u.id=a.usuario_id
        WHERE a.grupo_id=$1 AND a.alvo=$2 AND left(a.operacao,$3)=$4 ORDER BY a.id DESC`,[ctx.group,id,prefix.length+1,prefix+'_']);
    }));
    api.delete(root+'/:id',handle(async ({q,user,req})=>{
      await bloquearManutencao(q,user.grupo_id);
      const ctx=context(q,user),series=await getSeries(ctx,req.params.id);
      if(series.versao!==req.body?.versao||!series.pode_excluir) reject(409,'Recorrência atualizada ou com lançamentos protegidos pelo histórico financeiro.');
      const rows=await occurrences(ctx,series);
      try{
        for(const row of rows) await deleteOccurrence(ctx,row.id);
      }catch(error){
        if(error.original?.code==='23503') reject(409,'Existem registros financeiros vinculados à recorrência.');
        throw error;
      }
      await q(`DELETE FROM ${table} WHERE grupo_id=$1 AND id=$2 RETURNING id`,[ctx.group,series.id]);
      await audit(q,user,prefix+'_excluir',series.id,{...series,lancamentos:rows.map(row=>row.id)});
    },{exclusao:true}));
  }

  async function run(db,current=clock(),report=console.error){
    mes(current);
    const list=await repository(db)(`SELECT id,grupo_id,criado_por,versao FROM ${table} WHERE fim IS NULL AND interrupcao IS NULL ORDER BY grupo_id,id`);
    for(const row of list){
      const actor={id:row.criado_por,grupo_id:row.grupo_id};
      let attemptedVersion=row.versao;
      try{
        await db.transaction(async tx=>{
          const q=repository(db,tx),ctx={q,user:actor,group:row.grupo_id};
          // A autorização HTTP também bloqueia o usuário antes de bloquear a família.
          await q('SELECT id FROM usuarios WHERE id=$1 FOR KEY SHARE',[actor.id]);
          await bloquearManutencao(q,ctx.group);
          const [exists]=await q(`SELECT id FROM ${table} WHERE grupo_id=$1 AND id=$2`,[ctx.group,row.id]);
          if(!exists) return;
          const series=await getSeries(ctx,row.id);
          if(series.fim||series.interrupcao) return;
          attemptedVersion=series.versao;
          const plan=await planChanges(ctx,series,await occurrences(ctx,series),{current,restore:revenue?()=>true:undefined});
          await apply(ctx,series,plan);
          if(plan.incluir.length||plan.editar.length){
            await touch(ctx,series);
            await audit(q,actor,prefix+'_gerar',series.id,{incluidos:plan.incluir.length,alterados:plan.editar.length,vigencia:current});
          }
          if(series.erro_geracao) await q(`UPDATE ${table} SET erro_geracao=NULL WHERE id=$1 RETURNING id`,[series.id]);
        });
      }catch(error){
        const reason=error.status?error.message:'Falha ao gerar lançamentos recorrentes.';
        await db.transaction(async tx=>{
          const q=repository(db,tx);
          await q('SELECT id FROM usuarios WHERE id=$1 FOR KEY SHARE',[actor.id]);
          await bloquearManutencao(q,row.grupo_id);
          const changed=await q(`UPDATE ${table} SET erro_geracao=$3 WHERE grupo_id=$1 AND id=$2
            AND fim IS NULL AND interrupcao IS NULL AND versao=$4 AND erro_geracao IS DISTINCT FROM $3 RETURNING id`,
          [row.grupo_id,row.id,reason,attemptedVersion]);
          if(changed.length){
            await audit(q,actor,prefix+'_falha_geracao',row.id,{motivo:reason,vigencia:current});
            report('Falha na geração da recorrência '+row.id,error);
          }
        });
      }
    }
  }

  return {commands:handlers,routes,run,prever,gerarOcorrencia};
}
async function indicators(ctx){
  const [summary]=await ctx.q(`WITH calendar AS (
    SELECT date_trunc('month',${dateZone})::date AS inicio
  ), recurring AS (
    SELECT d.recorrencia_competencia AS mes,r.categoria_id,d.valor,s.cancelado,s.baixado,s.pendente
    FROM lancamentos_financeiros d JOIN documentos_posicao s ON s.id=d.id
    JOIN lancamentos_rateios r ON r.documento_id=d.id
    LEFT JOIN contas_financeiras a ON a.id=d.conta_id LEFT JOIN tipos_conta t ON t.id=a.tipo_id
    WHERE d.grupo_id=$1 AND d.recorrencia_id IS NOT NULL AND NOT coalesce(t.beneficio,false)
  ), current_totals AS (
    SELECT coalesce(sum(valor-cancelado),0) AS total,coalesce(sum(baixado),0) AS pago,
      coalesce(sum(pendente),0) AS pendente FROM recurring,calendar WHERE mes=inicio
  ), revenue AS (
    SELECT coalesce(sum(d.valor-s.cancelado),0) AS valor FROM lancamentos_financeiros d
    JOIN documentos_posicao s ON s.id=d.id CROSS JOIN calendar
    JOIN contas_financeiras a ON a.id=d.conta_id JOIN tipos_conta t ON t.id=a.tipo_id
    WHERE d.grupo_id=$1 AND d.natureza='Receita' AND NOT t.beneficio AND d.competencia>=inicio AND d.competencia<inicio+interval '1 month'
  ), cash AS (
    SELECT vencimento,valor FROM (${fluxoPrevistoSql}) f WHERE NOT beneficio
  )
  SELECT to_char(cal.inicio,'YYYY-MM') AS competencia, total,pago,pendente,
    CASE WHEN revenue.valor>0 THEN round(total*100/revenue.valor,1) END AS comprometimento,
    (SELECT count(*)::int FROM despesas_recorrentes r WHERE r.grupo_id=$1 AND r.inicio<=cal.inicio
      AND (r.fim IS NULL OR r.fim>=cal.inicio) AND (r.interrupcao IS NULL OR r.interrupcao>cal.inicio)
      AND NOT EXISTS(SELECT 1 FROM despesas_recorrentes_suspensoes p WHERE p.recorrencia_id=r.id
        AND p.inicio<=cal.inicio AND (p.retomada IS NULL OR p.retomada>cal.inicio))) AS ativas,
    (SELECT count(*)::int FROM despesas_recorrentes r WHERE r.grupo_id=$1 AND r.erro_geracao IS NOT NULL) AS falhas,
    (SELECT count(*)::int FROM despesas_recorrentes r WHERE r.grupo_id=$1
      AND coalesce(r.interrupcao,r.fim)>=cal.inicio AND coalesce(r.interrupcao,r.fim)<cal.inicio+interval '3 months') AS encerramentos,
    (SELECT coalesce(sum(valor-cancelado),0) FROM recurring WHERE mes>=cal.inicio AND mes<cal.inicio+interval '12 months') AS projecao_recorrente,
    (SELECT coalesce(sum(valor),0) FROM cash WHERE vencimento<cal.inicio+interval '12 months') AS fluxo_liquido,
    coalesce((SELECT jsonb_agg(jsonb_build_object('mes',to_char(m,'YYYY-MM'),'recorrentes',r.valor::text,'fluxo',f.valor::text) ORDER BY m)
      FROM generate_series(cal.inicio,cal.inicio+interval '11 months',interval '1 month') m
      CROSS JOIN LATERAL (SELECT coalesce(sum(valor-cancelado),0) valor FROM recurring WHERE mes=m) r
      CROSS JOIN LATERAL (SELECT coalesce(sum(valor),0) valor FROM cash WHERE vencimento<m+interval '1 month'
        AND (m=cal.inicio OR vencimento>=m)) f),'[]'::jsonb) AS meses,
    coalesce((SELECT jsonb_agg(jsonb_build_object('nome',cat.nome,'valor',r.valor::text) ORDER BY r.valor DESC,cat.nome)
      FROM (SELECT categoria_id,sum(valor-cancelado) valor FROM recurring WHERE mes=cal.inicio
        GROUP BY categoria_id HAVING sum(valor-cancelado)>0) r JOIN categorias cat ON cat.id=r.categoria_id),'[]'::jsonb) AS categorias
  FROM calendar cal CROSS JOIN current_totals CROSS JOIN revenue`,[ctx.group]);
  return summary;
}
