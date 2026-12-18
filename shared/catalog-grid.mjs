import catalogs from './cadastros.json' with {type:'json'};

export const catalogPageSizes=[20,50,100];
export const catalogSortFields={
  bancos:'codigo',tipos_conta:'classificacao',contas_financeiras:'saldo_atual',categorias:'natureza',
  tipos_pagamento:'exige_cartao',cartoes_credito:'final',contrapartes:'papel',
};

export function catalogSearchFields(type){
  const fields=Object.entries(catalogs[type].fields).flatMap(([key,field])=>{
    if(key==='documento'||key==='cor')return [];
    const relation=field.type.startsWith('@')?field.type.slice(1):undefined;
    const valueType=field.type==='money'?'currency':field.type==='dia'?'integer':
      ['yes','bool'].includes(field.type)&&key!=='ativo'?'boolean':'text';
    return [{key,label:key==='ativo'?'Situação':field.label,valueType,relation}];
  });
  if(type==='contas_financeiras')fields.push(
    {key:'saldo_atual',label:'Saldo atual',valueType:'currency'},
    {key:'saldo_inicial',label:'Saldo inicial',valueType:'currency'},
    {key:'data_inicial',label:'Data de abertura',valueType:'date'},
  );
  return fields;
}
