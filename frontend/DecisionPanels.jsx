import React,{useEffect,useState} from 'react';
import {Accordion,AccordionDetails,AccordionSummary,Alert,Box,Checkbox,FormControlLabel,LinearProgress,Stack,TextField,Typography} from '@mui/material';
import {ExpandMore} from '@mui/icons-material';
import {Link} from 'react-router-dom';
import {FormRow,Feedback,Page} from './ui/Page.jsx';
import {MonettaLookup} from './ui/MonettaLookup.jsx';
import {MonettaButton} from './ui/MonettaButton.jsx';
import {MonettaActionBar} from './ui/MonettaActionBar.jsx';
import {useEditorProtection} from './ui/editorProtection.js';
import {useMonettaActionState} from './ui/useMonettaActionState.js';
import {MonettaGrid} from './shared/components/3TonDataGrid/MonettaGrid.jsx';
import {dateBR,money,Select,today} from './CamposFinanceiros.jsx';

export const choices=values=>values.map(value=>Array.isArray(value)?{id:value[0],nome:value[1]}:{id:value,nome:String(value)});
export const necessities=choices(['Essencial','Necessária','Planejada','Desejo pessoal','Supérflua','Emergencial']);
const ranges=choices([[30,'30 dias'],[60,'60 dias'],[90,'90 dias'],[180,'180 dias'],[365,'12 meses'],[730,'24 meses']]);
const preferences=choices([['equilibrio','Equilíbrio financeiro'],['custo','Menor custo total'],['parcela','Menor parcela'],
  ['prazo','Menor prazo'],['liquidez','Preservar liquidez']]);
const stressTypes=choices([['despesa','Despesa inesperada'],['renda','Redução de renda'],['atraso','Atraso de recebimentos'],['recorrentes','Aumento de despesas recorrentes']]);
const numeric=(label,value,onChange,{min=0,max,step='0.01',required=false}={})=>
  <TextField type="number" label={label} value={value??''} onChange={e=>onChange(e.target.value)} required={required}
    slotProps={{htmlInput:{min,max,step}}}/>;

export function Details({title,children}){
  return <Accordion disableGutters variant="outlined">
    <AccordionSummary expandIcon={<ExpandMore/>}><Typography>{title}</Typography></AccordionSummary>
    <AccordionDetails><Stack gap={3}>{children}</Stack></AccordionDetails>
  </Accordion>;
}

export function DecisionSettings({values={},onChange,accounts}){
  const set=(k,v)=>onChange({...values,[k]:v});
  return <Stack gap={3}>
    <FormRow>
      <Select label="Horizonte" value={values.horizonte??365} onChange={e=>set('horizonte',e.target.value)} options={ranges}/>
      <Select label="Preferência de pagamento" value={values.preferencia??'equilibrio'} onChange={e=>set('preferencia',e.target.value)} options={preferences}/>
      {numeric('Reserva mínima (R$)',values.reserva??'0',v=>set('reserva',v))}
      {numeric('Margem de segurança (R$)',values.margem??'0',v=>set('margem',v))}
      {numeric('Reflexão padrão (dias)',values.reflexao_padrao??0,v=>set('reflexao_padrao',v),{max:366,step:1})}
      {numeric('Imprevisto padrão (R$)',values.imprevisto_padrao??'500',v=>set('imprevisto_padrao',v))}
      {numeric('Máximo de parcelas nas alternativas',values.max_parcelas??12,v=>set('max_parcelas',v),{min:1,max:120,step:1})}
      {numeric('Alerta de comprometimento (%)',values.alerta??100,v=>set('alerta',v),{min:1,max:1000,step:1})}
      {numeric('Objetivo de comprometimento (%)',values.comprometimento??100,v=>set('comprometimento',v),{min:1,max:1000,step:1})}
      {numeric('Utilização desejada do cartão (%)',values.utilizacao??100,v=>set('utilizacao',v),{min:1,max:100,step:1})}
    </FormRow>
    <MonettaLookup entity="contas_financeiras" label="Contas protegidas" multiple value={values.protegidas??[]} options={accounts}
      onChange={v=>set('protegidas',v)}/>
    <FormControlLabel label="Considerar receitas estimadas" control={<Checkbox checked={values.incluir_incertas??false}
      onChange={e=>set('incluir_incertas',e.target.checked)}/>}/>
    <FormControlLabel label="Avisar quando terminar a reflexão" control={<Checkbox checked={values.alertar_reflexao??false}
      onChange={e=>set('alertar_reflexao',e.target.checked)}/>}/>
    <FormControlLabel label="Avisar na data sugerida para reavaliação" control={<Checkbox checked={values.alertar_data??false}
      onChange={e=>set('alertar_data',e.target.checked)}/>}/>
  </Stack>;
}

