export const lookupRegistry={
  categorias:{singular:'categoria',create:'Nova categoria',edit:'Editar categoria'},
  contrapartes:{singular:'contraparte',create:'Nova contraparte',edit:'Editar contraparte'},
  bancos:{singular:'instituição financeira',create:'Nova instituição financeira',edit:'Editar instituição financeira'},
  tipos_conta:{singular:'tipo de conta',create:'Novo tipo de conta'},
  contas_financeiras:{singular:'conta financeira',create:'Nova conta financeira'},
  tipos_pagamento:{singular:'meio de pagamento',create:'Novo meio de pagamento'},
  cartoes_credito:{singular:'cartão de crédito',create:'Novo cartão de crédito'},
  centros_custo:{singular:'centro de custos',create:'Novo centro de custos',edit:'Editar centro de custos'},
  tags:{singular:'tag',create:'Nova tag',edit:'Editar tag'},
};

export function lookupDefinition(entity){
  return Object.hasOwn(lookupRegistry,entity)?lookupRegistry[entity]:null;
}

export const eligibleLookupRecord=record=>record.ativo;
export function mergeLookupRecords(options,changes,eligible,current){
  const next=new Map(options.map(record=>[record.id,record]));
  for(const record of changes.values()){
    if(eligible(record))next.set(record.id,record);
    else if(!current.includes(record.id))next.delete(record.id);
  }
  return [...next.values()];
}
