import React,{useEffect,useState} from 'react';
import {Alert,Button,Paper,Stack,TextField,Typography} from '@mui/material';
import {Link,useNavigate} from 'react-router-dom';
import {dataMais,dateBR,money,Select,tituloPath,today} from './CamposFinanceiros.jsx';
import {MonettaGrid} from './shared/components/3TonDataGrid/MonettaGrid.jsx';
import {Feedback,FormRow} from './ui/Page.jsx';
import {FilterDialog,useFilters} from './ui/FilterDialog.jsx';
import {Status} from './ui/Status.jsx';

const periods=[7,15,30,60,90].map(value=>({id:String(value),nome:'Próximos '+value+' dias'})).concat({id:'custom',nome:'Período personalizado'});
const nature=row=>row.natureza==='Receita'?'A receber':'A pagar';
const vencimentos=[
  {key:'descricao',label:'Título',compact:true},{key:'natureza',label:'Tipo',accessor:r=>r.estimativa?'Estimativa de fatura':nature(r)},
  {key:'vencimento',label:'Vencimento',render:row=>dateBR(row.vencimento)},
  {key:'saldo',label:'Saldo em aberto',render:row=>money(row.saldo)},
];

function Projecao({api}){
  const navigate=useNavigate();
  const [defaults]=useState(()=>{const de=today();return {period:'30',de,ate:dataMais(de,30)};});
  const {filters,applyFilters,pageResetKey}=useFilters(defaults);
  const {period,de,ate}=filters;
  const [summary,show]=useState(null),[error,fail]=useState(''),[expanded,setExpanded]=useState(false);
  const current=today(),start=period==='custom'?de:current,end=period==='custom'?ate:dataMais(current,Number(period));
  useEffect(()=>{
    let live=true;
    show(null);fail('');
    api('financeiro/projecao?'+new URLSearchParams({de:start,ate:end}))
      .then(value=>{if(live)show(value);}).catch(error=>{if(live)fail(error.message);});
    return()=>{live=false;};
  },[api,start,end]);
  const metrics=summary?[
    ['Saldo realizado livre',summary.saldo_realizado],['Saldo projetado livre',summary.saldo_projetado],
    ...(summary.saldo_projetado_com_previsoes==null?[]:[['Saldo com previsões financeiras',summary.saldo_projetado_com_previsoes]]),
    ['Contas a pagar',summary.a_pagar],['Contas a receber',summary.a_receber],
    ['Obrigações vencidas',summary.pagar_vencido],['Receitas vencidas',summary.receber_vencido],
    ['Pagamentos previstos no fluxo livre',summary.saidas],['Recebimentos previstos no fluxo livre',summary.entradas],
    ['Benefícios realizados',summary.saldo_beneficios],['Benefícios projetados',summary.beneficios_projetados],
  ]:[];
  return <Paper id="projecao-financeira" variant="outlined" sx={{p:{xs:4,sm:6}}}><Stack spacing={3}>
    <Stack direction={{xs:'column',sm:'row'}} justifyContent="space-between" gap={2} alignItems={{sm:'center'}}>
      <Typography variant="h2">Fluxo de caixa projetado</Typography>
      <FilterDialog values={filters} defaults={defaults} onApply={next=>applyFilters(next.period==='custom'?next:{...defaults,period:next.period})}
        validate={draft=>draft.period==='custom'&&(!draft.de||!draft.ate||draft.de>draft.ate)?'Informe um período válido para a projeção.':''}>
        {(draft,change)=><>
          <Select label="Horizonte da projeção" options={periods} value={draft.period} required onChange={e=>change('period',e.target.value)}/>
          {draft.period==='custom'&&<FormRow>
            <TextField type="date" label="Projetar de" value={draft.de} onChange={e=>change('de',e.target.value)} slotProps={{inputLabel:{shrink:true}}}/>
            <TextField type="date" label="Projetar até" value={draft.ate} onChange={e=>change('ate',e.target.value)} slotProps={{inputLabel:{shrink:true}}}/>
          </FormRow>}
        </>}
      </FilterDialog>
    </Stack>
    <Feedback error={error}/>
    {!summary&&!error&&<Typography role="status">Carregando projeção…</Typography>}
    {summary&&<>
      <Stack direction="row" flexWrap="wrap" gap={3}>
        {metrics.map(([label,value])=><Stack key={label} sx={{flex:'1 1 150px'}}>
          <Typography variant="body2" color="text.secondary">{label}</Typography><Typography fontWeight={800}>{money(value)}</Typography>
        </Stack>)}
      </Stack>
      <Typography variant="body2" color="text.secondary">A projeção parte do saldo de hoje e inclui os títulos vencidos no primeiro dia do período.</Typography>
      {summary.previsoes_ate&&summary.previsoes_ate<summary.ate&&<Typography variant="body2" color="text.secondary">
        As ocorrências das previsões financeiras entram até {dateBR(summary.previsoes_ate)}.
      </Typography>}
      <Stack direction="row" flexWrap="wrap" gap={2}>
        <Button component={Link} to="/movimentacoes/contas-a-pagar">Contas a pagar</Button>
        <Button component={Link} to="/movimentacoes/contas-a-receber">Contas a receber</Button>
        <Button onClick={()=>setExpanded(value=>!value)} aria-expanded={expanded}>Próximos vencimentos</Button>
      </Stack>
    </>}
    {expanded&&<MonettaGrid gridId="dashboard-proximos-vencimentos" fillHeight={false} label="Próximos vencimentos"
      columns={vencimentos} rows={summary?.proximos??[]} loading={!summary&&!error} error={error}
      actions={row=>[{label:row.id.startsWith('fatura-')?'Consultar fatura':'Consultar título',run:()=>navigate(
        row.id.startsWith('fatura-')?'/movimentacoes/faturas-cartoes?fatura='+row.id.slice(7):tituloPath(row))}]}
      searchFields={[{key:'id',label:'Código'}]} pageResetKey={pageResetKey}/>}
  </Stack></Paper>;
}

