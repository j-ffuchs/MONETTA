import {useFinancialQuery} from './useFinancialQuery.js';
import {useMonettaActionState} from './ui/useMonettaActionState.js';
import React,{useEffect,useState} from 'react';
import {Box,Button,Chip,Paper,Stack,TextField,Typography} from '@mui/material';
import {useNavigate,useSearchParams} from 'react-router-dom';
import {centsMoney,decimalMoney,DocumentDetails,Entry,lookups,totalOf} from './Financeiro.jsx';
import {dataMais,dateBR,money,Select,today} from './CamposFinanceiros.jsx';
import {MonettaGrid,useMonettaGridChange,useMonettaGridCheckRefresh} from './shared/components/3TonDataGrid/MonettaGrid.jsx';
import {applyCheckboxSelection} from './shared/components/3TonDataGrid/utils/checkboxSelection';
import {DeleteDialog,Feedback,FormRow,Page,RecordDialog} from './ui/Page.jsx';
import {monthSelection,periodParams} from './competencia.js';
import {MonettaButton} from './ui/MonettaButton.jsx';
import {CompetenciaSavedNotice,MonettaCompetenciaFilter,useCompetencia} from './ui/MonettaCompetenciaFilter.jsx';
import {FilterDialog,useFilters} from './ui/FilterDialog.jsx';
import {MonettaLookup} from './ui/MonettaLookup.jsx';
import {Status} from './ui/Status.jsx';

const origens=['Avulso','Parcelamento','Recorrência','Compra à vista','Fatura','Empréstimo ou financiamento'];
const naturezaPath={Despesa:'contas-a-pagar',Receita:'contas-a-receber'};
const emAberto=row=>Number(row.saldo)>0&&!row.cancelado;
const elegivelParaLote=row=>emAberto(row)&&(!row.fatura_id||row.baixa_direta);
const temRecorrencia=row=>row.recorrencia_id||row.receita_recorrente_id;
const labelStatus=(row,income)=>({
  Parcial:income?'Parcialmente recebido':'Parcialmente pago',Liquidado:income?'Recebido':'Pago',
})[row.situacao]??row.situacao;
const currency=(key,label)=>({key,label,valueType:'currency',align:'right',width:135,render:row=>money(row[key])});
const dateColumn=(key,label)=>({key,label,valueType:'date',width:128,render:row=>dateBR(row[key])||'—'});

function Campo({name,label,type='text',value,required=true,onChange}){
  return <TextField name={name} label={label} type={type} defaultValue={value} required={required} onChange={onChange}
    slotProps={{inputLabel:{shrink:true}}}/>;
}

function FiltrosTitulos({onApply,filters,refs,income,loading,dueRange,onRestore}){
  const options=(key)=>refs?.[key]??[];
  const statuses=[['Pendente','Pendentes'],['Vencido','Vencidos'],['Vence hoje','Vencem hoje'],
    ...[7,15,30].map(day=>['proximos'+day,'Próximos '+day+' dias']),
    ['Parcial','Parcialmente liquidados'],['Liquidado','Liquidados'],['Cancelado','Cancelados']];
  return <FilterDialog values={{...filters,...dueRange}} defaults={dueRange} onApply={onApply} onRestore={onRestore} validate={validateTitleFilters}>
    {(draft,change)=>{
      const field=key=>({value:draft[key]??'',onChange:event=>change(key,event.target.value)});
      const lookup=key=>({value:draft[key]??'',onChange:value=>change(key,value),loading});
      return <>
        <Select label="Filtro rápido" emptyLabel="Todos" {...field('status')}
          options={statuses.map(([id,nome])=>({id,nome}))}/>
        <FormRow>
          <TextField label="Vencimento de" type="date" slotProps={{inputLabel:{shrink:true}}} {...field('vencimentoDe')}/>
          <TextField label="Vencimento até" type="date" slotProps={{inputLabel:{shrink:true}}} {...field('vencimentoAte')}/>
          <TextField label="Competência de" type="date" slotProps={{inputLabel:{shrink:true}}} {...field('competenciaDe')}/>
          <TextField label="Competência até" type="date" slotProps={{inputLabel:{shrink:true}}} {...field('competenciaAte')}/>
          <MonettaLookup label={income?'Fonte pagadora':'Credor'} options={options('contrapartes')} {...lookup('contraparte')}/>
          <MonettaLookup label="Categoria" options={options('categorias').filter(item=>item.natureza===(income?'Receita':'Despesa'))} {...lookup('categoria')}/>
          <MonettaLookup label="Conta financeira" options={options('contas_financeiras')} {...lookup('conta')}/>
          <MonettaLookup label={income?'Meio de recebimento':'Meio de pagamento'} options={options('tipos_pagamento')} {...lookup('pagamento')}/>
        </FormRow>
        <Select label="Origem" options={origens.map(nome=>({id:nome,nome}))} {...field('origem')}/>
        <FormRow>
          <TextField label="Valor original mínimo (R$)" {...field('min')}/>
          <TextField label="Valor original máximo (R$)" {...field('max')}/>
          <TextField label={(income?'Recebimento':'Pagamento')+' de'} type="date" slotProps={{inputLabel:{shrink:true}}} {...field('realizacaoDe')}/>
          <TextField label={(income?'Recebimento':'Pagamento')+' até'} type="date" slotProps={{inputLabel:{shrink:true}}} {...field('realizacaoAte')}/>
        </FormRow>
      </>;
    }}
  </FilterDialog>;
}

