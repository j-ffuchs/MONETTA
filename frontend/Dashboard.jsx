import React,{useEffect,useState} from 'react';
import {alpha, Box, Button, Paper, Stack, Typography} from '@mui/material';
import {AccountBalanceWalletOutlined, ArrowDownward, ArrowUpward, CreditCardOutlined, EventRepeat, SwapHoriz} from '@mui/icons-material';
import {Link} from 'react-router-dom';
import {Page,Feedback} from './ui/Page.jsx';
import {MonettaGrid} from './shared/components/3TonDataGrid/MonettaGrid.jsx';
import {MonettaLookup} from './ui/MonettaLookup.jsx';
import {FilterDialog,useFilters} from './ui/FilterDialog.jsx';
import {ProjecaoFinanceira} from './ProjecaoFinanceira.jsx';
import {DashboardFaturas} from './ResumoFaturas.jsx';

const currency=value=>{
  if(value==null)return '—';
  const [whole,fraction='00']=String(value).split('.');
  return 'R$ '+whole.replace(/\B(?=(\d{3})+(?!\d))/g,'.')+','+fraction;
};
const shortcuts=[
  {title:'Nova receita',path:'/movimentacoes/receitas?novo=1',icon:ArrowDownward},
  {title:'Nova despesa',path:'/movimentacoes/despesas?novo=1',icon:ArrowUpward},
  {title:'Nova receita recorrente',path:'/movimentacoes/receitas-recorrentes?novo=1',icon:EventRepeat},
  {title:'Nova despesa recorrente',path:'/movimentacoes/despesas-recorrentes?novo=1',icon:EventRepeat},
  {title:'Nova transferência',path:'/movimentacoes/transferencias?novo=1',icon:SwapHoriz},
];
export function Dashboard({api,user}){
  const [balance,show]=useState(null),[error,fail]=useState('');
  const [recurring,setRecurring]=useState(null),[recurringError,failRecurring]=useState('');
  useEffect(()=>{
    let live=true;
    api('financeiro/extrato').then(response=>{if(live)show(response);}).catch(ex=>{if(live)fail(ex.message);});
    api('financeiro/recorrencias/indicadores').then(response=>{if(live)setRecurring(response);}).catch(ex=>{if(live)failRecurring(ex.message);});
    return()=>{live=false;};
  },[api]);
  return <Page title="Visão geral" actions={<><Button component={Link} to="/planejamento/notificacoes">Notificações</Button><Button component={Link} to="/planejamento/assistente">Assistente de planejamento</Button></>}>
    <Feedback error={error}/>
    <Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',lg:'minmax(0, 2fr) minmax(240px, 1fr)'},gap:4}}>
      <Paper variant="outlined" sx={{p:{xs:4,sm:6},borderColor:'divider',
        backgroundColor:theme=>alpha(theme.palette.primary.main,theme.palette.mode==='dark'?0.075:0.048)}}>
        <Stack alignItems="flex-start" spacing={3}>
          <Typography variant="h2">Olá, {user.nome}.</Typography>
          <Stack direction="row" gap={3} alignItems="center"><AccountBalanceWalletOutlined color="primary"/>
            <Box><Typography color="text.secondary" variant="body2">Saldo financeiro livre</Typography>
              <Typography fontWeight={800} sx={{fontSize:{xs:'1.6rem',sm:'2.1rem'},overflowWrap:'anywhere'}}>{currency(balance?.saldo_livre)}</Typography></Box>
          </Stack>
          <Stack direction="row" gap={4} flexWrap="wrap">
            <Box><Typography variant="body2" color="text.secondary">Saldo em benefícios</Typography><Typography fontWeight={800}>{currency(balance?.saldo_beneficios)}</Typography></Box>
            <Box><Typography variant="body2" color="text.secondary">Saldo consolidado</Typography><Typography fontWeight={800}>{currency(balance?.saldo_consolidado)}</Typography></Box>
          </Stack>
          <Button component={Link} to="/movimentacoes/extrato" variant="outlined">Abrir extrato</Button>
        </Stack>
      </Paper>
      <Paper variant="outlined" sx={{p:{xs:4,sm:6}}}><Stack spacing={3} alignItems="flex-start">
        <Typography variant="h2">{user.familia}</Typography>
        <Typography color="text.secondary">Perfil · {user.perfil}</Typography>
        <Button component={Link} to={user.perfil==='Administrador'?'/configuracoes/usuarios':'/configuracoes/preferencias'}>
          {user.perfil==='Administrador'?'Gerenciar membros':'Abrir preferências'}
        </Button>
      </Stack></Paper>
    </Box>
    <Typography variant="h2">Ações rápidas</Typography>
    <Stack direction="row" flexWrap="wrap" gap={3}>
      {(user.perfil!=='Consulta'?shortcuts:[]).map(item=><Button key={item.path} variant="outlined" component={Link} to={item.path} startIcon={<item.icon/>}>{item.title}</Button>)}
      <Button variant="outlined" component={Link} to="/movimentacoes/faturas-cartoes" startIcon={<CreditCardOutlined/>}>Consultar fatura</Button>
    </Stack>
    <ProjecaoFinanceira api={api}/>
    <DashboardFaturas api={api}/>
    <RevenueOverview api={api}/>
    <RecurringOverview data={recurring} error={recurringError}/>
  </Page>;
}

