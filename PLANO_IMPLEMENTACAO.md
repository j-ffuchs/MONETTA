# Plano de implementação e aceite

## Contas a pagar e a receber

1. Estender documentos, parcelas e liquidações existentes. Reaproveitar as chaves de família, o razão, a auditoria e o bloqueio transacional. Preservar a posição das baixas anteriores durante a migração.
2. Consultar parcelas diretas e faturas consolidadas em duas páginas de Movimentações. Usar o documento como origem navegável e manter a edição financeira sujeita à integridade do cronograma.
3. Integrar liquidações, estornos, lotes, indicadores, projeção e alertas ao mesmo conjunto de obrigações. Validar diferenças entre principal e caixa, cenários concorrentes e efeitos de regressão em faturas e recorrências.

Cada fase entrega esquema, serviços, autorização, interface e testes do recorte aprovado. A saída de uma fase exige evidência do fluxo pela interface normal e da regra no PostgreSQL de teste.

1. **Fundação.** Após aprovação, criar pacotes independentes, .gitignore, .env.example sem segredos e instruções de instalação. Provisionar o banco com o nome exato "Monetta" e banco de testes distinto. Aplicar migrations, seed ADMIN, perfis, grupos e sessão. Implementar alteração obrigatória de senha, gestão de membros, shell MUI e tema por usuário. Aceite com login/logout, revogação, troca de grupo autorizada, tema e segunda execução dos seeds.
2. **Cadastros.** Implementar instituições, tipos e contas, categorias hierárquicas, meios de pagamento, contrapartes, centros, tags e cartões. Seeds completos da especificação, códigos bancários nulos até verificação. Assistente inicia contas e saldos datados, usando movimento de abertura. Aceite com inativação preservando vínculos históricos e formulário rápido de contraparte.
3. **Núcleo.** Entregar documentos, rateios, parcelas, recebimentos e pagamentos parciais, transferências, ajustes, conciliação manual, extrato e estornos. Usar transações e idempotência desde a primeira baixa. Aceite conciliando um extrato de teste após falha induzida e duas baixas concorrentes.
4. **Cartões.** Implementar exceções de ciclo, processamento, faturas, pagamento, antecipação, estorno, limites e compromissos futuros. Assistente registra obrigações anteriores à implantação por saldo de abertura do passivo. Aceite com compra em dezembro, faturas no ano seguinte e rastreamento até uma única saída.
5. **Planejamento.** Recorrências, pendências, fluxo, calendário, previsões, orçamento e provisões. Completar assistente com receitas, despesas recorrentes, mínimo e orçamento. Aceite por comparação de série diária projetada com razão efetivo e substituição de ocorrências previstas.
6. **Inteligência.** Metas, dívidas, lista de desejos e Decision sobre o motor da Fase 5. Entregar comparação, alternativas, salvamento e conversão confirmada. Aceite com déficit intramensal e simulação revalidada após mudança de saldo.
7. **Gestão.** Dashboard com ações rápidas, indicadores navegáveis, alertas, análises por dimensão e data, comparativos e CSV. Preparar interfaces de exportação futura. Aceite reconciliando totais com documentos de origem e extrato sob os mesmos filtros.
8. **Validação.** Executar matriz financeira, visual e de autorização, medir consultas com histórico representativo, revisar índices e exercitar backup/restauração. Entregar instalação reproduzível e critérios operacionais de recuperação.

O encadeamento crítico passa pelo razão, pelas faturas e pelo fluxo diário antes do simulador. Autenticação, isolamento por família e integridade dos centavos são dependências desde os primeiros cadastros.

## Situação
Fases 1 e 2 entregues. Os próximos lançamentos e liquidações utilizarão as contas, categorias, meios de pagamento e contrapartes do grupo ativo.

Fase 3 entregue. A Fase 4 utilizará os documentos, parcelas e razão para implementar compras e faturas de cartões.

Fase 4 entregue. O fluxo de caixa da Fase 5 poderá consumir posicao_faturas para projetar o residual por vencimento, em conjunto com as parcelas diretas.

Antes da Fase 5, a interface foi individualizada por rotas e padronizada conforme PADROES_UI_UX.md.

Fase 5 entregue. Inclui o módulo de [Despesas Recorrentes](DESPESAS_RECORRENTES.md) e a projeção mensal no dashboard. A fase também inclui [Receitas Recorrentes](RECEITAS_RECORRENTES.md), contas de benefícios, calendário e projeção por conta no dashboard. O grupo Planejamento inclui fluxo diário, calendário de pendências, previsões, provisões, orçamento, notificações e assistente. Consulte [Planejamento](PLANEJAMENTO.md) para conhecer as premissas e os critérios de aceite.



Fase 6 entregue. [Inteligência financeira](INTELIGENCIA.md) reúne metas e aportes, gestão de dívidas com cronograma, lista de desejos e Monetta Decision com comparação, alternativas, salvamento e conversão confirmada.
