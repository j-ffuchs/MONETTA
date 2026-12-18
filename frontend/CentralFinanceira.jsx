import React,{useCallback,useMemo,useRef,useState} from 'react';
import {ArrowDownward,ArrowUpward,CreditCardOutlined,ExpandMore} from '@mui/icons-material';
import {Box,Button,ButtonBase,Checkbox,Chip,FormControlLabel,LinearProgress,Paper,Snackbar,Stack,Switch,Tab,Tabs,TextField,Typography} from '@mui/material';
import {useNavigate,useSearchParams} from 'react-router-dom';
import {dateBR,money,Select,today} from './CamposFinanceiros.jsx';
import {centsMoney,decimalMoney,DocumentDetails,Entry,lookups} from './Financeiro.jsx';
import {InvoiceDetails,InvoiceEditor} from './FaturasCartoes.jsx';
import {ConsultaRecorrencia} from './Recorrencias.jsx';
import {endpoint,incomeEndpoint,FormularioRecorrencia} from './recorrencia/Formulario.jsx';
import {HistoricoTitulo,OperacaoTitulo} from './Titulos.jsx';
import {MonettaGrid,useMonettaGridChange,useMonettaGridCheckRefresh} from './shared/components/3TonDataGrid/MonettaGrid.jsx';
import {applyCheckboxSelection} from './shared/components/3TonDataGrid/utils/checkboxSelection';
import {matchesCompetency,monthEnd} from './competencia.js';
import {MonettaCompetenciaFilter,useCompetencia} from './ui/MonettaCompetenciaFilter.jsx';
import {FilterDialog,useFilters} from './ui/FilterDialog.jsx';
import {MonettaLookup} from './ui/MonettaLookup.jsx';
import {MonettaButton} from './ui/MonettaButton.jsx';
import {ConfirmDialog,DeleteDialog,Feedback,FormRow,Page,RecordDialog} from './ui/Page.jsx';
import {Status} from './ui/Status.jsx';
import {useFinancialQuery} from './useFinancialQuery.js';
import {useMonettaActionState} from './ui/useMonettaActionState.js';
import {ComposicaoSaldos,IndicadoresCentral,ResumoSimulacao} from './SaldosCentral.jsx';

const title='Central Financeira';
const empty=[];
const quickOptions=[['all','Todos'],['pay','A pagar'],['receive','A receber'],['invoice','Faturas'],['late','Vencidos'],['settled','Liquidados']];
const indicators=[['receber','Total a receber','receive'],['pagar','Total a pagar','pay'],['faturas','Faturas de cartões','invoice'],
  ['pagarComFaturas','Total a pagar com faturas','outgoing'],['recebido','Total recebido','received'],['pago','Total pago','paid'],['vencido','Total vencido','late'],
  ['resultado','Resultado pendente','pending'],['pendentes','Compromissos pendentes','pending']];
const defaults={de:'',ate:'',data:'vencimento',natureza:'',origem:'',situacao:'',min:'',max:'',conta_id:'',cartao_id:'',
  categoria_id:'',contraparte_id:'',recorrente:false,vencido:false,hoje:false,semana:false,nao_informado:false,parcial:false};
const dateTypes=[['competencia','Competência'],['vencimento','Vencimento'],['data_liquidacao','Liquidação']];
const options=items=>items.map(item=>typeof item==='string'?{id:item,nome:item}:{id:item[0],nome:item[1]});
const isCard=row=>row.origem==='Fatura';
const income=row=>row?.natureza==='Receita';
const recurrenceId=row=>row.serie_id??row.recorrencia_id??row.receita_recorrente_id;
const eligible=row=>row.actions.includes('settle');
const canSimulate=row=>row.saldo_simulavel!=null;
const asCurrency=(key,label,extra={})=>({key,label,valueType:'currency',align:'right',...extra});
const asDate=(key,label,extra={})=>({key,label,valueType:'date',...extra});
const dateProps={inputLabel:{shrink:true}};

function storedPreferences(key){
  try{return JSON.parse(localStorage.getItem(key))??{};}catch{return {};}
}

function matchQuick(row,mode,hoje){
  switch(mode){
    case 'pay':return row.pendente&&!income(row)&&!isCard(row);
    case 'outgoing':return row.pendente&&!income(row);
    case 'receive':return row.pendente&&income(row);
    case 'invoice':return isCard(row);
    case 'late':return row.vencido;
    case 'settled':return row.situacao==='Liquidado';
    case 'received':return Number(row.liquidado_periodo)!==0&&income(row);
    case 'paid':return Number(row.liquidado_periodo)!==0&&!income(row);
    case 'pending':return row.pendente;
    case 'due':return row.pendente&&row.vencimento===hoje;
    case 'unknown':return row.nao_informado;
    case 'recurring':return Boolean(row.serie_id||row.ocorrencias_previstas?.length);
    case 'unallocated':return row.pendente&&!row.conta_id;
    case 'partial':return row.situacao==='Parcial';
    case 'inconsistent':return Boolean(row.divergente||row.erro_geracao);
    case 'all':return true;
    default:return row.pendente||row.nao_informado||row.situacao==='Prevista'||Boolean(row.serie_id||row.ocorrencias_previstas?.length);
  }
}