function RecurringOverview({data,error}){
  const [projection,showProjection]=useState(false);
  const [categories,showCategories]=useState(false);
  if(error)return <Feedback error={'Despesas recorrentes: '+error}/>;
  if(!data)return <Typography role="status" color="text.secondary">Carregando indicadores de despesas recorrentes…</Typography>;
  const values=[
    ['Total na competência',currency(data.total)],['Pago',currency(data.pago)],['Pendente',currency(data.pendente)],
    ['Recorrências ativas',data.ativas],['Encerramentos nos próximos três meses',data.encerramentos],
    ['Recorrentes previstos em 12 meses',currency(data.projecao_recorrente)],['Fluxo de caixa líquido previsto em 12 meses',currency(data.fluxo_liquido)],
    ...(data.comprometimento==null?[]:[['Renda prevista comprometida',String(data.comprometimento).replace('.',',')+'%']]),
  ];
  return <Paper variant="outlined" sx={{p:{xs:4,sm:6}}}><Stack spacing={3}>
    <Stack direction={{xs:'column',sm:'row'}} gap={2} justifyContent="space-between" alignItems={{sm:'center'}}>
      <Typography variant="h2">Despesas recorrentes · {data.competencia.split('-').reverse().join('/')}</Typography>
      <Button component={Link} to="/movimentacoes/despesas-recorrentes">Consultar recorrências</Button>
    </Stack>
    <Stack direction="row" flexWrap="wrap" useFlexGap gap={3}>
      {values.map(([label,value])=><Stack sx={{flex:'1 1 170px'}} key={label}>
        <Typography variant="body2" color="text.secondary">{label}</Typography><Typography fontWeight={800}>{value}</Typography>
      </Stack>)}
    </Stack>
    {data.falhas>0&&<Typography color="warning.main">{data.falhas} recorrência(s) com falha na geração. Consulte o histórico do cadastro.</Typography>}
    <Stack direction="row" flexWrap="wrap" useFlexGap gap={2}>
      <Button onClick={()=>showProjection(v=>!v)} aria-expanded={projection}>Projeção por mês</Button>
      <Button onClick={()=>showCategories(v=>!v)} aria-expanded={categories}>Distribuição por categoria</Button>
    </Stack>
    {projection&&<MonettaGrid gridId="dashboard-despesas-mes" fillHeight={false} label="Projeção por mês" columns={[
      {key:'mes',label:'Competência',compact:true,render:r=>r.mes.split('-').reverse().join('/')},
      {key:'recorrentes',label:'Despesas recorrentes',render:r=>currency(r.recorrentes)},
      {key:'fluxo',label:'Fluxo líquido',render:r=>currency(r.fluxo)},
    ]} rows={data.meses.map(r=>({...r,id:r.mes}))}/>}
    {categories&&<MonettaGrid gridId="dashboard-despesas-categoria" fillHeight={false} label="Despesas recorrentes por categoria" columns={[
      {key:'nome',label:'Categoria',compact:true},{key:'valor',label:'Valor',render:r=>currency(r.valor)},
    ]} rows={data.categorias.map(r=>({...r,id:r.nome}))}/>}
  </Stack></Paper>;
}