function Alertas({api}){
  const navigate=useNavigate();
  const [data,setData]=useState(null),[error,fail]=useState(''),[busy,setBusy]=useState(false),[expanded,setExpanded]=useState(false);
  useEffect(()=>{
    let live=true;
    api('financeiro/alertas').then(value=>{if(live)setData(value);}).catch(error=>{if(live)fail(error.message);});
    return()=>{live=false;};
  },[api]);
  async function change(event){
    const days=Number(event.target.value);
    if(!days||busy)return;
    fail('');setBusy(true);
    try{
      await api('financeiro/alertas','PUT',{antecedencia:days});
      setData(await api('financeiro/alertas'));
    }catch(error){fail(error.message);}
    finally{setBusy(false);}
  }
  return <Paper variant="outlined" sx={{p:{xs:4,sm:6}}}><Stack spacing={3}>
    <Stack direction={{xs:'column',sm:'row'}} justifyContent="space-between" gap={2} alignItems={{sm:'center'}}>
      <Typography variant="h2">Alertas financeiros</Typography>
      {data&&!busy&&<Select label="Antecedência dos alertas" options={[1,3,5,7].map(id=>({id,nome:id+(id===1?' dia':' dias')}))}
        value={data.antecedencia} onChange={change} required/>}
      {busy&&<Typography role="status">Salvando antecedência…</Typography>}
    </Stack>
    <Feedback error={error}/>
    {!data&&!error&&<Typography role="status">Carregando alertas…</Typography>}
    {data?.primeiro_deficit&&<Alert severity="warning" action={<Button color="inherit" href="#projecao-financeira">Ver projeção</Button>}>
      Saldo livre negativo previsto a partir de {dateBR(data.primeiro_deficit)}.
    </Alert>}
    {data&&<Typography>{data.avisos.length?data.avisos.length+' título(s) vencido(s) ou perto do vencimento.':'Nenhum título vencido ou perto do vencimento.'}</Typography>}
    {!!data?.avisos.length&&<Button sx={{alignSelf:'flex-start'}} onClick={()=>setExpanded(value=>!value)}
      aria-expanded={expanded}>{expanded?'Ocultar títulos':'Ver títulos com alerta'}</Button>}
    {expanded&&!!data?.avisos.length&&<MonettaGrid gridId="dashboard-alertas-financeiros" fillHeight={false} label="Títulos com alerta"
      rows={data.avisos} columns={[...vencimentos,{key:'prazo',label:'Status de vencimento',render:row=><Status label={row.prazo}/>}]}
      actions={row=>[{label:'Consultar título',run:()=>navigate(tituloPath(row))}]}/>}
  </Stack></Paper>;
}

export function ProjecaoFinanceira({api}){
  return <><Projecao api={api}/><Alertas api={api}/></>;
}