function FinancialSummary({title,id,children}){
  const [expanded,expand]=useState(false);
  return <Paper component="aside" variant="outlined" aria-label={title}
    sx={{width:{xs:'100%',lg:184},flexShrink:0,alignSelf:'flex-start',minWidth:0}}>
    <Typography variant="subtitle2" component="h2" sx={{display:{xs:'none',lg:'block'},px:2,pt:2,pb:1}}>{title}</Typography>
    <Button aria-expanded={expanded} aria-controls={id} endIcon={<ExpandMore sx={{transform:expanded?'rotate(180deg)':undefined}}/>}
      onClick={()=>expand(value=>!value)} sx={{display:{xs:'flex',lg:'none'},width:'100%',justifyContent:'space-between',px:2}}>
      {title}
    </Button>
    <Box id={id} sx={{display:{xs:expanded?'grid':'none',lg:'grid'},gridTemplateColumns:{xs:'repeat(2,minmax(0,1fr))',lg:'1fr'},pb:1}}>
      {children}
    </Box>
  </Paper>;
}

function SummaryValue({label,value}){
  return <>
    <Typography component="span" variant="caption" color="text.secondary">{label}</Typography>
    <Typography component="span" variant="body2" fontWeight={800} sx={{maxWidth:'100%',overflowWrap:'anywhere'}}>{value}</Typography>
  </>;
}

function totalsByDueDate(data){
  if(!data||data.totalizadores_vencimento)return {totals:data?.totalizadores_vencimento,earlier:data?.atrasos_anteriores};
  const totals=data.totalizadores;
  if(!totals)return {};
  // A resposta legada inclui os vencidos anteriores no total da agenda.
  const previous={receber:0n,pagar:0n,faturas:0n};
  let pendentes=0;
  for(const row of data.rows){
    if(!row.vencido||row.vencimento>=data.de)continue;
    previous[row.grupo_pendente]+=centsMoney(row.saldo);
    pendentes++;
  }
  const {receber,pagar,faturas}=previous;
  const overdue=receber+pagar+faturas;
  return {
    totals:{...totals,pendentes:totals.pendentes-pendentes,
      receber:decimalMoney(centsMoney(totals.receber)-receber),
      pagar:decimalMoney(centsMoney(totals.pagar)-pagar),
      faturas:decimalMoney(centsMoney(totals.faturas)-faturas),
      vencido:decimalMoney(centsMoney(totals.vencido)-overdue),
      resultado:decimalMoney(centsMoney(totals.resultado)-receber+pagar+faturas)},
    earlier:{pendentes,vencido:decimalMoney(overdue)},
  };
}

function AgendaTotals({totals,earlier,byCompetency,quick,onFilter}){
  const amounts=totals&&{...totals,pagarComFaturas:decimalMoney(centsMoney(totals.pagar)+centsMoney(totals.faturas))};
  return <FinancialSummary title="Totais financeiros" id="central-totais">
    {indicators.map(([field,label,mode])=><ButtonBase key={field} aria-pressed={quick===mode} onClick={()=>onFilter(quick===mode?'':mode)}
      sx={{flexDirection:'column',alignItems:'flex-start',justifyContent:'center',textAlign:'left',gap:0.5,px:2,py:1,minHeight:38,
        bgcolor:quick===mode?'action.selected':field==='pagarComFaturas'?'action.hover':undefined}}>
      <SummaryValue label={field==='faturas'&&byCompetency?'Faturas da competência':label}
        value={amounts?(field==='pendentes'?amounts[field]:money(amounts[field])):'—'}/>
    </ButtonBase>)}
    {earlier?.pendentes>0&&<ButtonBase aria-pressed={quick==='earlier'} onClick={()=>onFilter(quick==='earlier'?'':'earlier')}
      sx={{px:2,py:1,gap:0.5,flexDirection:'column',alignItems:'flex-start',textAlign:'left',
        bgcolor:quick==='earlier'?'action.selected':undefined}}>
      <SummaryValue label="Vencidos de períodos anteriores" value={money(earlier.vencido)}/>
    </ButtonBase>}
  </FinancialSummary>;
}

