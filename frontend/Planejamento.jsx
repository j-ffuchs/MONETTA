import {useMonettaActionState} from './ui/useMonettaActionState.js';
import React,{useEffect,useState} from 'react';
import {Alert,Button,Checkbox,FormControlLabel,LinearProgress,Paper,Stack,Tab,Tabs,TextField,Typography} from '@mui/material';
import {Link,useNavigate,useSearchParams} from 'react-router-dom';
import {MonettaGrid,useMonettaGridChange} from './shared/components/3TonDataGrid/MonettaGrid.jsx';
import {ConfirmDialog,Feedback,FormRow,Page,RecordDialog,DeleteDialog} from './ui/Page.jsx';
import {competencyParams,matchesCompetency,monthSelection,savedCompetencyMessage} from './competencia.js';
import {CompetenciaSavedNotice,MonettaCompetenciaFilter,useCompetencia} from './ui/MonettaCompetenciaFilter.jsx';
import {FilterDialog,useFilters} from './ui/FilterDialog.jsx';
import {MonettaLookup} from './ui/MonettaLookup.jsx';
import {MonettaButton} from './ui/MonettaButton.jsx';
import {Status} from './ui/Status.jsx';
import {formatInvoiceReference} from './invoiceReference.js';
import {Select,dateBR,money,today,tituloPath} from './CamposFinanceiros.jsx';
import {cents,amount as decimalAmount} from './ResumoFaturas.jsx';

const col=(key,label)=>({key,label});
const amount=(key,label)=>({key,label,valueType:'currency'});
const data={key:'data',label:'Data',valueType:'date'};
const status={key:'status',label:'Situação',render:r=><Status label={r.status}/>};
const descricao=col('descricao','Descrição'),conta=col('conta','Conta'),categoria=col('categoria','Categoria');
const consumo=[amount('realizado','Realizado'),amount('compromisso','Comprometido')];
const options=values=>Object.entries(values).map(([id,nome])=>({id,nome}));
const periodicidades={unica:'Única',semanal:'Semanal',quinzenal:'Quinzenal',mensal:'Mensal',bimestral:'Bimestral',
  trimestral:'Trimestral',semestral:'Semestral',anual:'Anual'};
const metodos={media:'Média',mediana:'Mediana',maximo:'Maior valor',ponderada:'Média ponderada'};
const periodCol={key:'periodicidade',label:'Periodicidade',textValue:value=>periodicidades[value]};
const projectionCol={key:'modalidade',label:'Projeção'};
const usageCol={key:'percentual',label:'Consumo (%)',valueType:'number',render:r=>r.percentual==null?'—':
  <Stack gap={1} sx={{width:'100%'}}><Typography variant="body2">{r.percentual}%</Typography>
    <LinearProgress aria-label="Consumo da previsão" variant="determinate" value={Math.min(100,r.percentual)}
      color={r.percentual>100?'error':r.percentual>=100?'warning':r.percentual>=80?'secondary':'success'}/></Stack>};