function validateTitleFilters(next){
  const invalidRange=[['vencimentoDe','vencimentoAte'],['competenciaDe','competenciaAte'],['realizacaoDe','realizacaoAte']]
    .some(([from,until])=>next[from]&&next[until]&&next[from]>next[until]);
  const limits=[next.min,next.max].filter(Boolean).map(centsMoney);
  if(invalidRange||limits.some(value=>value===null||value<0n)||(limits.length===2&&limits[0]>limits[1])){
    return 'Confira as datas e a faixa de valores dos filtros.';
  }
}

export function OperacaoTitulo({api,action,refs,income,onClose,onDone,central=false,suggestions}){
  const {busy,begin,end}=useMonettaActionState();
  const {row,type,title,event}=action;
  const [items,setItems]=useState(action.items),[batchAmounts,setBatchAmounts]=useState({});
  const settle=type==='liquidar'||type==='liquidar_fatura',batch=type==='liquidar_lote';
  const receipt=settle&&income;
  const reverse=type==='estornar'||type==='reverter_pagamento';
  const [chave]=useState(()=>crypto.randomUUID()),[dirty,setDirty]=useState(false),[error,setError]=useState('');
  const [amounts,setAmounts]=useState({principal:row?.saldo??'0',juros:'0',multa:'0',desconto:'0'});
  const parsed=Object.values(amounts).map(centsMoney);
  const effective=parsed.every(value=>value!==null&&value>=0n)?parsed[0]+parsed[1]+parsed[2]-parsed[3]:null;
  const getBatchValue=(item,key)=>batchAmounts[item.id]?.[key]??(key==='principal'?item.saldo:'0');
  const batchDetails=batch?items.map(item=>{
    const keys=['principal','juros','multa','desconto'];
    const [principal,juros,multa,desconto]=keys.map(key=>centsMoney(getBatchValue(item,key)));
    const values=[principal,juros,multa,desconto];
    if(values.some(value=>value===null||value<0n)||principal<=0n||principal>centsMoney(item.saldo))return null;
    const effective=principal+juros+multa-desconto;
    if(effective<0n)return null;
    return {effective,entry:{id:item.id,saldo:item.saldo,...(central&&Object.fromEntries(keys.flatMap((key,index)=>
      index===0||values[index]>0n?[[key,decimalMoney(values[index])]]:[])))}};
  }):[];
  const total=batchDetails.reduce((sum,item)=>sum+(item?.effective??0n),0n);
  const requiredBenefit=new Set((batch?items:[row]).filter(item=>item?.receita_recorrente_id).map(item=>Boolean(item.beneficio)));
  const eligibleAccounts=refs.contas_financeiras.filter(account=>account.ativo&&
    (!(row?.fatura_id||items?.some(item=>item.fatura_id))||!account.beneficio)&&
    (!requiredBenefit.size||requiredBenefit.size===1&&requiredBenefit.has(Boolean(account.beneficio))));
  const methods=refs.tipos_pagamento.filter(method=>method.ativo&&!method.exige_cartao);
  async function submit(evento){
    evento.preventDefault();
    const b={...Object.fromEntries(new FormData(evento.currentTarget)),chave,...(central&&{origem:'Central Financeira'})};
    if(settle){
      if(effective===null||effective<0n||parsed[0]<=0n){setError('Informe valores válidos para a liquidação.');return;}
      if(action.partial&&parsed[0]>=centsMoney(row.saldo)){setError('Informe um principal menor que o saldo em aberto.');return;}
      const values=Object.fromEntries(Object.keys(amounts).map((key,index)=>[key,decimalMoney(parsed[index])]));
      if(type==='liquidar_fatura')Object.assign(b,{fatura_id:row.fatura_id,valor:values.principal});
      else Object.assign(b,values,{parcela_id:row.parcela_id});
      if(central)b.saldo_esperado=row.saldo;
    }else if(batch){
      if(!items.length||batchDetails.some(item=>!item)){
        setError('Confira os valores individuais e mantenha pelo menos um título no lote.');return;
      }
      if(!eligibleAccounts.some(account=>account.id===b.conta_id)){
        setError('Selecione uma conta compatível com todos os títulos revisados.');return;
      }
      Object.assign(b,{natureza:items[0].natureza,total:decimalMoney(total),
        titulos:batchDetails.map(item=>item.entry)});
    }else if(reverse){
      if(type==='reverter_pagamento')Object.assign(b,{evento_id:event.id,descricao:b.justificativa});
      else b.liquidacao_id=event.id;
    }else b.parcela_id=row.parcela_id;
    if(!begin())return;setError('');
    try{await api('financeiro/'+type,'POST',b);onDone('Operação registrada.',{conta_id:b.conta_id,pagamento_id:b.pagamento_id});}
    catch(error){setError(error.message);}
    finally{end();}
  }
  function moneyField(key,label){
    return <Campo name={key} label={label} value={amounts[key]} onChange={event=>setAmounts({...amounts,[key]:event.target.value})}/>;
  }
  const batchColumn=(key,label,visible=true)=>({key,label,width:155,visible,searchable:false,groupable:false,sortable:false,exportable:false,
    render:item=>key==='principal'||!item.fatura_id?<TextField size="small" value={getBatchValue(item,key)}
      slotProps={{htmlInput:{'aria-label':label+' · '+item.descricao,inputMode:'decimal'}}}
      onChange={e=>setBatchAmounts(values=>({...values,[item.id]:{...values[item.id],[key]:e.target.value}}))}/>:null});
  const totalInfo=batch?<Typography fontWeight={800}>{items.length} título(s) · Total {money(decimalMoney(total))}</Typography>:
    settle?<Typography fontWeight={800} aria-live="polite">Valor efetivo {effective===null?'—':money(decimalMoney(effective))}</Typography>:null;
  return <RecordDialog title={title} onClose={onClose} busy={busy} dirty={dirty} maxWidth={batch||receipt?'md':'sm'} info={totalInfo} actions={(form,close)=>[
    {action:reverse?'reverse':settle||batch?(income?'receive':'pay'):type==='cancelar'?'cancelOperation':'confirm',label:batch?'Confirmar lote':reverse?'Confirmar estorno':undefined,type:'submit',form,loading:busy},
    {action:'cancel',onClick:close},
  ]}>{(_,formId)=>
    <Stack component="form" id={formId} spacing={3} onChange={()=>setDirty(true)} onSubmit={submit}>
      {row&&<Paper variant="outlined" sx={{p:3}}>
        <Typography fontWeight={800}>{row.descricao}</Typography>
        <Typography variant="body2">{[row.contraparte,'Vencimento '+dateBR(row.vencimento)].filter(Boolean).join(' · ')}</Typography>
        <Typography variant="body2">Original {money(row.valor)} · Liquidado {money(row.baixado)} · Em aberto {money(row.saldo)}</Typography>
      </Paper>}
      {batch&&<>
        {requiredBenefit.size>1&&<Typography color="warning.main">As receitas selecionadas exigem tipos diferentes de conta. Remova os títulos incompatíveis da revisão.</Typography>}
        <MonettaGrid gridId={central?'central-previa-lote':'titulos-previa-lote'} label="Títulos selecionados" fillHeight={false} rows={items}
          actions={central?item=>[{id:'remove',label:'Remover da revisão',run:()=>{setItems(old=>old.filter(row=>row.id!==item.id));setDirty(true);}}]:undefined}
          columns={[{key:'descricao',label:'Descrição',compact:true},dateColumn('vencimento','Vencimento'),currency('saldo','Saldo a liquidar'),
            ...(central?[batchColumn('principal','Principal a liquidar'),batchColumn('juros','Juros',false),
              batchColumn('multa','Multa',false),batchColumn('desconto','Desconto',false)]:[])]}/>
      </>}
      {(settle||batch)&&<>
        <FormRow columns={receipt?2:3}>
          <Campo name="data" label="Data da liquidação" type="date" value={today()}/>
          <MonettaLookup name="conta_id" label="Conta financeira" options={eligibleAccounts} wrapOptions={receipt} required onChange={()=>setDirty(true)}
            defaultValue={[suggestions?.conta_id,row?.conta_id].find(id=>eligibleAccounts.some(account=>account.id===id))??''}/>
          <Box sx={receipt?{gridColumn:'1 / -1'}:undefined}>
            <MonettaLookup name="pagamento_id" label={income?'Meio de recebimento':'Meio de pagamento'} options={methods} wrapOptions={receipt}
              required onChange={()=>setDirty(true)}
              defaultValue={[suggestions?.pagamento_id,row?.pagamento_id].find(id=>methods.some(method=>method.id===id))??''}/>
          </Box>
        </FormRow>
        {settle&&<>
          {moneyField('principal','Valor principal a liquidar (R$)')}
          {!row.fatura_id&&<FormRow columns={3}>{moneyField('juros','Juros (R$)')}{moneyField('multa','Multa (R$)')}{moneyField('desconto','Desconto (R$)')}</FormRow>}
          <FormRow><Campo name="observacoes" label="Observações" required={false}/>
            <Campo name="comprovante" label="Referência do comprovante" required={false}/></FormRow>
        </>}
      </>}
      {(reverse||type==='reprogramar')&&<Campo name="data" label={reverse?'Data do estorno':'Novo vencimento'} type="date" value={reverse?today():row.vencimento}/>}
      {reverse&&<Typography>Liquidação de {dateBR(event.data)} · {money(event.efetivo)}</Typography>}
      {!(settle||batch)&&<Campo name="justificativa" label="Motivo"/>}
      <Feedback error={error}/>
    </Stack>}</RecordDialog>;
}

