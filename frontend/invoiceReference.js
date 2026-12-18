const monthNames=[
  'Janeiro','Fevereiro','Março','Abril','Maio','Junho',
  'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro',
];

export function formatInvoiceReference(reference){
  const match=typeof reference==='string'&&/^([1-9]\d{3})-(0[1-9]|1[0-2])$/.exec(reference);
  return match?monthNames[Number(match[2])-1]+'/'+match[1]:null;
}

export function invoiceMonthLabel(reference){
  return formatInvoiceReference(reference)??(reference===null?'Referência indisponível':'Referência inválida na resposta');
}