function AgendaFilters({filters,apply,refs,period}){
  return <FilterDialog values={{...filters,...period}} defaults={{...defaults,...period}} onApply={apply} validate={f=>{
    if(Boolean(f.de)!==Boolean(f.ate)||f.de>f.ate)return 'Informe as duas datas em ordem crescente.';
    if(f.de&&Date.parse(f.ate)-Date.parse(f.de)>366*86400000)return 'Selecione um período de até um ano.';
    const low=centsMoney(f.min),high=centsMoney(f.max);
    if(f.min&&(low===null||low<0n)||f.max&&(high===null||high<0n)||f.min&&f.max&&low>high)return 'Informe uma faixa de valores válida.';
  }}>{(draft,change)=>{
    const bind=key=>({value:draft[key]??'',onChange:e=>change(key,e.target.value)});
    const select=(key,label,items,emptyLabel='Todos')=><Select label={label} options={options(items)} emptyLabel={emptyLabel} {...bind(key)}/>;
    const lookup=(key,entity,label)=><MonettaLookup label={label} entity={entity} options={refs?.[entity]??empty}
      value={draft[key]} onChange={id=>change(key,id??'')}/>;
    return <>
      <FormRow columns={3}>
        <TextField type="date" label="Data inicial" slotProps={dateProps} {...bind('de')}/>
        <TextField type="date" label="Data final" slotProps={dateProps} {...bind('ate')}/>
        <Select label="Tipo de data" required options={options(dateTypes)} {...bind('data')}/>
      </FormRow>
      <FormRow columns={3}>
        {select('natureza','Natureza',[['Despesa','Saída'],['Receita','Entrada']])}
        {select('origem','Tipo de compromisso',['Avulso','Parcelamento','Empréstimo ou financiamento','Recorrência','Compra à vista','Fatura'])}
        {select('situacao','Situação',['Pendente','Parcial','Liquidado','Sem crédito','Cancelado','Prevista','Valor da fatura não informado','Ocorrência não gerada','Fatura prevista'])}
      </FormRow>
      <FormRow>{lookup('conta_id','contas_financeiras','Conta financeira')}{lookup('cartao_id','cartoes_credito','Cartão de crédito')}</FormRow>
      <FormRow>{lookup('categoria_id','categorias','Categoria')}{lookup('contraparte_id','contrapartes','Credor ou devedor')}</FormRow>
      <FormRow><TextField label="Valor mínimo (R$)" {...bind('min')}/><TextField label="Valor máximo (R$)" {...bind('max')}/></FormRow>
      <FormRow columns={3}>{[['recorrente','Somente recorrências'],['vencido','Somente vencidos'],['hoje','Vencem hoje'],
        ['semana','Próximos sete dias'],['nao_informado','Faturas sem valor informado'],['parcial','Liquidações parciais']].map(([key,label])=>
        <FormControlLabel key={key} label={label} control={<Checkbox checked={Boolean(draft[key])} onChange={e=>change(key,e.target.checked)}/>}/>)}</FormRow>
    </>;
  }}</FilterDialog>;
}

function ProjectionSummary({data,minimum}){
  const values=[[data.historico?'Saldo inicial do período':data.conta?'Saldo atual da conta':'Saldo atual disponível',money(data.saldo_inicial)]];
  if(minimum!=null)values.push(['Saldo mínimo desejado',money(minimum)]);
  if(!data.historico){
    values.push(['Entradas previstas',money(data.entradas)],['Saídas previstas',money(data.saidas)],['Faturas previstas',money(data.faturas)]);
    if(Number(data.transferencias)!==0)values.push(['Transferências agendadas',money(data.transferencias)]);
    values.push(['Resultado projetado',money(data.resultado)]);
  }
  values.push([data.historico?'Saldo realizado ao fim do período':'Saldo projetado',money(data.saldo_final)],
    ['Menor saldo em '+dateBR(data.data_menor_saldo),money(data.menor_saldo)]);
  if(!data.historico){
    values.push(['Valores confirmados',money(data.confirmados)],['Estimativas',money(data.estimados)],
      ['Com total desconhecido',data.desconhecidos],['Sem conta prevista',data.nao_alocados]);
  }
  return <FinancialSummary title="Resumo da projeção" id="central-totais-fluxo">
    {values.map(([label,value])=><Stack key={label} spacing={0.5} alignItems="flex-start" sx={{px:2,py:1}}>
      <SummaryValue label={label} value={value}/>
    </Stack>)}
  </FinancialSummary>;
}

function Projection({data,ready,loading,error,accounts,account,onAccount,minimum,minimums,showMinimums,onShowMinimums,
  insufficient,onOpenAccountProjection}){
  return <Stack direction={{xs:'column',lg:'row'}} gap={2} sx={{flex:1,minWidth:0}}>
    {data&&<ProjectionSummary data={data} minimum={minimum}/>}
    <Stack spacing={3} sx={{flex:1,minWidth:0}}>
      <FormRow><MonettaLookup entity="contas_financeiras" label="Conta da projeção" options={accounts??empty} value={account}
        onChange={id=>onAccount(id??'')} helperText="Sem seleção, consolida o saldo disponível com as transferências agendadas."/></FormRow>
      <Feedback error={error}/>
      {loading&&<LinearProgress aria-label="Carregando projeção"/>}
      {(minimums.length>0||insufficient>0)&&<Stack direction="row" flexWrap="wrap" gap={1} aria-label="Alertas da projeção">
        {minimums.length>0&&<Chip label={`Abaixo do saldo mínimo (${minimums.length})`} variant="outlined" color="warning"
          aria-expanded={showMinimums} onClick={()=>onShowMinimums(true)}/>}
        {insufficient>0&&<Chip label={`Risco de insuficiência por conta (${insufficient})`} variant="outlined" color="warning"
          onClick={onOpenAccountProjection}/>}
      </Stack>}
      {showMinimums&&minimums.length>0&&<Stack aria-label="Contas abaixo do saldo mínimo">
        {minimums.map(item=><Button key={item.id} sx={{alignSelf:'start'}} onClick={()=>onAccount(item.id)}>
          {item.nome} · {money(item.saldo)} de {money(item.minimo)}</Button>)}
        <Button sx={{alignSelf:'start'}} onClick={()=>onShowMinimums(false)}>Ocultar saldos mínimos</Button>
      </Stack>}
      {ready&&!data&&<Typography color="text.secondary">A projeção futura abrange até um ano a partir de hoje.</Typography>}
      {data&&<>
        {(data.desconhecidos>0||data.estimativas>0)&&<Typography color="warning.main">
          Projeção {data.desconhecidos>0?'parcial':'estimada'} · {data.desconhecidos} sem valor completo · {data.estimativas} com estimativa.
        </Typography>}
        {!data.historico&&minimum!=null&&Number(data.menor_saldo)<Number(minimum)&&<Typography color="warning.main">
          O saldo projetado da conta fica abaixo do saldo mínimo desejado.</Typography>}
        {!data.historico&&data.insuficiencias.length>0&&<Typography color="warning.main">Possibilidade de saldo negativo a partir de {dateBR(data.insuficiencias[0])} em {data.insuficiencias.length} dia(s).</Typography>}
        <MonettaGrid gridId="central-fluxo-diario" label="Saldo acumulado por dia" fillHeight={false} rows={data.dias}
          columns={[asDate('data','Data'),asCurrency('variacao','Variação'),asCurrency('saldo','Saldo acumulado'),
            {key:'atencao',label:'Atenção',accessor:r=>Number(r.saldo)<0?(data.historico?'Saldo negativo':'Risco de insuficiência'):''}]}/>
      </>}
    </Stack>
  </Stack>;
}