const eventLabels={lancar:'Inclusão',gerar_parcelas:'Geração de parcelas',gerar_titulo_recorrente:'Geração por recorrência',
  alterar_por_recorrencia:'Alteração pela recorrência',cancelar_por_recorrencia:'Cancelamento pela recorrência',
  alterar_documento:'Alteração',alterar_compra:'Alteração da compra',cancelar_compra:'Cancelamento da compra',estornar:'Estorno',
  cancelar:'Cancelamento',reprogramar:'Alteração de vencimento'};
const eventLabel=(row,income)=>row.evento==='liquidar'?
  ((Number(row.detalhes?.saldo_novo)>0?(income?'Recebimento parcial':'Pagamento parcial'):(income?'Recebimento':'Pagamento'))):
  eventLabels[row.evento]??row.evento;
const dateTime=value=>value?new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'}).format(new Date(value)):'';
export function HistoricoTitulo({row,data,error,close,onReverse,income}){
  return <RecordDialog title={'Histórico · '+row.descricao} maxWidth="lg" onClose={close}>
    <Stack spacing={3}>
      <Feedback error={error}/>
      {!data&&!error&&<Typography role="status">Carregando histórico…</Typography>}
      {data&&<>
        <MonettaGrid gridId="titulos-historico-eventos" fillHeight={false} label="Eventos do título" rows={data.eventos} columns={[
          {key:'evento',label:'Evento',compact:true,accessor:r=>eventLabel(r,income),render:r=>eventLabel(r,income)},
          {key:'instante',label:'Data e horário',render:r=>dateTime(r.instante)},{key:'usuario',label:'Usuário'},
          {key:'motivo',label:'Motivo ou descrição',accessor:r=>r.detalhes?.justificativa??r.descricao},
          {key:'anterior',label:'Anterior',accessor:r=>r.detalhes?.saldo_anterior??r.detalhes?.antes?.valor??r.detalhes?.anterior},
          {key:'novo',label:'Novo',accessor:r=>r.detalhes?.saldo_novo??r.detalhes?.depois?.valor??r.detalhes?.novo??r.detalhes?.valor},
          {key:'situacao_anterior',label:'Situação anterior',accessor:r=>r.detalhes?.situacao_anterior},
          {key:'situacao_nova',label:'Nova situação',accessor:r=>r.detalhes?.situacao_nova},
        ]}/>
        <MonettaGrid gridId="titulos-historico-liquidacoes" fillHeight={false} label="Liquidações do título" rows={data.liquidacoes} columns={[
          dateColumn('data','Data'),{key:'usuario',label:'Usuário'},{key:'conta',label:'Conta'},{key:'pagamento',label:'Meio'},
          ...(!row.fatura_id?[currency('principal','Principal'),currency('juros','Juros'),currency('multa','Multa'),currency('desconto','Desconto')]:[]),
          currency('efetivo','Valor efetivo'),{key:'comprovante',label:'Comprovante'},{key:'observacoes',label:'Observações'},
          {key:'movimento_id',label:'Movimento'},
          {key:'situacao',label:'Situação',accessor:r=>r.conciliacao_id?'Conciliado':r.estornavel?'Vigente':r.estorno_id||row.fatura_id?'Estornado':'Vigente'},
        ]} actions={onReverse&&((item)=>item.estornavel&&!item.conciliacao_id?[{label:'Estornar',run:()=>onReverse(item)}]:[])}/>
      </>}

    </Stack>
  </RecordDialog>;
}

