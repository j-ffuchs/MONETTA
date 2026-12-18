import React from 'react';
import {Chip} from '@mui/material';

export function Status({label}) {
  const colors={'Compatível':'success','Atingida':'success','Atenção':'warning','Dados insuficientes':'warning',
    'Não recomendada':'error','Em atraso':'error','Reserva sem cobertura':'error','Convertida':'info',
    Ativo:'success', Ativa:'success', Paga:'success', Recebida:'success', Efetivada:'success', Conciliado:'success',
    Vencida:'warning', Suspensa:'warning', Programada:'info', Cancelada:'error', Recorrente:'primary', Parcelada:'info',
    Parcial:'info', 'Parcialmente paga':'info', 'Parcialmente recebida':'info',
    'Parcialmente pago':'info', 'Parcialmente recebido':'info', Pago:'success', Recebido:'success',
    Pendente:'warning', Vencido:'error', 'Vence hoje':'warning', Benefício:'secondary'};
  return <Chip size="small" label={label} color={colors[label]||'default'} variant="outlined"/>;
}