export function StressFields({events=[],onChange,defaultValue='500'}){
  const add=valor=>onChange([...events,{id:crypto.randomUUID(),tipo:'despesa',data:today(),valor,duracao:30,percentual:10,dias:7}]);
  function update(i,k,v){onChange(events.map((event,index)=>index===i?{...event,[k]:v}:event));}
  return <Details title="Teste de imprevistos">
    <Stack direction="row" gap={1} flexWrap="wrap">{[...new Set([defaultValue.replace(/\.00$/,''),'500','1000','2000',''])].map(v=><MonettaButton key={v} action="add"
      label={v?money(v):'Evento personalizado'} disabled={events.length>=8} onClick={()=>add(v)}/>)}</Stack>
    {events.map((event,i)=><Stack key={event.id??i} gap={2}>
      <FormRow>
        <Select label="Imprevisto" required options={stressTypes} value={event.tipo} onChange={e=>update(i,'tipo',e.target.value)}/>
        <TextField label="Data do imprevisto" required type="date" value={event.data} onChange={e=>update(i,'data',e.target.value)} slotProps={{inputLabel:{shrink:true}}}/>
        {event.tipo==='despesa'?numeric('Despesa (R$)',event.valor,v=>update(i,'valor',v),{required:true,min:'0.01'}):<>
          {numeric('Duração (dias)',event.duracao,v=>update(i,'duracao',v),{required:true,min:1,max:730,step:1})}
          {event.tipo==='atraso'?numeric('Dias de atraso',event.dias,v=>update(i,'dias',v),{required:true,min:1,max:365,step:1}):
            numeric('Variação (%)',event.percentual,v=>update(i,'percentual',v),{required:true,min:1,max:100,step:1})}
        </>}
      </FormRow>
      <MonettaActionBar actions={[{action:'cancel',label:'Remover imprevisto',onClick:()=>onChange(events.filter((_,n)=>n!==i))}]}/>
    </Stack>)}
  </Details>;
}

const powerColumns=[
  {key:'nome',label:'Conta ou cartão'},{key:'data',label:'Data da compra',valueType:'date'},
  {key:'saldo',label:'Saldo atual',valueType:'currency'},{key:'limite',label:'Limite de crédito',valueType:'currency'},
  {key:'maximo',label:'Capacidade real',valueType:'currency'},{key:'parcelas',label:'Parcelas',valueType:'number'},
  {key:'parcela_maxima',label:'Maior parcela',valueType:'currency'},{key:'horizonte',label:'Projetado até',valueType:'date'},
  {key:'motivos',label:'Ressalvas',render:row=>row.motivos.join(' ')}
];

export function DecisionPower({api,title}){
  const [result,setResult]=useState(null),[error,setError]=useState('');
  const {busy,begin,end}=useMonettaActionState();
  async function calculate(){
    if(!begin())return;
    setError('');
    try{setResult(await api('financeiro/decision/poder-de-compra','POST',{}));}
    catch(e){setError(e.message);}finally{end();}
  }
  return <Page title={title} actions={<MonettaButton action="view" label="Calcular capacidade" loading={busy} onClick={calculate}/>}>
    <Typography color="text.secondary">A capacidade à vista considera as obrigações e reservas da conta. No cartão, o cálculo usa prestações sem juros e as preferências do seu perfil.</Typography>
    <Feedback error={error}/>
    {result?.motivos&&<Alert severity="info">{result.motivos.join(' ')}</Alert>}
    <MonettaGrid gridId="decision-poder-compra" label="Capacidade por conta e cartão" loading={busy}
      rows={result?.capacidade??[]} columns={powerColumns} searchFields={powerColumns}/>
  </Page>;
}


const preferencesPath='financeiro/decision/configuracao';
const preferencesUnavailable='As preferências do Monetta Decision exigem uma versão mais recente da API.';

