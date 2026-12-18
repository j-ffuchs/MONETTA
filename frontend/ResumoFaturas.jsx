import React from 'react';
import {Box,CircularProgress,Paper,Stack,Typography} from '@mui/material';
import {Link} from 'react-router-dom';
import {today} from './CamposFinanceiros.jsx';
import {MonettaButton} from './ui/MonettaButton.jsx';
import {Feedback} from './ui/Page.jsx';
import {useFinancialQuery} from './useFinancialQuery.js';

export const month=value=>value?.slice(0,7)??'';
const brl=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
export const currency=value=>brl.format(value??0);
export const decimal=value=>String(value??'').trim().replace(',','.');
export function cents(value){
  const text=decimal(value);
  if(!/^-?\d{1,18}(\.\d{1,2})?$/.test(text))return null;
  const [whole,fraction='']=text.replace('-','').split('.');
  return (BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0')))*(text.startsWith('-')?-1n:1n);
}
export function amount(value){
  const digits=String(value<0n?-value:value).padStart(3,'0');
  return (value<0n?'-':'')+digits.slice(0,-2)+'.'+digits.slice(-2);
}

const hasOpenForecast=row=>(row.estado??row.estado_fatura)==='Aberta'&&row.valor_previsto!=null&&row.valor_confirmado==null;
export const isForecastInvoice=row=>hasOpenForecast(row)&&row.valor_informado==null;
export const onlyForecast=row=>isForecastInvoice(row)&&
  Number(row.compras??0)===0&&Number(row.detalhado)===0&&Number(row.pago??0)===0&&Number(row.total??row.valor??0)===0;

export function invoiceValue(row){
  if(!hasOpenForecast(row))return row.total;
  const forecast=cents(row.valor_previsto),actual=cents(row.total)??0n;
  return row.total_projetado??amount(forecast!==null&&forecast>actual?forecast:actual);
}

export function ResumoFaturas({rows}){
  const sum=(items,key)=>amount(items.reduce((total,row)=>total+(cents(row[key])??0n),0n));
  const valid=rows.filter(f=>f.estado!=='Cancelada'),confirmed=valid.filter(f=>f.situacao_documental==='Confirmada');
  const stats=[
    ['Total do período',sum(valid,'total_projetado')],
    ['Previsto',sum(valid.filter(f=>f.situacao_documental==='Prevista'),'total_projetado')],
    ['Confirmado',sum(confirmed,'total')],['Pago',sum(valid,'pago')],
    ['Em aberto',sum(valid.filter(f=>Number(f.saldo)>0),'saldo')],
    ['Vencido',sum(valid.filter(f=>f.vencida),'saldo')],
  ];
  return <Box sx={{display:'grid',gridTemplateColumns:{xs:'repeat(2,minmax(0,1fr))',md:'repeat(3,minmax(0,1fr))',xl:'repeat(6,minmax(0,1fr))'},gap:2}}>
    {stats.map(([label,value])=><Paper variant="outlined" key={label} sx={{px:3,py:2}}>
      <Typography variant="caption" color="text.secondary">{label}</Typography><Typography fontWeight={750}>{currency(value)}</Typography>
    </Paper>)}
  </Box>;
}

export function DashboardFaturas({api}){
  const {data,error,loading}=useFinancialQuery(api,'cartoes/faturas',0);
  const current=month(today()),rows=(data??[]).filter(row=>row.mes_referencia===current);
  return <Paper variant="outlined" sx={{p:4}}><Stack spacing={2}>
    <Typography variant="h2">Faturas de cartões no mês</Typography>
    <Feedback error={error}/>
    {loading&&<CircularProgress size={24} aria-label="Carregando faturas"/>}
    {data&&<ResumoFaturas rows={rows}/>}
    <Stack direction="row" gap={2} flexWrap="wrap">
      <MonettaButton action="view" label="Consultar faturas" component={Link} to="/movimentacoes/faturas-cartoes"/>
      <MonettaButton action="view" label="Ver projeções" component={Link} to="/movimentacoes/faturas-cartoes?relatorio=1"/>
    </Stack>
  </Stack></Paper>;
}
