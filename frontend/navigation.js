import {AccountBalanceWalletOutlined, EventNoteOutlined,DashboardOutlined, FolderOutlined, SwapHoriz, CreditCardOutlined, SettingsOutlined} from '@mui/icons-material';

export const catalogRoutes = [
  ['bancos','Bancos','bancos'],
  ['tipos-conta','Tipos de contas','tipos_conta'],
  ['contas-financeiras','Contas financeiras','contas_financeiras'],
  ['categorias','Categorias','categorias'],
  ['tipos-pagamento','Tipos de pagamento','tipos_pagamento'],
  ['cartoes-credito','Cartões de crédito','cartoes_credito'],
  ['contrapartes','Pessoas e estabelecimentos','contrapartes'],
  ['centros-custo','Centros de custos','centros_custo'],
  ['tags','Tags','tags'],
];
export const movementRoutes = [
  ['central-financeira','Central Financeira','central'],
  ['compras-a-vista','Compras à Vista','vista'],
  ['despesas','Despesas','Despesa'],
  ['receitas','Receitas','Receita'],
  ['contas-a-pagar','Contas a pagar','pagar'],
  ['faturas-cartoes','Faturas de Cartões','faturas_cartoes'],
  ['contas-a-receber','Contas a receber','receber'],
  ['despesas-recorrentes','Despesas Recorrentes','recorrencias'],
  ['receitas-recorrentes','Receitas Recorrentes','receitas_recorrentes'],
  ['transferencias','Transferências','transferencias'],
  ['extrato','Extrato financeiro','extrato'],
  ['conciliacao','Conciliação bancária','conciliacao'],
];
export const cardRoutes = [
  ['meus-cartoes','Meus cartões','cartoes'],
  ['faturas','Faturas','faturas'],
  ['compras-parceladas','Compras parceladas','compras'],
  ['compromissos-futuros','Compromissos futuros','futuro'],
];
export const decisionRoutes=[
  ['metas-financeiras','Metas financeiras','meta'],
  ['gestao-dividas','Gestão de dívidas','divida'],
  ['lista-desejos','Lista de desejos','desejo'],
  ['simulador-compras','Simulador de compras','simulacao'],
  ['comparar-cenarios','Comparar cenários','comparacao'],
  ['poder-de-compra','Poder de compra','poder'],
  ['historico-decisoes','Histórico de decisões','historico']
];
export const planningRoutes=[
  ['fluxo-caixa','Fluxo de caixa','fluxo'],
  ['calendario-financeiro','Calendário financeiro','calendario'],
  ['previsoes-financeiras','Previsões financeiras','previsao'],
  ['provisoes-financeiras','Provisões financeiras','provisao'],
  ['orcamento-mensal','Orçamento mensal','orcamento'],
  ['notificacoes','Notificações','avisos'],
  ['assistente','Assistente de planejamento','assistente']
];
const children=(section,entries)=>entries.map(([slug,label,type])=>({path:'/'+section+'/'+slug,label,
  icon:type==='central'?AccountBalanceWalletOutlined:undefined}));
export function visibleNavigation(user) {
  return [
    {label:'Dashboard',icon:DashboardOutlined,items:[{path:'/',label:'Visão geral'}]},
    {label:'Cadastros',icon:FolderOutlined,items:children('cadastros',catalogRoutes)},
    {label:'Movimentações',icon:SwapHoriz,items:children('movimentacoes',movementRoutes)},
    {label:'Cartões de crédito',icon:CreditCardOutlined,items:children('cartoes',cardRoutes)},
    {label:'Planejamento',icon:EventNoteOutlined,items:children('planejamento',[...planningRoutes,...decisionRoutes])},
    {label:'Configurações',icon:SettingsOutlined,items:[
      ...(user.perfil==='Administrador'?[{path:'/configuracoes/usuarios',label:'Usuários'}]:[]),
      {path:'/configuracoes/preferencias',label:'Preferências'},
      {path:'/configuracoes/monetta-decision',label:'Monetta Decision'},
    ]},
  ];
}