const sumMoney=(rows,key)=>rows.reduce((total,row)=>total+(cents(row[key])??0n),0n);
function ForecastTrend({rows}){
  const series=new Map();
  for(const row of rows){
    const month=row.competencia.slice(0,7),key=row.natureza+':'+month;
    if(!series.has(key))series.set(key,{natureza:row.natureza,month,rows:[]});
    series.get(key).rows.push(row);
  }
  const values=[...series.values()].sort((a,b)=>a.month.localeCompare(b.month)).map(item=>({...item,
    previsto:sumMoney(item.rows,'estimativa'),realizado:sumMoney(item.rows,'realizado'),
    excedidas:item.rows.filter(row=>Number(row.excedido)>0).length}));
  const max=values.reduce((limit,row)=>[limit,row.previsto,row.realizado].reduce((a,b)=>a>b?a:b),1n);
  return <Stack gap={2} component="section" aria-label="Evolução mensal do previsto e realizado">
    {!values.length&&<Typography color="text.secondary">Nenhuma previsão na seleção.</Typography>}
    {values.map(item=><Paper key={item.natureza+item.month} variant="outlined" sx={{p:3}}>
      <Typography fontWeight={700}>{formatInvoiceReference(item.month)} · {item.natureza}</Typography>
      {[['Previsto',item.previsto,'primary'],['Realizado',item.realizado,'secondary']].map(([label,value,color])=>
        <Stack gap={1} key={label} sx={{my:2}}>
          <Typography variant="body2">{label} {money(decimalAmount(value))}</Typography>
          <LinearProgress aria-label={label} variant="determinate" value={Math.max(0,Number(value*1000n/max)/10)} color={color}/>
        </Stack>)}
      <Typography variant="body2">Desvio realizado {money(decimalAmount(item.realizado-item.previsto))}
        {item.previsto>0n?' · '+(Number((item.realizado-item.previsto)*1000n/item.previsto)/10)+'%':''}
        {' · '}{item.excedidas} de {item.rows.length} previsões excedidas
      </Typography>
    </Paper>)}
  </Stack>;
}
const columns={
  fluxo:[data,amount('livre','Saldo livre'),amount('entradas','Entradas'),amount('saidas','Saídas'),amount('saldo','Consolidado'),
    amount('reserva','Reservado'),amount('imediato','Disponível imediato'),amount('beneficios','Benefícios'),col('alertas','Abaixo do mínimo'),col('origens','Origens')],
  calendario:[{...data,label:'Data no calendário'},{
    key:'competencia',label:'Competência',textValue:value=>formatInvoiceReference(value?.slice(0,7)),
    render:row=>formatInvoiceReference(row.competencia?.slice(0,7))
  },descricao,conta,col('natureza','Origem'),amount('valor','Impacto'),status],
  previsao:[data,descricao,categoria,col('natureza','Natureza'),periodCol,projectionCol,amount('estimativa','Previsto'),
    ...consumo,amount('consumido','Consumido'),amount('complemento','Complemento'),amount('excedido','Excedido'),usageCol,status,
    amount('original','Previsto original'),amount('desvio','Desvio'),col('metodo_label','Método')],
  orcamento:[{...data,label:'Competência'},categoria,descricao,amount('valor','Limite'),...consumo,amount('disponivel','Disponível'),status],
  provisao:[data,descricao,conta,amount('valor','Objetivo'),amount('reservado','Reservado'),amount('aporte','Aporte sugerido'),col('aportes','Aportes restantes'),status,col('documento','Despesa vinculada')],
  avisos:[data,descricao,status,col('natureza','Tipo'),amount('valor','Saldo'),col('leitura','Leitura')]
};
const singular={previsao:'previsão',orcamento:'orçamento',provisao:'provisão'};
const hints={
  previsao:'O complemento considera o consumo e os compromissos da competência.',
  orcamento:'O consumo segue a competência da compra. O pagamento da fatura não consome o limite novamente.',
  provisao:'A reserva virtual reduz o saldo livre até o vencimento. Vincule uma despesa para substituir a saída prevista.',
  calendario:'Agenda dos próximos meses e pendências anteriores. O impacto mostra o sinal de cada movimento.',
  avisos:'Cada título gera um aviso por etapa. Ajuste a antecedência em Alertas financeiros na visão geral.'
};
function Editor({row,info,categories,close,save,busy,error,api}){
  const [v,set]=useState(row),[dirty,mark]=useState(false);
  const [simulation,setSimulation]=useState(null),[simulationError,setSimulationError]=useState('');
  const {busy:checking,begin,end}=useMonettaActionState();
  const budget=v.tipo==='orcamento',prov=v.tipo==='provisao',forecast=v.tipo==='previsao',revision=v.acao==='revisar';
  const reprocess=v.acao==='reprocessar';
  const natureza=v.natureza||'Despesa',period=v.periodicidade||'unica';
  const mode=v.modalidade_editor??(v.cartao_id?'cartao':v.conta_id?'conta':'geral');
  const shortPeriod=['semanal','quinzenal'].includes(period);
  function change(key,value){
    mark(true);
    setSimulation(null);
    setSimulationError('');
    set({...v,[key]:value,...(key==='conta_id'?{documento_id:''}:{}),
      ...(key==='natureza'?{categoria_id:'',cartao_id:'',modalidade_editor:mode==='cartao'?'geral':mode}:{}),
      ...(key==='modalidade_editor'?{conta_id:'',cartao_id:''}:{}),
      ...(key==='periodicidade'&&['semanal','quinzenal'].includes(value)?{distribuicao:'data'}:{})});
  }
  const field=key=>({value:v[key]??'',onChange:e=>change(key,e.target.value)});
  const lookup=key=>({value:v[key]??'',onChange:value=>change(key,value)});
  const currency=(key,label,required=true)=><TextField required={required} label={label+' (R$)'} {...field(key)} type="number" slotProps={{htmlInput:{step:'0.01',min:0}}}/>;
  const margin=<TextField type="number" label="Margem de segurança (%)" {...field('margem')} slotProps={{htmlInput:{min:0,max:100,step:1}}}/>;
  const category=<MonettaLookup entity="categorias" allowCreate allowEdit filters={r=>r.ativo&&r.natureza===natureza}
    required label={forecast?'Categoria':'Categoria de despesa'} options={categories.filter(c=>c.ativo&&c.natureza===natureza)} {...lookup('categoria_id')}/>;
  const account=<MonettaLookup entity="contas_financeiras" allowCreate filters={r=>r.ativo&&r.projetar&&!r.beneficio}
    required label="Conta de projeção" options={(info.contas??[]).filter(a=>a.ativo&&!a.beneficio)} {...lookup('conta_id')}/>;
  const base=cents(v.valor)??0n,marginRate=/^\d{1,3}$/.test(String(v.margem))?BigInt(v.margem):0n;
  const preview=decimalAmount(base+(base*marginRate+50n)/100n);
  function payload(){
    if(!forecast)return v;
    const dias_projetados=typeof v.dias_projetados==='string'?v.dias_projetados.split(',').map(s=>s.trim()):v.dias_projetados;
    return {...v,dias_projetados};
  }
  async function simulate(){
    if(!begin())return;
    setSimulationError('');
    try{setSimulation(await api('financeiro/previsoes/previa','POST',payload()));}
    catch(e){setSimulationError(e.message);}
    finally{end();}
  }
  return <RecordDialog title={reprocess?'Reprocessar competência':(v.id?'Editar ':'Adicionar ')+singular[v.tipo]} onClose={close}
    busy={busy||checking} dirty={dirty} actions={(form,close)=>[
    {action:'save',type:'submit',form,loading:busy,'data-save-shortcut':'save'},
    {action:'cancel',onClick:close},
  ]} shortcuts>
    {(_,formId)=><Stack component="form" id={formId} gap={4} onSubmit={e=>{
      e.preventDefault();
      save(payload());
    }}>
      <Feedback error={error}/>
      {reprocess?<><Typography>{v.descricao} · {formatInvoiceReference(v.competencia.slice(0,7))}</Typography>
        <TextField required multiline label="Motivo da revisão" {...field('motivo')}/></>:
      revision?<><Typography component="h3" variant="subtitle2" fontWeight={700}>{v.descricao} · {formatInvoiceReference(v.competencia.slice(0,7))}</Typography>
        <FormRow>{currency('valor','Novo valor base')}{margin}</FormRow></>:forecast?<>
        <Typography component="h3" variant="subtitle2" fontWeight={700}>Identificação</Typography>
        <TextField required label="Descrição" {...field('descricao')}/>
        <FormRow><Select required label="Natureza" options={options({Despesa:'Despesa',Receita:'Receita'})}
          value={natureza} onChange={e=>change('natureza',e.target.value)}/>{category}</FormRow>
        <FormControlLabel label="Incluir subcategorias no consumo"
          control={<Checkbox checked={Boolean(v.incluir_subcategorias)} onChange={e=>change('incluir_subcategorias',e.target.checked)}/>}/>
        <Typography component="h3" variant="subtitle2" fontWeight={700}>Recorrência</Typography>
        <FormRow>
          <Select required label="Periodicidade" options={options(periodicidades)} value={period} onChange={e=>change('periodicidade',e.target.value)}/>
          <TextField type="date" required label={period==='unica'?'Data projetada':'Início'} {...field('data')} slotProps={{inputLabel:{shrink:true}}}/>
          {period!=='unica'&&<TextField type="date" label="Término" {...field('fim')} slotProps={{inputLabel:{shrink:true},htmlInput:{min:v.data}}}/>}
        </FormRow>
        {!shortPeriod&&<Select required label="Distribuição" options={options({data:'Data cadastrada',inicio:'Início do mês',
          fim:'Final do mês',semanal:'Semanal',uniforme:'Uniforme',personalizada:'Dias personalizados'})}
          value={v.distribuicao||'data'} onChange={e=>change('distribuicao',e.target.value)}/>}
        {v.distribuicao==='personalizada'&&<TextField required label="Dias do mês" helperText="Informe os dias separados por vírgulas."
          {...field('dias_projetados')}/>}
        <Typography component="h3" variant="subtitle2" fontWeight={700}>Estimativa</Typography>
        <FormRow>
          <Select required label="Janela histórica" options={[0,3,6,12].map(id=>({id,nome:id?id+' meses':'Manual'}))} {...field('historico')}/>
          {Number(v.historico)>0&&<Select required label="Método" options={options(metodos)} value={v.metodo||'media'} onChange={e=>change('metodo',e.target.value)}/>}
          {currency('valor',Number(v.historico)?'Referência manual':shortPeriod?'Valor por ocorrência':'Valor base',!Number(v.historico))}
          {Number(v.historico)>0&&margin}
        </FormRow>
        {!Number(v.historico)&&<Stack direction="row" alignItems="center" gap={3} sx={{'& > *':{flex:'1 1 0',minWidth:0}}}>
          {margin}
          <Typography variant="body2" sx={{overflowWrap:'anywhere'}}>
            Valor com margem {money(preview)}{shortPeriod?' por ocorrência':''}
          </Typography>
        </Stack>}
        <Typography component="h3" variant="subtitle2" fontWeight={700}>Projeção financeira</Typography>
        <Select required label="Modalidade" value={mode} onChange={e=>change('modalidade_editor',e.target.value)}
          options={options({geral:'Geral',conta:'Conta financeira',...(natureza==='Despesa'?{cartao:'Cartão de crédito'}:{})})}/>
        {mode==='conta'&&account}
        {mode==='cartao'&&<MonettaLookup entity="cartoes_credito" allowCreate filters={r=>r.ativo} options={info.cards} required label="Cartão" {...lookup('cartao_id')}/>}
        {mode!=='geral'&&<FormControlLabel label="Restringir o consumo ao meio selecionado"
          control={<Checkbox checked={Boolean(v.restringir_consumo)} onChange={e=>change('restringir_consumo',e.target.checked)}/>}/>}
        <TextField label="Observações" multiline {...field('observacoes')}/>
        <MonettaButton action="view" label="Prévia da projeção" onClick={simulate} loading={checking}
          disabled={!v.data||!v.categoria_id||mode==='cartao'&&!v.cartao_id||mode==='conta'&&!v.conta_id}/>
        <Feedback error={simulationError}/>
        {simulation&&<Paper variant="outlined" sx={{p:3}}>
          <Typography fontWeight={700}>{formatInvoiceReference(simulation.competencia.slice(0,7))}</Typography>
          {simulation.historico_insuficiente&&<Typography color="warning.main">Histórico insuficiente para a janela selecionada.</Typography>}
          {simulation.estimativa!=null&&<Typography>Base {money(simulation.valor_base)} · Margem {money(simulation.valor_margem)}
            {' · Total antes do consumo '}{money(simulation.estimativa)}</Typography>}
          {simulation.distribuicao.map(slot=><Typography key={slot.data} variant="body2">
            {dateBR(slot.data)}{slot.vencimento!==slot.data?' · Vencimento '+dateBR(slot.vencimento):''} · {money(slot.valor)}
          </Typography>)}
        </Paper>}
      </>:<>
      <TextField required label="Descrição" {...field('descricao')}/>
      <FormRow>
        {budget?<TextField type="month" required label="Competência" value={v.data.slice(0,7)} onChange={e=>change('data',e.target.value+'-01')}/>:
          <TextField type="date" required label="Data projetada" {...field('data')}/>}
        {!Number(v.historico)&&currency('valor',budget?'Limite':prov?'Objetivo':'Valor estimado')}
        {prov&&currency('reservado','Reserva virtual atual')}
      </FormRow>
      {!prov&&category}
      {!budget&&account}
      {prov&&<MonettaLookup label="Despesa vinculada" options={info.documentos.filter(d=>d.conta_id===v.conta_id)} {...lookup('documento_id')}/>}
      {budget&&<FormRow><TextField required type="number" label="Normal até (%)" {...field('normal')}/>
        <TextField required type="number" label="Crítico a partir de (%)" {...field('critico')}/></FormRow>}
      </>}
    </Stack>}
  </RecordDialog>;
}

