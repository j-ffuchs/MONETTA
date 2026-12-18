import React from 'react';
import {TextField} from '@mui/material';

export const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
export const dateBR=s=>s?.split('-').reverse().join('/');
export const money=s=>'R$ '+String(s??'0').split('.')[0].replace(/\B(?=(\d{3})+(?!\d))/g,'.')+','+(String(s??'0').split('.')[1]||'00');
export const tituloPath=row=>'/movimentacoes/contas-a-'+(row.natureza==='Receita'?'receber':'pagar')+'?titulo='+row.id;
export function dataMais(date,days){
  const value=new Date(date+'T00:00:00Z');
  value.setUTCDate(value.getUTCDate()+days);
  return value.toISOString().slice(0,10);
}

export function Select({label,name,options,required=false,value,defaultValue,onChange,emptyLabel='Selecione'}){
  return <TextField select label={label} name={name} required={required} value={value} defaultValue={defaultValue} onChange={onChange}
    slotProps={{select:{native:true},inputLabel:{shrink:true}}}><option value="">{emptyLabel}</option>
    {options.map(x=><option key={x.id} value={x.id}>{x.nome}</option>)}</TextField>;
}