function RevenueOverview({api}){
  const [data,setData]=useState(null),[error,fail]=useState('');
  const [projection,showProjection]=useState(false),[accounts,setAccounts]=useState(null);
  const {filters,applyFilters,pageResetKey}=useFilters();
  const account=filters.account??'';
  useEffect(()=>{
    let live=true;
    setData(null);fail('');
    api('financeiro/receitas-recorrentes/indicadores'+(account?'?conta='+account:''))
      .then(result=>{if(live)setData(result);}).catch(ex=>{if(live)fail(ex.message);});
    return()=>{live=false;};
  },[api,account]);
  useEffect(()=>{
    let live=true;
    if(projection) api('cadastros/contas_financeiras/opcoes').then(set=>{if(live)setAccounts(set);})
      .catch(ex=>{if(live)fail(ex.message);});
    return()=>{live=false;};
  },[api,projection]);
  const values=data?[
    ['Receitas financeiras previstas no mês',currency(data.receitas)],
    ['Benefícios previstos no mês',currency(data.beneficios)],
    ['Recorrentes recebidas no mês',currency(data.recebido)],
    ['Benefícios recebidos no mês',currency(data.beneficio_recebido)],
    ['Benefícios utilizados no mês',currency(data.beneficios_utilizados)],
    ['Pendentes no mês',currency(data.pendente)],['Saldo vencido',currency(data.vencido)],
    ['Diferença dos recebimentos encerrados no mês previsto',currency(data.diferenca)],
    ['Resultado financeiro recorrente',currency(data.resultado_recorrente)],
    ['Resultado recorrente dos benefícios',currency(data.resultado_beneficios)],
    ['Receitas financeiras previstas em 12 meses',currency(data.projecao_financeira)],
    ['Benefícios previstos em 12 meses',currency(data.projecao_beneficios)],
    ['Receitas recorrentes ativas',data.ativas],['Encerramentos nos próximos três meses',data.encerramentos],
    ...(data.comprometimento==null?[]:[['Renda comprometida com despesas recorrentes',String(data.comprometimento).replace('.',',')+'%']]),
  ]:[];
  return <Paper variant="outlined" sx={{p:{xs:4,sm:6}}}><Stack spacing={3}>
    <Stack direction={{xs:'column',sm:'row'}} gap={2} justifyContent="space-between" alignItems={{sm:'center'}}>
      <Typography variant="h2">Receitas recorrentes{data?' · '+data.competencia.split('-').reverse().join('/'):''}</Typography>
      <Button component={Link} to="/movimentacoes/receitas-recorrentes">Consultar receitas recorrentes</Button>
    </Stack>
    {error&&<Feedback error={error}/>}
    {!data&&!error&&<Typography role="status">Carregando indicadores de receitas recorrentes…</Typography>}
    {data&&<>
      <Stack direction="row" flexWrap="wrap" useFlexGap gap={3}>
        {values.map(([label,value])=><Stack sx={{flex:'1 1 185px'}} key={label}>
          <Typography variant="body2" color="text.secondary">{label}</Typography><Typography fontWeight={800}>{value}</Typography>
        </Stack>)}
      </Stack>
      <Typography variant="body2" color="text.secondary">O resultado recorrente considera os lançamentos das séries no mês de recebimento ou vencimento. O fluxo projetado também inclui as demais pendências e faturas.</Typography>
      {data.falhas>0&&<Typography color="warning.main">{data.falhas} recorrência(s) com falha na geração.</Typography>}
    </>}
    <Button sx={{alignSelf:'flex-start'}} onClick={()=>showProjection(v=>!v)} aria-expanded={projection}>Fluxo de caixa e projeção de receitas</Button>
    {projection&&<>
      {data?.conta&&<Typography variant="body2" color="text.secondary">{data.conta.nome} · Saldo realizado {currency(data.conta.saldo)}
        {!data.conta.projetar?' · Conta fora das projeções':''}</Typography>}
      <MonettaGrid gridId="dashboard-fluxo-receitas" fillHeight={false} label="Projeção de recebimentos e fluxo de caixa" columns={[
        {key:'mes',label:'Mês de recebimento',compact:true,render:r=>r.mes.split('-').reverse().join('/')},
        {key:'receitas',label:'Receitas recorrentes livres',render:r=>currency(r.receitas)},
        {key:'beneficios',label:'Benefícios recorrentes',render:r=>currency(r.beneficios)},
        {key:'fluxo_livre',label:'Fluxo livre',render:r=>currency(r.fluxo_livre)},
        {key:'fluxo_beneficio',label:'Fluxo de benefícios',render:r=>currency(r.fluxo_beneficio)},
        ...(account?[{key:'saldo_projetado',label:'Saldo projetado da conta',render:r=>currency(r.saldo_projetado)}]:[]),
      ]} rows={data?.meses.map(r=>({...r,id:r.mes}))??[]} loading={!data&&!error} error={error} pageResetKey={pageResetKey}
        toolbar={<FilterDialog values={filters} onApply={applyFilters}>
          {(draft,change)=><MonettaLookup label="Conta para projeção de saldo" options={accounts??undefined} loading={!accounts&&!error}
            value={draft.account??''} onChange={value=>change('account',value)}/>}
        </FilterDialog>}/>
    </>}
  </Stack></Paper>;
}