const rangeLabel=(from,until)=>[from&&'de '+dateBR(from),until&&'até '+dateBR(until)].filter(Boolean).join(' ');

function filtrar(rows,status,filters){
  const now=today();
  const min=centsMoney(filters.min),max=filters.max?centsMoney(filters.max):null;
  return rows.filter(row=>{
    const open=emAberto(row),byDate=status==='Vencido'||status==='Vence hoje';
    const fast=!status||(byDate?row.prazo===status:status.startsWith('proximos')?
      open&&row.vencimento>now&&row.vencimento<=dataMais(now,Number(status.slice(8))):row.situacao===status);
    return fast&&
      (!filters.contraparte||row.contraparte_id===filters.contraparte)&&
      (!filters.categoria||row.categoria_ids?.includes(filters.categoria))&&
      (!filters.conta||row.conta_id===filters.conta||row.contas_liquidadas?.includes(filters.conta))&&
      (!filters.pagamento||row.pagamento_id===filters.pagamento||row.meios_liquidados?.includes(filters.pagamento))&&
      (!filters.origem||row.origem===filters.origem)&&
      (min===null||centsMoney(row.valor)>=min)&&(max===null||centsMoney(row.valor)<=max);
  });
}

function Indicadores({rows,income,settled,settlementLabel,viewingPrevious,all}){
  const now=today(),limit=dataMais(now,7),open=rows.filter(emAberto);
  const metrics=[
    ['Total em aberto',totalOf(open,'saldo')],['Total vencido',totalOf(open.filter(row=>row.prazo==='Vencido'),'saldo')],
    [income?'A receber hoje':'A pagar hoje',totalOf(open.filter(row=>row.prazo==='Vence hoje'),'saldo')],
    ['Próximos 7 dias',totalOf(open.filter(row=>row.vencimento>now&&row.vencimento<=limit),'saldo')],
    ...(!viewingPrevious?[[income?'Recebido no período':'Pago no período',
      settled?totalOf(settled,'liquidado_periodo'):'—',settlementLabel]]:[]),
  ];
  return <Stack direction="row" gap={2} flexWrap="wrap" sx={{p:2}} aria-label="Indicadores dos registros filtrados">
    {metrics.map(([label,value,scope])=><Paper key={label} variant="outlined" sx={{p:2,flex:'1 1 120px'}}>
      <Typography variant="caption" color="text.secondary">{label}</Typography><Typography fontWeight={800}>{value}</Typography>
      <Typography variant="caption" color="text.secondary">{scope??
        (viewingPrevious?'Vencidos anteriores':all?'Todos os vencimentos':'Vencimentos no período')}</Typography>
    </Paper>)}
  </Stack>;
}

