import React from 'react';
import {Typography} from '@mui/material';
import {formatInvoiceReference,invoiceMonthLabel} from '../invoiceReference.js';

export function invoiceReferenceColumn(key='mes_referencia'){
  return {key,label:'Mês de referência',valueType:'text',textValue:invoiceMonthLabel,
    compare:(left,right)=>String(left).localeCompare(String(right)),
    render:row=>{
      const reference=row[key];
      const label=formatInvoiceReference(reference);
      if(label)return label;
      return <Typography component="span" variant="caption" color="text.secondary"
        title={reference===null?'A fatura não tem um vencimento válido.':'A API não enviou a referência no formato AAAA-MM.'}>
        {invoiceMonthLabel(reference)}
      </Typography>;
    }};
}