export function DecisionPreferences({api,title}){
  const [values,setValues]=useState(null),[accounts,setAccounts]=useState([]),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [load,setLoad]=useState({status:'loading'}),[revision,refresh]=useState(0);
  const [dirty,setDirty]=useState(false);
  const {busy,begin,end}=useMonettaActionState();
  useEditorProtection({dirty,busy});
  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    async function loadPreferences(){
      setLoad({status:'loading'});
      let settings;
      try{
        settings=await api(preferencesPath,'GET',undefined,{signal});
      }catch(e){
        if(!signal.aborted)setLoad(e.status===404?{status:'unsupported'}:{status:'error',message:e.message});
        return;
      }
      try{
        const plan=await api('financeiro/planejamento','GET',undefined,{signal});
        if(signal.aborted)return;
        setAccounts(plan.contas.filter(a=>a.ativo&&!a.beneficio));
        setValues(settings);
        setLoad({status:'ready'});
      }catch(e){
        if(!signal.aborted)setLoad({status:'error',message:e.message});
      }
    }
    void loadPreferences();
    return ()=>controller.abort();
  },[api,revision]);
  async function save(e){
    e.preventDefault();
    if(!begin())return;
    setNotice('');setError('');
    try{setValues(await api(preferencesPath,'PUT',values));setDirty(false);setNotice('Preferências salvas.');}
    catch(e){setError(e.status===404?preferencesUnavailable:e.message);}finally{end();}
  }
  const retry=load.status==='unsupported'||load.status==='error';
  return <Page title={title}>
    {load.status==='loading'&&<LinearProgress aria-label="Carregando preferências"/>}
    {load.status==='unsupported'&&<Alert severity="info">{preferencesUnavailable} O simulador básico está disponível.</Alert>}
    <Feedback error={load.status==='error'?'Falha ao carregar as preferências. '+load.message:error}
      notice={notice} clear={()=>setNotice('')}/>
    {retry&&<MonettaActionBar actions={[
      {action:'custom',label:'Tentar novamente',onClick:()=>refresh(value=>value+1)},
      {action:'back',label:'Ir ao Simulador de compras',component:Link,to:'/planejamento/simulador-compras'}
    ]}/>}
    {load.status==='ready'&&<Stack component="form" gap={3} onSubmit={save}>
      <DecisionSettings values={values} onChange={v=>{setDirty(true);setValues(v);}} accounts={accounts}/>
      <MonettaActionBar actions={[{action:'save',type:'submit',loading:busy}]}/>
    </Stack>}
  </Page>;
}


const graphMetrics=choices([['saldo','Saldo no fechamento do mês'],['fluxo','Fluxo mensal'],
  ['renda','Comprometimento da renda'],['reserva','Reserva virtual']]);

export function SaldoChart({meses}){
  const [metric,setMetric]=useState('saldo');
  const mode=metric!=='saldo'&&!meses.every(row=>row.saidas_base!=null)?'saldo':metric;
  const title=graphMetrics.find(item=>item.id===mode).nome;
  const asValue=value=>Number(value);
  function read(row){
    if(mode==='fluxo')return [asValue(row.entradas)-asValue(row.saidas_base),asValue(row.entradas)-asValue(row.saidas)];
    if(mode==='renda'){
      const renda=asValue(row.entradas);
      return renda>0?[100*asValue(row.saidas_base)/renda,100*asValue(row.saidas)/renda]:null;
    }
    return mode==='reserva'?[asValue(row.reserva_base),asValue(row.reserva)]:[asValue(row.antes),asValue(row.depois)];
  }
  const plotted=meses.flatMap(row=>{
    const values=read(row);
    return values?[{mes:row.mes,base:values[0],result:values[1]}]:[];
  });
  if(!meses.length)return null;
  const lower=Math.min(0,...plotted.flatMap(row=>[row.base,row.result]));
  const upper=Math.max(0,...plotted.flatMap(row=>[row.base,row.result]));
  const y=value=>92-(value-lower)*84/(upper-lower||1);
  const x=i=>8+i*284/Math.max(1,plotted.length-1);
  const line=key=>plotted.map((row,i)=>x(i)+','+y(row[key])).join(' ');
  return <Box component="figure" sx={{m:0}}>
    <Stack gap={2}>
      <Select label="Indicador do gráfico" options={meses[0].saidas_base==null?graphMetrics.slice(0,1):graphMetrics}
        value={mode} onChange={e=>setMetric(e.target.value)}/>
      {!plotted.length&&<Typography color="text.secondary">Sem renda cadastrada nos meses da projeção.</Typography>}
    </Stack>
    {plotted.length>0&&<Box component="svg" viewBox="0 0 300 100" role="img" aria-label={title+" sem compra e com compra"} sx={{display:'block',width:'100%',maxHeight:180,color:'primary.main'}}>
      <line x1="8" x2="292" y1={y(0)} y2={y(0)} stroke="currentColor" opacity=".25"/>
      <polyline fill="none" stroke="currentColor" strokeDasharray="4 3" points={line('base')}/>
      <polyline fill="none" stroke="currentColor" strokeWidth="2" points={line('result')}/>
      {plotted.map((row,i)=><circle key={row.mes} cx={x(i)} cy={y(row.result)} r="2" fill="currentColor"><title>{row.mes} · {mode==='renda'?row.result.toFixed(2)+'%':money(row.result.toFixed(2))}</title></circle>)}
    </Box>}
    <Typography variant="body2" color="text.secondary">Tracejado · sem compra. Contínuo · com compra. {dateBR(meses[0].data)} a {dateBR(meses.at(-1).data)}.</Typography>
  </Box>;
}