function TitulosPage({api,user,natureza}){
  const income=natureza==='Receita',title=income?'Contas a receber':'Contas a pagar';
  const write=user.perfil!=='Consulta',admin=user.perfil==='Administrador';
  const [query,setQuery]=useSearchParams();
  const navigate=useNavigate();
  const focus=query.get('titulo');
  const showHistory=query.get('aba')==='historico';
  const [refs,setRefs]=useState(null),[revision,refresh]=useState(0);
  const {filters,applyFilters,pageResetKey}=useFilters();
  const currentMonth=today().slice(0,7);
  const [due,setDue]=useCompetencia(user,naturezaPath[natureza]+'-vencimento',undefined,currentMonth);
  const dueRange=due.mode==='range'?{vencimentoDe:due.from,vencimentoAte:due.until}:{};
  function apply({vencimentoDe,vencimentoAte,...advanced}){
    if(vencimentoDe||vencimentoAte){
      setDue({...due,mode:'range',from:vencimentoDe,until:vencimentoAte});
    }else if(due.mode==='range')setDue(monthSelection(due.month));
    applyFilters(advanced);
  }
  const [selected,setSelected]=useState(()=>new Set()),[action,setAction]=useState(null),[notice,setNotice]=useState(''),[error,fail]=useState('');
  const [history,setHistory]=useState(null),[historyError,failHistory]=useState('');
  const {busy:deleting,begin:beginDelete,end:endDelete}=useMonettaActionState();
  const [recordChange,reportChange]=useMonettaGridChange();
  const endpoint='financeiro/'+naturezaPath[natureza];
  const advancedCompetence=periodParams({mode:'range',from:filters.competenciaDe,until:filters.competenciaAte},'competencia');
  const advancedRealization=periodParams({mode:'range',from:filters.realizacaoDe,until:filters.realizacaoAte},'realizacao');
  const hasRealization=Boolean(filters.realizacaoDe||filters.realizacaoAte);
  const advancedPeriods={...advancedCompetence,...(hasRealization?{realizacao:'1',...advancedRealization}:{})};
  const period=new URLSearchParams({...advancedPeriods,...periodParams(due,'vencimento')}).toString();
  const viewingPrevious=due.mode==='previous';
  const current=useFinancialQuery(api,viewingPrevious?null:endpoint+(period?'?'+period:''),revision);
  const previousMode={...monthSelection(due.month),mode:'previous'};
  const previousLimit=[today(),due.month+'-01'].sort()[0];
  const previous=useFinancialQuery(api,due.mode==='month'||viewingPrevious?
    endpoint+'?'+new URLSearchParams({...advancedPeriods,vencimentoAntes:previousLimit,pendentes:'1'}):null,revision);
  const realizationPeriod=hasRealization?advancedRealization:periodParams(due,'realizacao');
  const settlement=useFinancialQuery(api,viewingPrevious?null:endpoint+'?'+
    new URLSearchParams({...advancedCompetence,realizacao:'1',...realizationPeriod}),revision);
  const {data:rows,loading,error:loadError}=viewingPrevious?previous:current;
  const previousStatus=['Liquidado','Cancelado'].includes(filters.status)?'':filters.status??'';
  const previousPending=due.mode==='month'&&!previous.loading?filtrar(previous.data??[],previousStatus,filters):[];
  const focusInList=rows?.find(row=>row.id===focus);
  const focusQuery=useFinancialQuery(api,focus&&!showHistory&&!focusInList&&!loading?
    endpoint+'?'+new URLSearchParams({titulo:focus}):null,revision);
  useEffect(()=>{setSelected(new Set());},[natureza]);
  useMonettaGridCheckRefresh(setSelected,{rows,loading,queryKey:natureza+':'+period,complete:!period,eligible:elegivelParaLote});
  useEffect(()=>{
    let live=true;
    Promise.all(lookups.map(async key=>[key,await api('cadastros/'+key+'/opcoes')]))
      .then(pairs=>{if(live)setRefs(Object.fromEntries(pairs));}).catch(error=>{if(live)fail(error.message);});
    return()=>{live=false;};
  },[api,revision]);
  useEffect(()=>{
    if(!focus||!showHistory)return;
    let live=true;
    setHistory(null);failHistory('');
    api('financeiro/titulos/'+encodeURIComponent(focus)+'/historico')
      .then(value=>{if(live)setHistory(value);}).catch(error=>{if(live)failHistory(error.message);});
    return()=>{live=false;};
  },[api,focus,showHistory,revision]);
  const status=viewingPrevious?previousStatus:filters.status??'';
  const visible=filtrar(rows??[],status,filters);
  const settlementRows=filtrar(settlement.data??[],status,filters).map(row=>({...row,settlementSummary:true}));
  const settlementLabel='Data efetiva · '+(hasRealization?
    rangeLabel(filters.realizacaoDe,filters.realizacaoAte):
    due.mode==='all'?'todos os períodos':'período selecionado');
  const openRow=(row,history=false)=>setQuery(history?{titulo:row.id,aba:'historico'}:{titulo:row.id});
  const closeHistory=()=>setQuery({});
  const saved=(message,another=false,result,day)=>{
    setNotice(day?<CompetenciaSavedNotice message={message} day={day} value={due} label="Visualizar mês do vencimento"
      onChange={next=>{setDue(next);setNotice('Registro salvo.');}}/>:message);
    if(!another){
      if(action?.type==='lancar')reportChange('insert',result?.id);
      if(action?.type==='alterar_documento')reportChange('edit');
      setAction(null);
    }
    refresh(value=>value+1);
  };
  const act=(type,title,row,other={})=>{fail('');setAction({type,title,row,...other});};
  async function loadDocument(row,mode){
    if(row.fatura_id){navigate('/movimentacoes/faturas-cartoes?cartao='+row.cartao_id+'&fatura='+row.fatura_id);return;}
    if(mode==='alterar_documento'&&temRecorrencia(row)){
      navigate('/movimentacoes/'+(income?'receitas':'despesas')+'?documento='+row.documento_id+'&editar=1');return;
    }
    fail('');
    try{
      const doc=await api('financeiro/documentos/'+row.documento_id);
      if(mode==='duplicar')act('lancar','Duplicar lançamento',{...doc,id:undefined,identificador_documento:'',referencia:''});
      else act(mode,mode==='alterar_documento'?'Alterar título':'Documento de origem',doc);
    }catch(error){fail(error.message);}
  }
  async function remove(){
    if(!beginDelete())return;
    fail('');
    try{
      await api('financeiro/documentos/'+action.row.documento_id,'DELETE',{versao:action.row.versao});
      reportChange('delete',action.row.id);
      saved('Documento excluído definitivamente.');
    }catch(error){fail(error.message);}
    finally{endDelete();}
  }
  const columns=[
    {key:'codigo',label:'Código',width:115},{key:'descricao',label:'Descrição',compact:true,width:245},
    {key:'contraparte',label:income?'Fonte pagadora':'Credor'},{key:'categorias',label:'Categoria'},
    {...dateColumn('competencia','Competência'),visible:false},dateColumn('vencimento','Vencimento'),
    {key:'numero',label:'Parcela',accessor:r=>r.numero?r.numero+'/'+r.quantidade:'—',width:90,visible:false},
    currency('valor','Valor original'),{...currency('baixado','Principal liquidado'),visible:false},currency('efetivo',income?'Valor recebido':'Valor pago'),
    ...[['juros','Juros'],['multa','Multas'],['desconto','Descontos']].map(([key,label])=>({...currency(key,label),visible:false})),
    currency('saldo',income?'Saldo a receber':'Saldo a pagar'),{key:'conta',label:'Conta prevista',visible:false},
    {key:'situacao',label:'Situação',valueType:'text',accessor:r=>labelStatus(r,income),render:r=><Status label={labelStatus(r,income)}/>},
    {key:'prazo',label:'Status de vencimento',render:r=>r.prazo&&<Status label={r.prazo}/>},{key:'origem',label:'Origem'},
    ...(!income?[{key:'instituicao_financeira',label:'Instituição da fatura',visible:false}]:[]),
    ...(income?[dateColumn('data_liquidacao','Último recebimento')]:[]),
    ...(write?[{key:'selecionado',label:'Lote',width:98,minWidth:92,searchable:false,exportable:false,sortable:false,
      filterable:false,groupable:false,copyable:false,
      checkbox:{kind:'selection',isRowVisible:elegivelParaLote,isChecked:(_row,id)=>selected.has(id),
        rowLabel:row=>'Selecionar '+row.descricao,header:{showCounter:true},
        onChange:change=>setSelected(previous=>applyCheckboxSelection(previous,change))}}]:[]),
  ];
  function actions(row){
    const context=[{id:'view',label:'Consultar',run:()=>openRow(row)},
      {label:'Consultar documento de origem',run:()=>loadDocument(row,'documento')},
      {id:'history',label:'Consultar histórico',run:()=>openRow(row,true)}];
    if(temRecorrencia(row))context.push({label:'Consultar recorrência de origem',run:()=>navigate(
      '/movimentacoes/'+(income?'receitas':'despesas')+'-recorrentes?recorrencia='+(row.receita_recorrente_id??row.recorrencia_id))});
    if(!write)return context;
    if(row.documento_id)context.push({id:'duplicate',label:'Duplicar lançamento',run:()=>loadDocument(row,'duplicar')});
    if(refs&&(temRecorrencia(row)?row.edicao==='integral':row.edicao))context.push({id:'edit',label:'Alterar',run:()=>loadDocument(row,'alterar_documento')});
    if(admin&&!temRecorrencia(row)&&row.edicao==='integral')context.push({id:'delete',label:'Excluir definitivamente',run:()=>act('excluir','',row)});
    if(emAberto(row)&&refs){
      const type=row.fatura_id?'liquidar_fatura':'liquidar',name=income?'recebimento':'pagamento';
      if(!row.fatura_id||row.baixa_direta)context.push({id:income?'receive':'pay',label:'Efetuar '+name,toolbar:true,run:()=>act(type,'Efetuar '+name,row)},
        {label:'Efetuar '+name+' parcial',run:()=>act(type,'Efetuar '+name+' parcial',row,{partial:true})});
      if(!row.fatura_id&&!Number(row.baixado))context.push({label:'Cancelar título',run:()=>act('cancelar','Cancelar título',row)});
      if(!row.fatura_id&&!temRecorrencia(row)&&!Number(row.baixado)){
        context.push({label:'Alterar vencimento',run:()=>act('reprogramar','Alterar vencimento',row)});
      }
    }
    if(Number(row.baixado)>0&&(row.baixa_direta||row.fatura_id))context.push({id:'reverse',label:income?'Estornar recebimento':'Estornar pagamento',run:()=>openRow(row,true)});
    return context;
  }
  const focused=focusInList??focusQuery.data?.[0];
  const previousError=due.mode==='month'&&previous.error?'Falha ao consultar pendências anteriores.':'';
  return <Page title={title} actions={<MonettaCompetenciaFilter value={due} onChange={setDue} label="Vencimento" currentMonth={currentMonth}/>}>
    <Feedback error={(action?.type==='excluir'?'':error)||loadError||focusQuery.error||previousError||
      (settlement.error&&'Falha ao calcular o indicador por data efetiva.')} notice={notice} clear={()=>setNotice('')}/>
    {(Object.keys(advancedCompetence).length>0||hasRealization)&&<Stack direction="row" flexWrap="wrap" gap={1}>
      {(filters.competenciaDe||filters.competenciaAte)&&<Chip size="small"
        label={'Competência · '+rangeLabel(filters.competenciaDe,filters.competenciaAte)}/>}
      {hasRealization&&<Chip size="small"
        label={(income?'Recebimento':'Pagamento')+' · '+rangeLabel(filters.realizacaoDe,filters.realizacaoAte)}/>}
    </Stack>}
    <MonettaGrid gridId={naturezaPath[natureza]} label={title} rows={visible} columns={columns} actions={actions}
      allCheckboxRows={!period?rows??undefined:undefined}
      recordChange={recordChange} onAdd={write?()=>act('lancar',income?'Nova conta a receber':'Nova conta a pagar'):undefined}
      recordActions={{edit:write?()=>!refs?'Aguarde os dados do formulário.':'A alteração está indisponível para este título.':false,
        delete:admin?(row=>temRecorrencia(row)?'Título vinculado a uma recorrência.'
          :row.fatura_id?'O título representa uma fatura.':'A exclusão exige um documento integralmente editável.'):false,
        defaultAction:write?undefined:'view',addDisabledReason:!refs?'Aguarde os dados do formulário.':undefined,
        matchesInsert:(row,id)=>row.documento_id===id}}
      listActions={write?filtered=>{
        const batchRows=filtered.filter(row=>selected.has(row.id)&&elegivelParaLote(row));
        return [{id:income?'receiveBatch':'payBatch',
        label:(income?'Receber em lote':'Pagar em lote')+(batchRows.length>0?' ('+batchRows.length+')':''),
        toolbar:true,disabledReason:!refs?'Aguarde os dados do formulário.':!batchRows.length?'Selecione os títulos para o lote.':undefined,
        onExecute:()=>act('liquidar_lote',income?'Recebimento em lote':'Pagamento em lote',null,{items:batchRows})}];
      }:undefined}
      loading={loading} error={loadError} onRefresh={()=>refresh(value=>value+1)}
      defaultSorting={[{columnId:'vencimento',direction:'asc'}]} pageResetKey={pageResetKey+':'+period} emptyMessage="Nenhum título no período consultado."
      searchFields={[{key:'referencia',label:'Referência'},{key:'observacoes',label:'Observações'},{key:'pagamento',label:'Meio previsto'}]}
      relatedSummary={{
        rows:[...previousPending,...settlementRows],render:related=>{
          const pending=related.filter(row=>!row.settlementSummary);
          return pending.length>0&&<Stack direction="row" alignItems="center" flexWrap="wrap" gap={1} sx={{px:2}}>
            <Typography variant="body2" role="status">{pending.length} {pending.length===1?'pendência vencida de mês anterior':'pendências vencidas de meses anteriores'} · {totalOf(pending,'saldo')}</Typography>
            <MonettaButton variant="text" onClick={()=>setDue(previousMode)}>Visualizar pendências anteriores</MonettaButton>
          </Stack>;
        },
      }}
      renderSummary={(filtered,related)=>rows&&!loading&&<Indicadores rows={filtered} income={income}
        settled={settlement.data&&!settlement.loading?related.filter(row=>row.settlementSummary):null}
        settlementLabel={settlementLabel} viewingPrevious={viewingPrevious} all={due.mode==='all'}/>}
      toolbarBeforeRefresh toolbar={<FiltrosTitulos filters={{...filters,status}} refs={refs} income={income} loading={!refs&&!error}
        dueRange={dueRange} onApply={apply} onRestore={()=>{applyFilters({});setDue(monthSelection(currentMonth));}}/>}/>
    {focused&&!action&&!showHistory&&<RecordDialog title={focused.descricao} onClose={closeHistory}>
      <Stack spacing={3}>
        <Stack direction="row" gap={2} flexWrap="wrap"><Status label={labelStatus(focused,income)}/>{focused.prazo&&<Status label={focused.prazo}/>}</Stack>
        <Typography>{[focused.contraparte,focused.categorias,focused.referencia].filter(Boolean).join(' · ')}</Typography>
        <Typography>Competência {dateBR(focused.competencia)} · Vencimento {dateBR(focused.vencimento)}</Typography>
        <Typography>Original {money(focused.valor)} · Liquidado {money(focused.baixado)} · Em aberto {money(focused.saldo)}</Typography>
        {focused.observacoes&&<Typography>{focused.observacoes}</Typography>}
        <Stack direction="row" flexWrap="wrap" gap={2}>
          <Button onClick={()=>loadDocument(focused,'documento')}>Consultar documento de origem</Button>
          <Button onClick={()=>openRow(focused,true)}>Consultar histórico</Button>
        </Stack>
      </Stack>
    </RecordDialog>}
    {focused&&!action&&showHistory&&<HistoricoTitulo row={focused} data={history} error={historyError} close={closeHistory} income={income}
      onReverse={write&&refs?(event)=>act(focused.fatura_id?'reverter_pagamento':'estornar',income?'Estornar recebimento':'Estornar pagamento',focused,{event}):null}/>}
    {focus&&!focused&&<RecordDialog title="Título financeiro" onClose={closeHistory}>
      <Typography role={loadError||historyError||rows?'alert':'status'}>{loadError||historyError||(rows?'Título indisponível nesta consulta.':'Carregando título…')}</Typography>

    </RecordDialog>}
    {action?.type==='documento'&&<DocumentDetails doc={action.row} close={()=>setAction(null)}/>}
    {['lancar','alterar_documento'].includes(action?.type)&&refs&&<Entry api={api} refs={refs}
      action={{...action,natureza,titulo:true}} close={()=>setAction(null)} repeat={action.type==='lancar'} done={saved}/>}
    {action?.type==='excluir'&&<DeleteDialog record={action.row.descricao} busy={deleting} error={error}
      description="O documento e suas parcelas elegíveis serão removidos." onCancel={()=>{setAction(null);fail('');}} onConfirm={remove}/>}
    {action&&!['excluir','documento','lancar','alterar_documento'].includes(action.type)&&refs&&
      <OperacaoTitulo api={api} refs={refs} action={action} income={income} onClose={()=>setAction(null)} onDone={message=>saved(message)}/>}
  </Page>;
}

export const ContasPagarPage=props=><TitulosPage {...props} natureza="Despesa"/>;
export const ContasReceberPage=props=><TitulosPage {...props} natureza="Receita"/>;