function Assistente({api}){
  const [progress,setProgress]=useState(null),[error,fail]=useState('');
  useEffect(()=>{
    let live=true;
    Promise.all(['planejamento','receitas-recorrentes/indicadores','recorrencias/indicadores'].map(path=>api('financeiro/'+path)))
      .then(([info,income,expenses])=>{
        if(!live)return;
        const accounts=info.contas.filter(a=>a.ativo&&!a.beneficio);
        const first=info.fluxo.find(d=>Number(d.livre)<0);
        setProgress([
          accounts.filter(a=>Number(a.minimo)>0).length+' de '+accounts.length+' contas com mínimo acima de zero',
          income.ativas+' receitas ativas',expenses.ativas+' despesas ativas',
          'Limites neste mês · '+info.planos.filter(p=>p.tipo==='orcamento'&&p.data.slice(0,7)===info.inicio.slice(0,7)).length,
          first?'Primeiro déficit em '+dateBR(first.data):'Sem déficit no horizonte projetado'
        ]);
      }).catch(e=>{if(live)fail(e.message);});
    return ()=>{live=false;};
  },[api]);
  const steps=[
    ['Contas e saldo mínimo','Informe o saldo inicial e o mínimo de cada conta financeira.','/cadastros/contas-financeiras'],
    ['Receitas recorrentes','Cadastre salários, benefícios e outras entradas periódicas.','/movimentacoes/receitas-recorrentes'],
    ['Despesas recorrentes','Registre os compromissos fixos e confira os vencimentos.','/movimentacoes/despesas-recorrentes'],
    ['Orçamento mensal','Defina limites por categoria e as faixas de atenção.','/planejamento/orcamento-mensal'],
    ['Fluxo de caixa','Confira o saldo livre diário e as contas abaixo do mínimo.','/planejamento/fluxo-caixa']
  ];
  return <Page title="Assistente de planejamento">
    <Feedback error={error}/>
    {!progress&&!error&&<Typography role="status">Conferindo o planejamento…</Typography>}
    {steps.map(([label,text,path],i)=>
    <Paper key={path} variant="outlined" sx={{p:4}}>
      <Typography variant="h2">{i+1}. {label}</Typography><Typography color="text.secondary" sx={{my:2}}>{text}</Typography>
      {progress&&<Typography variant="body2" fontWeight={700}>{progress[i]}</Typography>}
      <Button component={Link} to={path}>Abrir {label.toLowerCase()}</Button>
    </Paper>)}</Page>;
}