function AgendaDialog({api,dialog,refs,revision,close,done,setDialog,suggestions,write}){
  const {type,row}=dialog;
  const history=useFinancialQuery(api,type==='history'?'financeiro/titulos/'+row.id+'/historico':null,revision);
  const doc=useFinancialQuery(api,['document','edit'].includes(type)?'financeiro/documentos/'+row.documento_id:null,revision);
  const series=useFinancialQuery(api,type==='edit'&&recurrenceId(row)?(income(row)?incomeEndpoint:endpoint)+'/'+recurrenceId(row):null,revision);
  const [chave]=useState(()=>crypto.randomUUID()),[error,setError]=useState('');
  const {busy,begin,end}=useMonettaActionState();
  async function command(){
    if(!begin())return;
    setError('');
    try{
      if(type==='delete')await api('financeiro/documentos/'+row.documento_id,'DELETE',{versao:row.versao,origem:title});
      else await api('financeiro/central_gerar_'+(income(row)?'receita':'despesa'),'POST',{chave,serie_id:row.serie_id,
        competencia:row.competencia.slice(0,7),vencimento:row.vencimento,valor:row.valor});
      done(type==='delete'?'Documento excluído definitivamente.':'Ocorrência gerada.');
    }catch(e){setError(e.message);}finally{end();}
  }
  if(type==='history')return <HistoricoTitulo row={row} data={history.data} error={history.error} close={close} income={income(row)}
    onReverse={write&&refs?event=>setDialog({type:row.fatura_id?'reverter_pagamento':'estornar',title:'Estornar liquidação',row,event}):null}/>;
  if(type==='recurrence')return <ConsultaRecorrencia api={api} id={recurrenceId(row)} close={close} revenue={income(row)}/>;
  if(type==='viewInvoice')return <InvoiceDetails api={api} row={{...row,id:row.fatura_id,pago:row.baixado,detalhado:row.detalhado}}
    write={false} revision={revision} close={close}/>;
  if(type==='invoice')return <InvoiceEditor api={api} row={row} refs={refs} close={close} saved={()=>done('Fatura atualizada.')} central/>;
  if(type==='document'||type==='edit'){
    if(doc.data&&type==='document')return <DocumentDetails doc={doc.data} close={close}/>;
    if(doc.data&&series.data&&refs&&doc.data.edicao==='integral')return <FormularioRecorrencia api={api} refs={refs} series={series.data}
      occurrence={doc.data} close={close} revenue={income(row)} origem={title} done={()=>done('Recorrência atualizada.')}/>;
    if(doc.data&&refs&&type==='edit'&&!recurrenceId(row))return <Entry api={api} refs={refs} action={{type:'alterar_documento',title:'Alterar documento',
      row:doc.data,natureza:row.natureza,titulo:true,origem:title}} close={close} done={message=>done(message)}/>;
    if(doc.data&&series.data)return <DocumentDetails doc={doc.data} close={close}/>;
    return <RecordDialog title="Documento de origem" onClose={close}><Feedback error={doc.error||series.error}/>
      {(doc.loading||series.loading)&&<Typography role="status">Carregando documento…</Typography>}</RecordDialog>;
  }
  if(type==='generate')return <ConfirmDialog title="Gerar ocorrência?" label="Gerar ocorrência" busy={busy} error={error} onCancel={close} onConfirm={command}>
    <Typography>{row.descricao} · {dateBR(row.vencimento)} · {money(row.valor)}</Typography>
  </ConfirmDialog>;
  if(type==='delete')return <DeleteDialog record={row.descricao} description="O documento e as parcelas elegíveis serão removidos."
    busy={busy} error={error} onCancel={close} onConfirm={command}/>;
  return <OperacaoTitulo api={api} refs={refs} action={dialog} income={income(row??dialog.items?.[0])} central
    suggestions={suggestions} onClose={close} onDone={done}/>;
}