const comparisonColumns=[
  {key:'descricao',label:'Cenário'},{key:'status',label:'Avaliação'},{key:'total',label:'Custo',valueType:'currency'},
  {key:'minimo',label:'Menor saldo',valueType:'currency'},{key:'saldo_final',label:'Saldo final',valueType:'currency'},
  {key:'data_final',label:'Projetado até',valueType:'date'},{key:'comprometimento',label:'Saídas sobre entradas'},
  {key:'reserva',label:'Reserva final',valueType:'currency'},{key:'meses',label:'Meses com insuficiência',valueType:'number'}
];

export function DecisionCompare({api,title}){
  const [saved,setSaved]=useState([]),[selected,setSelected]=useState([]),[rows,setRows]=useState([]),[error,setError]=useState('');
  const {busy,begin,end}=useMonettaActionState();
  useEffect(()=>{
    let mounted=true;
    api('financeiro/objetivos').then(items=>{
      if(mounted)setSaved(items.filter(row=>row.tipo==='simulacao').map(row=>({...row,nome:row.descricao+' · '+money(row.valor)})));
    }).catch(e=>{if(mounted)setError(e.message);});
    return ()=>{mounted=false;};
  },[api]);
  async function compare(current){
    if(!begin())return;
    setError('');
    try{
      const results=await Promise.all(selected.map(async id=>{
        const saved=await api('financeiro/objetivos?id='+id);
        if(!current)return {id,result:saved};
        const p=saved.premissas;
        const fresh={...p,origem_id:null,data:p.data<today()?today():p.data,vencimento:p.vencimento<today()?today():p.vencimento,
          imprevistos:p.imprevistos?.filter(e=>e.data>=today())};
        return {id,result:await api('financeiro/decision/simular','POST',fresh)};
      }));
      setRows(results.flatMap(({id,result:r})=>{
        const name=r.premissas.descricao, last=r.dias?.at(-1),end=last?.data;
        return [
          {id:id+'-base',descricao:'Sem compra · '+name,total:'0.00',minimo:r.anterior,saldo_final:last?.antes,
            comprometimento:r.comprometimento_base,data_final:end},
          {id,descricao:name,status:r.status,total:r.premissas.total,minimo:r.minimo,saldo_final:last?.depois,
            comprometimento:r.comprometimento,reserva:r.reserva,meses:r.meses_insuficientes,data_final:end,series:r.meses}
        ];
      }));
    }catch(e){setError(e.message);}finally{end();}
  }
  return <Page title={title}>
    <Feedback error={error}/>
    <MonettaLookup label="Cenários salvos" multiple options={saved} value={selected} onChange={ids=>{setSelected(ids.slice(0,5));setRows([]);}}
      helperText="Selecione até cinco avaliações no histórico."/>
    <MonettaActionBar actions={[
      {action:'view',label:'Comparar',loading:busy,disabled:!selected.length,onClick:()=>compare(false)},
      {action:'view',label:'Recalcular com dados atuais',disabled:busy||!selected.length,onClick:()=>compare(true)}
    ]}/>
    <MonettaGrid gridId="decision-comparador" label="Comparação das avaliações" fillHeight={false} loading={busy}
      rows={rows} columns={comparisonColumns} searchFields={comparisonColumns}/>
    {rows.filter(row=>row.series?.length).map(row=><Details key={row.id} title={row.descricao}><SaldoChart meses={row.series}/></Details>)}
  </Page>;
}

