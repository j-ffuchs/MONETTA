// O razão já contém abertura, baixas, ajustes e estornos com suas datas efetivas.
export const saldoContaAte=(conta,limite)=>`(SELECT coalesce(sum(m.valor),0) FROM movimentacoes_conta m
  WHERE m.grupo_id=${conta}.grupo_id AND m.conta_id=${conta}.id AND m.data_efetiva<=${limite})`;