export default function CentralFinanceira({api,user}){
  const navigate=useNavigate();
  const key=`monetta.central.${user.id}.${user.grupo_id}`;
  const [prefs,setPrefs]=useState(()=>storedPreferences(key));
  function prefer(next){
    const value={...prefs,...next};setPrefs(value);
    try{localStorage.setItem(key,JSON.stringify(value));}catch{/* A sessão continua com a preferência em memória. */}
  }
  const [competencia,setCompetencia]=useCompetencia(user,'central');
  const {month}=competencia;
  const period=competencia.mode==='range'?{de:competencia.from,ate:competencia.until,data:competencia.dateType}:{};
  const [quick,setQuick]=useState(()=>
    prefs.settled||prefs.favorite?.situacao||(period.data??prefs.favorite?.data)==='data_liquidacao'?'all':'');
  const {filters,applyFilters,pageResetKey}=useFilters({...defaults,...prefs.favorite,...(period.data&&{data:period.data})});
  const [revision,refresh]=useState(0),[dialog,setDialog]=useState(null),[notice,setNotice]=useState('');
  const [checked,setChecked]=useState(()=>new Set()),[selected,setSelected]=useState(new Set()),[nextFocus,setNextFocus]=useState(null);
  const [balanceDialog,setBalanceDialog]=useState(null);
  const [simulating,setSimulating]=useState(false),[simulatedIds,setSimulatedIds]=useState(()=>new Set());
  const [suggestions,setSuggestions]=useState(null),[projectionAccount,setProjectionAccount]=useState(''),[showMinimums,setShowMinimums]=useState(false);
  const [navigation,setNavigation]=useSearchParams();
  const projectionOpen=navigation.get('aba')==='fluxo-caixa';
  function switchTab(open){
    if(open===projectionOpen)return;
    const next=new URLSearchParams(navigation);
    if(open)next.set('aba','fluxo-caixa');
    else next.delete('aba');
    setNavigation(next,{preventScrollReset:true});
  }
  const [refs,setRefs]=useState(null),[refsError,setRefsError]=useState('');
  React.useEffect(()=>{
    let active=true;
    Promise.all(lookups.map(async entity=>[entity,await api('cadastros/'+entity+'/opcoes')]))
      .then(pairs=>{if(active){setRefs(Object.fromEntries(pairs));setRefsError('');}}).catch(e=>{if(active)setRefsError(e.message);});
    return()=>{active=false;};
  },[api,revision]);
  const rawPeriod={de:period.de||month+'-01',ate:period.ate||monthEnd(month)};
  const params=new URLSearchParams({...filters,...rawPeriod});
  for(const [name,value] of Object.entries(filters)){
    if(['de','ate'].includes(name))continue;
    if(!value)params.delete(name);
    else if(typeof value==='boolean')params.set(name,'1');
    else if(['min','max'].includes(name))params.set(name,value.trim().replace(',','.'));
  }
  const query=useFinancialQuery(api,'financeiro/central?'+params,revision);
  const accountParams=new URLSearchParams(params);
  if(projectionAccount)accountParams.set('projecao_conta',projectionAccount);
  const accountQuery=useFinancialQuery(api,projectionOpen&&projectionAccount?'financeiro/central?'+accountParams:null,revision);
  const projectionQuery=projectionAccount?accountQuery:query;
  const data=query.data,hoje=data?.hoje??today(),scoped=data?.rows??empty;
  const agendaTotals=useMemo(()=>filters.data==='vencimento'?totalsByDueDate(data):{totals:data?.totalizadores},[data,filters.data]);
  const agendaRows=useMemo(()=>filters.data==='vencimento'?scoped.filter(row=>row.vencimento>=rawPeriod.de):scoped,
    [scoped,filters.data,rawPeriod.de]);
  useMonettaGridCheckRefresh(setChecked,{rows:data?.rows,loading:query.loading,queryKey:String(params),eligible});
  useMonettaGridCheckRefresh(setSimulatedIds,{rows:data?.rows,loading:query.loading,queryKey:String(params),eligible:canSimulate});
  const quickRows=['received','paid'].includes(quick)?data?.liquidacoes_periodo??empty:agendaRows;
  const visible=useMemo(()=>quick==='earlier'&&filters.data==='vencimento'?
    scoped.filter(row=>row.vencido&&row.vencimento<rawPeriod.de):
    quickRows.filter(row=>(filters.data!=='competencia'||matchesCompetency(row.competencia,competencia))&&matchQuick(row,quick,hoje)),
  [quickRows,quick,hoje,filters.data,competencia,rawPeriod.de,scoped]);
  const gridRows=useRef(empty),[filteredRows,setFilteredRows]=useState(empty);
  const rememberRows=useCallback(value=>{
    gridRows.current=value;
    setFilteredRows(previous=>previous.length===value.length&&previous.every((row,index)=>row===value[index])?previous:value);
  },[]);
  const [recordChange,reportChange]=useMonettaGridChange();
  const write=data?.pode_movimentar===true;
  const canOperate=write&&Boolean(refs)&&!query.error&&!query.loading;
  const checkedRows=visible.filter(row=>checked.has(row.id)&&eligible(row));
  const changeMonth=value=>{
    setCompetencia(value);applyFilters(filters);setChecked(new Set());setSimulatedIds(new Set());setSuggestions(null);
  };
  const apply=({de,ate,...next})=>{
    setCompetencia(de||ate?{month,mode:'range',from:de,until:ate,dateType:next.data}:{month,mode:'month'});
    applyFilters(next);setQuick(next.situacao||next.data==='data_liquidacao'?'all':prefs.settled?'all':'');
  };
  const selectQuick=setQuick;
  const refreshData=()=>refresh(value=>value+1);
  function saved(message,values){
    if(prefs.sequential&&['liquidar','liquidar_fatura'].includes(dialog?.type)){
      const all=gridRows.current,index=all.findIndex(row=>row.id===dialog.row.id);
      const next=[...all.slice(index+1),...all.slice(0,Math.max(0,index))].find(row=>eligible(row)&&row.natureza===dialog.row.natureza&&row.id!==dialog.row.id);
      if(next){setSelected(new Set([next.id]));setNextFocus({id:next.id,token:crypto.randomUUID()});setSuggestions(values);}
      else setSuggestions(null);
    }else setSuggestions(null);
    reportChange(dialog?.type==='delete'?'delete':'edit',dialog?.row?.id);
    setNotice(message);setDialog(null);setChecked(new Set());refreshData();
  }
  function actions(row){
    const list=[];
    const add=(id,label,type,extra)=>list.push({id,label,run:()=>setDialog({type,row,title:label}),...extra});
    if(row.documento_id)add('view','Consultar documento de origem','document');
    else if(row.fatura_id)add('view','Consultar fatura','viewInvoice');
    else if(row.serie_id)add('view','Consultar recorrência','recurrence');
    else if(row.cartao_id)add('view','Consultar ciclo e previsões','invoiceOverview');
    if(row.actions.includes('history'))add('history','Consultar histórico de liquidações','history');
    if(canOperate&&row.actions.includes('reverse'))add('reverse','Consultar e estornar liquidação','history');
    if(!row.serie_id&&recurrenceId(row))add('recurrence','Consultar recorrência de origem','recurrence');
    if(row.ocorrencias_previstas?.length)add('forecast','Consultar ocorrências previstas','invoiceOverview');
    if(canOperate&&eligible(row))add('settle',income(row)?'Receber':isCard(row)?'Pagar fatura':'Pagar',row.fatura_id?'liquidar_fatura':'liquidar',
      {toolbar:true,shortcut:'Ctrl+Enter',icon:income(row)?<ArrowDownward fontSize="small"/>:<ArrowUpward fontSize="small"/>});
    if(canOperate&&row.actions.includes('edit'))add('edit','Alterar','edit');
    if(canOperate&&row.actions.includes('delete'))add('delete','Excluir definitivamente','delete');
    if(canOperate&&row.actions.includes('invoice'))add('invoice',row.situacao==='Prevista'?'Confirmar valor da fatura':
      row.nao_informado?'Informar valor da fatura':'Alterar valor da fatura','invoice');
    if(canOperate&&row.actions.includes('generate'))add('generate','Gerar ocorrência','generate',{toolbar:true});
    return list;
  }
  function openOrigin(row){
    if(row.previsao_id){
      setBalanceDialog(null);
      navigate('/planejamento/previsoes-financeiras?previsao='+row.plano_id+'&competencia='+row.competencia.slice(0,7));
      return;
    }
    setBalanceDialog(null);
    actions(row).find(action=>action.id==='view')?.run();
  }
  const columns=[
    ...(simulating?[{key:'simulacao',label:'Simular',width:112,minWidth:108,searchable:false,sortable:false,exportable:false,
      groupable:false,filterable:false,copyable:false,
      checkbox:{kind:'selection',isRowVisible:canSimulate,isChecked:(_row,id)=>simulatedIds.has(id),
        rowLabel:row=>'Simular '+row.descricao,onChange:change=>setSimulatedIds(previous=>applyCheckboxSelection(previous,change))}}]:[]),
    ...(write?[{key:'lote',label:'Lote',width:98,minWidth:92,searchable:false,sortable:false,exportable:false,
      groupable:false,filterable:false,copyable:false,
      checkbox:{kind:'selection',isRowVisible:eligible,isRowCheckable:()=>canOperate,isChecked:(_row,id)=>checked.has(id),
        rowLabel:row=>'Selecionar '+row.descricao,
        onChange:change=>setChecked(previous=>applyCheckboxSelection(previous,change))}}]:[]),
    {key:'origem',label:'Tipo',width:150,render:row=>{const Icon=isCard(row)?CreditCardOutlined:income(row)?ArrowDownward:ArrowUpward;
      return <Stack direction="row" alignItems="center" gap={1}><Icon fontSize="small" color={income(row)?'success':'action'}/>{row.origem}</Stack>;}},
    asDate('vencimento','Vencimento',{width:130}),{key:'descricao',label:'Descrição',compact:true,width:255},
    {key:'contraparte',label:'Credor / devedor',width:170},{key:'categorias',label:'Categoria',visible:false},
    {key:'conta',label:'Conta prevista',visible:false},{key:'cartao',label:'Cartão',visible:false},
    asCurrency('valor','Valor original',{visible:false}),asCurrency('baixado','Principal liquidado',{visible:false}),
    asCurrency('saldo','Valor pendente',{width:145,aggregatable:false,accessor:r=>r.saldo_exibido??r.saldo,
      headerTooltip:'Em faturas com situação Prevista, mostra a estimativa do ciclo.'}),asCurrency('valor_estimado','Estimativa adicional',{visible:false}),
    {key:'situacao',label:'Situação',width:190,render:row=><Status label={row.situacao}/>},
    asDate('data_liquidacao','Última liquidação',{visible:false}),asDate('competencia','Competência',{visible:false}),
    {key:'grupo',label:'Agenda de vencimentos',visible:false},
    {key:'atencao',label:'Atenção',width:170,accessor:row=>[row.vencido?(row.vencimento<rawPeriod.de?'Vencido em outro período':'Vencido'):null,
      row.nao_informado&&row.situacao!=='Valor da fatura não informado'?'Valor da fatura não informado':null,
      row.divergente?'Divergência na fatura':null,row.erro_geracao?'Falha na previsão':null,row.estimado?'Valor estimado':null].filter(Boolean).join(' · ')},
  ];
  const insufficient=data?.projecoes_contas?.filter(row=>row.insuficiencia).length??0;
  const alertModes=[['late','Vencidos'],['due','Vencem hoje'],['unknown','Faturas sem valor informado'],['recurring','Ocorrências a gerar'],
    ['unallocated','Sem conta prevista'],['partial','Liquidações parciais'],['inconsistent','Divergências']];
  const dateLabel=dateTypes.find(([id])=>id===filters.data)?.[1]??'Competência';
  return <Page title={title} spacing={2} actions={<MonettaCompetenciaFilter value={competencia} onChange={changeMonth} allowAll={false} minMonth="1001-01" maxMonth="9998-12" label={dateLabel} showLabel={false}/>}>
    <Feedback error={query.error||refsError}/>
    <IndicadoresCentral saldos={data?.saldos} projection={data?.projecao_disponivel} withForecast={data?.projecao_com_previsoes} periodEnd={rawPeriod.ate}
      onOpen={setBalanceDialog} busy={query.loading}/>
    <Stack direction="row" flexWrap="wrap" alignItems="center" justifyContent="space-between" gap={1} sx={{borderBottom:1,borderColor:'divider'}}>
      <Tabs value={projectionOpen?'fluxo':'lancamentos'} onChange={(_,value)=>switchTab(value==='fluxo')}
        variant="scrollable" scrollButtons="auto" aria-label="Seções da Central Financeira" sx={{minWidth:0,maxWidth:'100%',minHeight:40}}>
        <Tab value="lancamentos" id="central-tab-lancamentos" aria-controls="central-painel-lancamentos" label="Lançamentos" sx={{minHeight:40}}/>
        <Tab value="fluxo" id="central-tab-fluxo" aria-controls="central-painel-fluxo" label="Fluxo de caixa projetado" sx={{minHeight:40}}/>
      </Tabs>
      {!projectionOpen&&<Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
        {write&&<FormControlLabel sx={{m:0}} control={<Switch size="small" checked={Boolean(prefs.sequential)} onChange={e=>{
          prefer({sequential:e.target.checked});if(!e.target.checked)setSuggestions(null);
        }}/>} label="Liquidação sequencial"/>}
        <MonettaButton aria-pressed={simulating} disabled={!data||query.loading} onClick={()=>{
          setSimulating(!simulating);setSimulatedIds(new Set());
        }}>{simulating?'Encerrar simulação':'Simular liquidações'}</MonettaButton>
      </Stack>}
    </Stack>
    <Stack role="tabpanel" id="central-painel-lancamentos" aria-labelledby="central-tab-lancamentos" hidden={projectionOpen}
      direction={{xs:'column',lg:'row'}} gap={2}
      sx={{display:projectionOpen?'none':'flex',flex:1,minWidth:0,minHeight:0}}>
      <AgendaTotals {...agendaTotals}
        byCompetency={filters.data==='competencia'} quick={quick} onFilter={selectQuick}/>
      <Stack spacing={2} sx={{flex:1,minWidth:0,minHeight:0}}>
        <Stack direction="row" flexWrap="wrap" gap={1} aria-label="Alertas financeiros">
          {alertModes.map(([mode,label])=>[mode,label,agendaRows.filter(row=>matchQuick(row,mode,hoje)).length]).filter(([, ,count])=>count>0)
            .map(([mode,label,count])=><Chip key={mode} label={`${label} (${count})`} onClick={()=>selectQuick(quick===mode?'':mode)}
              aria-pressed={quick===mode} color={['late','unknown','inconsistent'].includes(mode)?'warning':'default'} variant="outlined"/>)}
          {data?.projecao?.insuficiencias.length>0&&!data.projecao.historico&&<Chip label="Possibilidade de saldo negativo" variant="outlined" color="warning"
            onClick={()=>{setProjectionAccount('');switchTab(true);}}/>}
        </Stack>
        <Box sx={{display:'flex',flexDirection:'column',flex:1,minWidth:0,minHeight:{xs:440,md:460}}}>
          <MonettaGrid gridId="central-financeira" label="Compromissos financeiros" rows={visible} columns={columns} actions={actions}
            searchFields={[{key:'referencia',label:'Referência'},{key:'observacoes',label:'Observações'},{key:'pagamento',label:'Meio previsto'}]}
            loading={query.loading} error={query.error} onRetry={refreshData}
            selectedRowIds={selected} onSelectionChange={setSelected} onFilteredRowsChange={rememberRows}
            focusRequest={nextFocus?.token} focusRowId={nextFocus?.id} revealRowOnFocus recordChange={recordChange}
            pageResetKey={pageResetKey+':'+month+':'+quick} recordActions={{edit:canOperate,delete:canOperate&&data.pode_excluir,defaultAction:'view',preferEdit:true}}
            toolbar={<Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
              <AgendaFilters filters={filters} apply={apply} refs={refs} period={period}/>
              {quickOptions.map(([id,label])=><Chip key={id} label={label} onClick={()=>selectQuick(quick===id?'':id)}
                aria-pressed={quick===id} color={quick===id?'primary':'default'} variant="outlined"/>)}
            </Stack>}
            listActions={filtered=>{
              const ids=new Set(filtered.map(row=>row.id));
              const items=checkedRows.filter(row=>ids.has(row.id));
              const mixed=items.some(row=>row.natureza!==items[0].natureza);
              return [
                {id:'refresh-agenda',label:'Atualizar Central Financeira',onExecute:refreshData},
                ...(data?.projecao_disponivel?[{id:'accountProjection',label:'Projeção por conta financeira',onExecute:()=>setBalanceDialog('contas')}]:[]),
                ...(write?[{id:'settleBatch',label:(income(items[0])?'Receber selecionados':'Pagar selecionados')+(items.length?` (${items.length})`:''),toolbar:true,
                  disabledReason:!canOperate?'Aguarde a consulta.':mixed?'Selecione somente entradas ou somente saídas.':!items.length?'Marque os títulos na coluna Lote.':
                    items.length>100?'Selecione até 100 títulos.':undefined,
                  onExecute:()=>setDialog({type:'liquidar_lote',title:income(items[0])?'Recebimento em lote':'Pagamento em lote',items})}]:[]),
                {id:'favorite',label:'Salvar filtros como favoritos',onExecute:()=>prefer({favorite:{...filters,de:'',ate:''}})},
                ...(prefs.favorite?[{id:'clearFavorite',label:'Remover filtros favoritos',onExecute:()=>prefer({favorite:null})}]:[]),
                {id:'settledPreference',label:prefs.settled?'Abrir Central com pendências':'Exibir liquidados ao abrir',onExecute:()=>prefer({settled:!prefs.settled})},
              ];
            }}/>
          {simulating&&data?.saldos&&!query.loading&&!query.error&&<ResumoSimulacao rows={filteredRows} ids={simulatedIds}
            select={setSimulatedIds} saldo={data.saldos.disponivel_atual}/>}
        </Box>
      </Stack>
    </Stack>
    <Box role="tabpanel" id="central-painel-fluxo" aria-labelledby="central-tab-fluxo" hidden={!projectionOpen}
      sx={{display:projectionOpen?'flex':'none',flex:1,minWidth:0}}>
      {projectionOpen&&<Projection data={projectionQuery.data?.projecao} ready={Boolean(projectionQuery.data)} loading={projectionQuery.loading}
        error={projectionAccount?projectionQuery.error:''} accounts={refs?.contas_financeiras} account={projectionAccount}
        onAccount={setProjectionAccount} minimum={data?.projecoes_contas?.find(row=>row.id===projectionAccount)?.minimo}
        minimums={data?.abaixo_minimo??empty} showMinimums={showMinimums} onShowMinimums={setShowMinimums}
        insufficient={insufficient} onOpenAccountProjection={()=>setBalanceDialog('contas')}/>}
    </Box>
    <Snackbar open={Boolean(notice)} autoHideDuration={5000} anchorOrigin={{vertical:'bottom',horizontal:'right'}}
      onClose={(_,reason)=>{if(reason!=='clickaway')setNotice('');}}>
      <Box><Feedback notice={notice} clear={()=>setNotice('')}/></Box>
    </Snackbar>
    {balanceDialog&&data&&<ComposicaoSaldos key={balanceDialog} mode={balanceDialog} saldos={data.saldos}
      projection={['com-previsoes','receitas-previstas','despesas-previstas'].includes(balanceDialog)?
        data.projecao_com_previsoes:data.projecao_disponivel} accounts={data.projecoes_contas} periodStart={data.de} periodEnd={data.ate} openBalance={setBalanceDialog}
      close={()=>setBalanceDialog(null)} openOrigin={openOrigin}
      openAccount={id=>{setBalanceDialog(null);setProjectionAccount(id);switchTab(true);}}/>}
    {dialog?.type==='invoiceOverview'&&<RecordDialog title={dialog.row.descricao} onClose={()=>setDialog(null)}>
      <Stack spacing={3}><Typography>{dialog.row.situacao} · Vencimento {dateBR(dialog.row.vencimento)}</Typography>
        {dialog.row.ocorrencias_previstas?.length>0&&<MonettaGrid gridId="central-ocorrencias-previstas-fatura" label="Ocorrências previstas da fatura"
          rows={dialog.row.ocorrencias_previstas} fillHeight={false} columns={[{key:'descricao',label:'Descrição'},asDate('competencia','Competência'),asCurrency('valor','Valor previsto')]}
          actions={row=>[{id:'view',label:'Consultar recorrência',run:()=>setDialog({type:'recurrence',row})},
            ...(canOperate&&!row.erro_geracao?[{id:'generate',label:'Gerar ocorrência',run:()=>setDialog({type:'generate',row})}]:[])]}/>}
      </Stack>
    </RecordDialog>}
    {dialog&&dialog.type!=='invoiceOverview'&&<AgendaDialog key={dialog.type+':'+dialog.row?.id} {...{api,dialog,refs,revision,suggestions,write,setDialog}}
      close={()=>setDialog(null)} done={saved}/>}
  </Page>;
}