export function Planejamento(props){
  return props.tipo==='assistente'?<Assistente api={props.api}/>:<Lista {...props}/>;
}
const consumptionColumns=[data,descricao,col('origem','Origem'),categoria,col('competencia','Competência'),
  amount('valor','Valor rateado'),amount('considerado','Valor considerado'),conta,status];
function ForecastDetail({detail,api,info,close}){
  const {row,history}=detail;
  const navigate=useNavigate();
  const [events,setEvents]=useState([]),[error,setError]=useState(''),[busy,load]=useState(history);
  useEffect(()=>{
    if(!history)return;
    let alive=true;
    api('financeiro/previsoes/'+(row.plano_id??row.id)+'/historico').then(data=>{if(alive)setEvents(data);})
      .catch(e=>{if(alive)setError(e.message);}).finally(()=>{if(alive)load(false);});
    return ()=>{alive=false;};
  },[api,row,history]);
  const breakdown=(row.itens_consumo??[]).map((item,index)=>({...item,id:item.id+'-'+index,categoria:item.categoria??row.categoria,
    origem:item.fatura_id?'Fatura':item.documento_id?'Lançamento':'Recorrência',
    conta:item.cartao_id?info.cards.find(c=>c.id===item.cartao_id)?.nome:info.contas.find(c=>c.id===item.conta_id)?.nome,
    status:item.previsto?'Comprometido':'Reconhecido'}));
  return <RecordDialog title={(history?'Histórico':'Consumo')+' · '+row.descricao} onClose={close}>
    {()=>history?<Stack gap={2}>
      <Feedback error={error}/>
      {busy&&<Typography role="status">Carregando histórico…</Typography>}
      {!busy&&!error&&!events.length&&<Typography>Nenhuma alteração registrada.</Typography>}
      {events.map(event=><Paper key={event.id} variant="outlined" sx={{p:3}}>
        <Typography fontWeight={700}>{event.detalhes?.acao??(event.detalhes?.anterior?'Alteração':'Criação')}</Typography>
        <Typography variant="body2">{event.usuario} · {new Date(event.instante).toLocaleString('pt-BR')}</Typography>
        {event.detalhes?.motivo&&<Typography variant="body2">{event.detalhes.motivo}</Typography>}
        {event.detalhes?.novo?.valor!=null&&<Typography variant="body2">
          {event.detalhes.anterior?.valor!=null?money(event.detalhes.anterior.valor)+' → ':''}{money(event.detalhes.novo.valor)}
        </Typography>}
        {event.detalhes?.novo?.margem!=null&&<Typography variant="body2">
          Margem {event.detalhes.anterior?.margem!=null?event.detalhes.anterior.margem+'% → ':''}{event.detalhes.novo.margem}%
        </Typography>}
        {event.detalhes?.novo?.metodo&&<Typography variant="body2">
          Método {event.detalhes.anterior?.metodo?metodos[event.detalhes.anterior.metodo]+' → ':''}
          {event.detalhes.novo.historico?metodos[event.detalhes.novo.metodo]:'Manual'}
        </Typography>}
      </Paper>)}
    </Stack>:<Stack gap={3}>
      <Typography>{row.valor_base==null?'Estimativa indisponível':
        'Base '+money(row.valor_base)+' · Margem '+money(row.valor_margem)+' · Projetado '+money(row.estimativa)}</Typography>
      {row.historico_insuficiente&&<Alert severity="warning">Histórico insuficiente para a janela selecionada.</Alert>}
      {(row.abaixo_media||row.aumento_consumo)&&<Alert severity="info">
        A média dos últimos seis meses completos foi de {money(row.media_seis_meses)}.
        {row.abaixo_media?' A previsão é pelo menos 20% menor que essa referência.':''}
        {row.aumento_consumo?' O realizado está mais de 20% acima da média.':''}
      </Alert>}
      {!!row.memoria?.length&&<Stack direction="row" sx={{flexWrap:'wrap'}} gap={2}>
        {row.memoria.map(item=><Typography key={item.mes} variant="body2">
          {formatInvoiceReference(item.mes)} · {item.valor==null?'Sem histórico':item.com_movimento?money(item.valor):'Sem movimento'}
        </Typography>)}
      </Stack>}
      <MonettaGrid gridId="previsoes-consumo" label="Movimentações consideradas" rows={breakdown} fillHeight={false}
        actions={item=>item.documento_id||item.fatura_id?[{id:'view',label:'Consultar origem',run:()=>{
          const path=item.fatura_id?'/movimentacoes/faturas-cartoes?fatura='+item.fatura_id:
            '/movimentacoes/'+(item.natureza==='Receita'?'receitas':'despesas')+'?documento='+item.documento_id;
          navigate(path);
        }}]:[]} columns={consumptionColumns} searchFields={consumptionColumns}/>
    </Stack>}
  </RecordDialog>;
}

function Lista({api,user,tipo,title}){
  const navigate=useNavigate();
  const [route,setRoute]=useSearchParams();
  const [info,set]=useState(null),[loading,load]=useState(true),[error,fail]=useState(''),[revision,refresh]=useState(0);
  const [edit,open]=useState(null),[issue,warn]=useState(''),[notice,notify]=useState('');
  const [tab,setTab]=useState(0),[detail,setDetail]=useState(null);
  const {filters,applyFilters,pageResetKey}=useFilters();
  const budget=tipo==='orcamento',agenda=tipo==='calendario',forecast=tipo==='previsao';
  const agendaCompetency=agenda&&info?.calendario_competencia;
  const [competencia,setCompetencia]=useCompetencia(user,'planejamento-'+tipo,forecast?route.get('competencia'):undefined);
  const competencyRange=competencia.mode==='range'?{de:competencia.from,ate:competencia.until}:{};
  function apply(values){
    if(agendaCompetency){
      const {competenciaInicio,competenciaFim,...business}=values;
      applyFilters(business);
      if(competenciaInicio||competenciaFim)setCompetencia({...monthSelection(competencia.month),mode:'range',from:competenciaInicio,until:competenciaFim});
      else if(competencia.mode==='range')setCompetencia(monthSelection(competencia.month));
      return;
    }
    if(!budget&&!forecast){applyFilters(values);return;}
    const {de,ate,...business}=values;
    if(forecast)applyFilters(business);
    if(de||ate)setCompetencia({...monthSelection(competencia.month),mode:'range',from:de,until:ate});
    else if(competencia.mode==='range')setCompetencia(monthSelection(competencia.month));
  }
  const write=!!singular[tipo]&&user.perfil!=='Consulta',flow=tipo==='fluxo',alerts=tipo==='avisos';
  const query=new URLSearchParams(budget?competencyParams(competencia):{conta:filters.conta||'',cenario:filters.cenario||'100',
    ...((agenda||forecast)&&competencyParams(competencia)),...(forecast?{previsoes:'1'}:{})}).toString();
  const path=budget?'financeiro/orcamentos':'financeiro/planejamento';
  useEffect(()=>{
    let live=true;
    load(true);fail('');
    const request=alerts?api('financeiro/notificacoes').then(avisos=>({avisos})):
      Promise.all([api(path+(query?'?'+query:'')),write||forecast?api('cadastros/categorias/opcoes'):[],
        forecast?api('cadastros/cartoes_credito/opcoes'):[]])
        .then(([response,categories,cards])=>({...(budget?{planos:response}:response),categories,cards}));
    request.then(value=>{if(live)set(value);}).catch(e=>{if(live){fail(e.message);set(null);}})
      .finally(()=>{if(live)load(false);});
    return ()=>{live=false;};
  },[api,path,query,revision,alerts,budget,forecast,write]);
  function start(row){warn('');open({...row,chave:crypto.randomUUID()});}
  const {busy,begin,end}=useMonettaActionState();
  const [recordChange,reportChange]=useMonettaGridChange();
  async function save(row){
    if(!begin())return;warn('');
    try{
      if(alerts)await api('financeiro/notificacoes','PUT',row);
      else {
        const result=await api('financeiro/planejar','POST',row);
        reportChange(row.excluir?'delete':row.id?'edit':'insert',row.id??result?.id);
      }
      const message=alerts?'Notificação lida.':row.excluir?(forecast?'Previsão cancelada.':'Registro excluído.'):'Planejamento salvo.';
      open(null);notify((budget||forecast)&&!row.excluir?<CompetenciaSavedNotice
        message={savedCompetencyMessage(message,row.data,competencia)} day={row.data} value={competencia}
        onChange={next=>{setCompetencia(next);notify(message);}}/>:message);
      load(true);refresh(n=>n+1);
    }catch(e){if(alerts||!edit)fail(e.message);else warn(e.message);}
    finally{end();}
  }
  const rules=forecast&&tab===1;
  const source=alerts?info?.avisos.map(r=>({...r,leitura:r.lido?'Lida':'Nova'})):flow?info?.fluxo:agenda?info?.calendario:
    rules?info?.regras_previsao?.filter(p=>p.periodicidade!=='unica'):info?.planos.filter(p=>p.tipo===tipo);
  const rows=(source||[]).filter(r=>(!(budget||forecast&&!rules)||matchesCompetency(r.data,competencia))&&
    (!filters.de||r.data>=filters.de)&&(!filters.ate||r.data<=filters.ate)&&
    (!filters.natureza||r.natureza===filters.natureza)&&(!filters.categoria_id||r.categoria_id===filters.categoria_id)&&
    (!filters.situacao||(rules?r.situacao:r.status)===filters.situacao)&&(!filters.contaPrevisao||r.conta_id===filters.contaPrevisao))
    .map(r=>forecast?{...r,status:rules?r.situacao:r.status,modalidade:r.cartao||r.conta||'Geral',
      metodo_label:r.historico?metodos[r.metodo]+' · '+r.historico+' meses':'Manual'}:r);
  const focused=forecast&&route.has('previsao')?rows.find(row=>row.plano_id===route.get('previsao')):null;
  const deficit=flow&&rows.find(r=>Number(r.livre)<0);
  const min=flow&&rows.reduce((a,r)=>!a||Number(r.livre)<Number(a.livre)?r:a,null);
  function actions(row){
    if(forecast){
      const rule=info.regras_previsao?.find(r=>r.id===(row.plano_id??row.id))??row;
      const active=['Ativa','Pausada'].includes(rule.situacao);
      const command=acao=>save({...rule,acao,competencia:row.competencia,chave:crypto.randomUUID()});
      return [
        ...(!rules?[{id:'view',label:'Consultar consumo',run:()=>setDetail({row})}]:[]),
        {id:'history',label:'Consultar histórico',run:()=>setDetail({row,history:true})},
        ...(write&&active&&!row.fechada?[{id:'edit',label:'Editar regra',run:()=>start(rule)},
          ...(!rules&&rule.periodicidade!=='unica'?[{id:'occurrence',label:'Revisar esta ocorrência',
            run:()=>start({...rule,competencia:row.competencia,acao:'revisar',valor:row.valor_base??rule.valor})},
          ...(row.data.slice(0,7)>rule.data.slice(0,7)&&row.data>=info.inicio?[{id:'future',label:'Alterar esta e futuras',
            run:()=>start({...rule,data:row.data,alcance:'futuras'})}]:[])]:[]),
          {id:'delete',label:'Cancelar previsão',run:()=>start({...rule,excluir:true})}]:[]),
        ...(write?[{id:'duplicate',label:'Duplicar',run:()=>start({...rule,id:null,data:today(),fim:'',descricao:rule.descricao+' (cópia)'})}]:[]),
        ...(write&&rules&&active?[{id:'pause',label:rule.situacao==='Ativa'?'Pausar':'Reativar',
          run:()=>command(rule.situacao==='Ativa'?'pausar':'reativar')},
        {id:'finish',label:'Encerrar regra',run:()=>start({...rule,acao:'encerrar',excluir:true})}]:[]),
        ...(write&&!rules&&!row.fechada&&row.status==='Encerrada'?[{id:'close',label:'Registrar encerramento da competência',run:()=>command('fechar')}]:[]),
        ...(write&&!rules&&row.fechada?[{id:'reprocess',label:'Reprocessar competência',
          run:()=>start({...rule,acao:'reprocessar',competencia:row.competencia})}]:[]),
      ];
    }
    if(write)return [{id:'edit',label:'Editar',run:()=>start(row)},{id:'delete',label:'Excluir',run:()=>start({...row,excluir:true})}];
    if(alerts||agenda&&/^(parcela|fatura)-/.test(row.id))return [
      {id:'view',label:row.id.startsWith('decision-')?(row.status==='Reflexão concluída'?'/planejamento/lista-desejos':'/planejamento/historico-decisoes'):
        row.id.startsWith('fatura-')?'Consultar fatura':'Consultar título',run:()=>navigate(
        row.id.startsWith('fatura-')?'/movimentacoes/faturas-cartoes?fatura='+row.id.slice(7):tituloPath(row))},
      ...(alerts&&!row.lido?[{label:'Marcar como lida',run:()=>save(row)}]:[])];
    return [];
  }
  const competencyFields=agendaCompetency?{competenciaInicio:competencyRange.de,competenciaFim:competencyRange.ate}:{};
  const dialogValues=budget?competencyRange:{...filters,...(forecast?competencyRange:competencyFields)};
  const toolbar=<FilterDialog values={dialogValues} defaults={budget?competencyRange:competencyFields} onApply={apply}
    validate={v=>v.de&&v.ate&&v.de>v.ate?(agenda?'Confira o período das datas da agenda.':'Confira o período.'):
      v.competenciaInicio&&v.competenciaFim&&v.competenciaInicio>v.competenciaFim?'Confira o período de competência.':''}>
    {(draft,change)=><>
      {agendaCompetency&&<FormRow>{['competenciaInicio','competenciaFim'].map((key,i)=>
        <TextField key={key} type="date" label={i?'Competência até':'Competência de'} slotProps={{inputLabel:{shrink:true}}}
          value={draft[key]||''} onChange={e=>change(key,e.target.value)}/>)}</FormRow>}
      <FormRow>{['de','ate'].map((key,i)=><TextField key={key} type="date" label={agenda?(i?'Data da agenda até':'Data da agenda de'):(i?'Até':'De')} slotProps={{inputLabel:{shrink:true}}}
        value={draft[key]||''} onChange={e=>change(key,e.target.value)}/>)}</FormRow>
      {(flow||agenda)&&<MonettaLookup entity="contas_financeiras" allowCreate filters={row=>row.projetar} label="Conta financeira" options={info?.contas||[]} value={draft.conta||''} onChange={id=>change('conta',id)}/>}
      {forecast&&<FormRow><Select label="Natureza" value={draft.natureza||''} emptyLabel="Todas"
        options={options({Despesa:'Despesa',Receita:'Receita'})} onChange={e=>change('natureza',e.target.value)}/>
        <MonettaLookup entity="categorias" label="Categoria" options={info?.categories??[]}
          value={draft.categoria_id||''} onChange={id=>change('categoria_id',id)}/></FormRow>}
      {forecast&&<FormRow><Select label="Situação" emptyLabel="Todas" value={draft.situacao||''}
        onChange={e=>change('situacao',e.target.value)} options={(rules?['Ativa','Pausada','Encerrada','Cancelada']:
          ['Não iniciada','Parcialmente consumida','Integralmente consumida','Excedida','Encerrada','Sem histórico']).map(id=>({id,nome:id}))}/>
        <MonettaLookup entity="contas_financeiras" label="Conta de projeção" options={info?.contas??[]}
          value={draft.contaPrevisao||''} onChange={id=>change('contaPrevisao',id)}/></FormRow>}
      {(flow||agenda||tipo==='previsao')&&<Select label="Cenário de despesas variáveis" emptyLabel="Realista" value={draft.cenario||''}
        onChange={e=>change('cenario',e.target.value)} options={[{id:90,nome:'Otimista (−10%)'},{id:110,nome:'Conservador (+10%)'}]}/>}
    </>}
  </FilterDialog>;
  return <Page title={title} actions={(budget||agendaCompetency||forecast&&!rules)&&<MonettaCompetenciaFilter value={competencia} onChange={setCompetencia}/>}>
    <Feedback notice={notice} clear={()=>notify('')}/>
    {agenda&&info&&!agendaCompetency&&<Alert severity="info">O filtro de competência requer a atualização da API do Monetta.</Alert>}
    {flow?<Stack gap={2}>
      <Typography color="text.secondary">Base no razão de hoje. {info&&<>Projeção até {dateBR(info.fim)}. </>} Atrasados são projetados para hoje. Benefícios ficam separados.</Typography>
      {min&&<Alert severity={deficit?'warning':'info'}>Menor saldo livre de {money(min.livre)} em {dateBR(min.data)}. {deficit?'Primeiro déficit em '+dateBR(deficit.data)+' de '+money(deficit.livre)+'.':'Sem déficit no período.'}</Alert>}
    </Stack>:<Typography color="text.secondary">{hints[tipo]}</Typography>}
    {forecast&&<Tabs value={tab} onChange={(_,value)=>setTab(value)} variant="scrollable" aria-label="Previsões financeiras">
      <Tab label="Previsões por competência"/><Tab label="Previsões recorrentes"/><Tab label="Previsto versus realizado"/>
    </Tabs>}
    {forecast&&tab===2&&<ForecastTrend rows={rows}/>}
    {forecast&&!rules&&rows.some(r=>r.sobreposicao||r.historico_insuficiente||r.abaixo_media||r.aumento_consumo||Number(r.percentual)>=80)&&
      <Alert severity="warning">{[
        rows.some(r=>r.sobreposicao)&&'Há previsões sobrepostas na seleção.',
        rows.some(r=>r.historico_insuficiente)&&'Há estimativas com histórico insuficiente.',
        rows.some(r=>r.abaixo_media)&&'Há estimativas abaixo da média histórica.',
        rows.some(r=>r.aumento_consumo)&&'Há categorias com aumento de consumo.',
        rows.some(r=>Number(r.percentual)>=80)&&'Há previsões próximas do total ou excedidas.'
      ].filter(Boolean).join(' ')}</Alert>}
    {forecast&&!rules&&info?.faturas_incompletas?.some(r=>matchesCompetency(r.competencia,competencia))&&
      <Alert severity="warning" action={<Button component={Link} to="/movimentacoes/faturas-cartoes">Abrir faturas</Button>}>
        O consumo pode estar incompleto. Há complementos de fatura sem classificação gerencial suficiente.
      </Alert>}
    {forecast&&!rules&&info?.recorrencias_variaveis?.length>0&&matchesCompetency(info.inicio,competencia)&&
      <Alert severity="info" action={<Button component={Link} to="/movimentacoes/despesas-recorrentes">Ver recorrências</Button>}>
        Recorrências com valores variáveis e sem previsão elegível neste mês · {info.recorrencias_variaveis.map(r=>r.descricao).join(', ')}
      </Alert>}
    {forecast&&!rules&&info?.fluxo.some(r=>Number(r.livre)<0)&&<Alert severity="warning"
      action={<Button component={Link} to="/planejamento/fluxo-caixa">Ver fluxo</Button>}>
      Há risco de saldo livre negativo no horizonte projetado.
    </Alert>}
    {forecast&&!rules&&['Despesa','Receita'].map(natureza=>{
      const selected=rows.filter(row=>row.natureza===natureza);
      if(!selected.length)return null;
      const sum=key=>sumMoney(selected,key);
      return <Paper key={natureza} variant="outlined" sx={{p:3}}><Typography fontWeight={700}>{natureza}</Typography>
        <Stack direction="row" gap={3} sx={{flexWrap:'wrap'}}>
          {[['Previsto','estimativa'],['Realizado','realizado'],['Comprometido','compromisso'],['Consumido','consumido'],
            ['Complemento','complemento'],['Excedido','excedido']].map(([label,key])=>
              <Typography key={key} variant="body2">{label} {money(decimalAmount(sum(key)))}</Typography>)}
          {sum('estimativa')>0n&&<Typography variant="body2">Consumo {Number(sum('consumido')*1000n/sum('estimativa'))/10}%</Typography>}
        </Stack>
      </Paper>;
    })}
    <MonettaGrid gridId={'planejamento-'+tipo+(rules?'-regras':'')} label={title} rows={rows}
      columns={rules?[descricao,categoria,data,periodCol,projectionCol,col('natureza','Natureza'),status]:columns[tipo]}
      searchFields={rules?[descricao,categoria,data,periodCol,projectionCol,col('natureza','Natureza'),status]:columns[tipo]}
      onAdd={write&&info?()=>start({tipo,data:tipo==='orcamento'?today().slice(0,7)+'-01':today(),historico:0,reservado:'0',normal:70,critico:90,
        ...(forecast?{periodicidade:rules?'mensal':'unica',margem:0}:{})}):undefined}
      recordChange={recordChange} recordActions={{addLabel:'Adicionar '+singular[tipo],edit:write,delete:write,
        defaultAction:agenda||alerts?'view':undefined}}
      emptyMessage={budget?'Nenhum orçamento no período consultado.':agendaCompetency?'Nenhum registro da agenda no período consultado.':undefined}
      toolbarBeforeRefresh={budget||agenda||forecast} toolbar={toolbar} loading={loading} error={error} pageResetKey={pageResetKey+':'+query} onRefresh={()=>refresh(n=>n+1)}
      actions={write||agenda||alerts||forecast?actions:undefined}/>
    {edit&&(edit.excluir?(forecast?<ConfirmDialog title={edit.acao?'Encerrar previsão':'Cancelar previsão'}
      label={edit.acao?'Encerrar previsão':'Cancelar previsão'} destructive busy={busy} error={issue}
      onCancel={()=>open(null)} onConfirm={()=>save(edit.acao?{...edit,excluir:false}:edit)}>
        <Typography>{edit.descricao}. As projeções futuras serão retiradas e o histórico será preservado.</Typography>
      </ConfirmDialog>:<DeleteDialog record={edit.descricao} description="O lançamento financeiro original será preservado."
        busy={busy} error={issue} onCancel={()=>open(null)} onConfirm={()=>save(edit)}/>):
      <Editor row={edit} info={info} categories={info.categories} close={()=>open(null)} save={save} busy={busy} error={issue} api={api}/>)}
    {(detail||focused)&&<ForecastDetail detail={detail??{row:focused}} info={info} api={api} close={()=>{
      setDetail(null);
      if(focused)setRoute({}, {replace:true});
    }}/>}
  </Page>;
}


