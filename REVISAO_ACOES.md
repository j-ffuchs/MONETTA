# Revisão global de botões e barras de ações

## Diagnóstico e alterações

Os rodapés eram montados em cada formulário, com a saída à esquerda, dispersa no conteúdo ou antes da ação principal. Os diálogos de confirmação usavam atenção até para operações positivas. Alguns envios dependiam apenas da atualização visual do botão para evitar repetição, e as confirmações de descarte protegiam somente o fechamento local.

O Monetta passou a usar o rodapé compartilhado, que mantém a saída na extrema direita e por último na ordem de teclado. Os formulários longos usam rolagem no corpo do diálogo. As confirmações apresentam a semântica da ação, foco inicial na opção segura e estado de processamento. A navegação interna e o histórico respeitam a edição em andamento. As listagens financeiras e os cadastros conservam os registros da mesma consulta enquanto atualizam os resultados, de modo a preservar filtros, ordenação, paginação e a posição da grid sempre que os dados atualizados permitirem.

| Área revisada | Arquivos |
| --- | --- |
| Tema, botões, rodapés, diálogos e hooks de interface | `frontend/ui/theme.js`, `Page.jsx`, `MonettaButton.jsx`, `MonettaActionBar.jsx`, `MonettaConfirmDialog.jsx`, `editorProtection.js`, `useMonettaDirtyState.jsx`, `useMonettaActionState.js`, `FilterDialog.jsx` |
| Sessão, navegação, consultas e proteção de rede | `frontend/src.jsx`, `monettaApi.js`, `useCatalogGrid.js`, `useFinancialQuery.js`, `backend/server.js` |
| Cadastros, usuários, preferências, compras, despesas, receitas, baixas, estornos, transferências, extrato, conciliação, cartões, faturas, planejamento e simulações | `frontend/Cadastros.jsx`, `Configuracoes.jsx`, `ComprasVista.jsx`, `Financeiro.jsx`, `Titulos.jsx`, `Cartoes.jsx`, `Planejamento.jsx`, `Inteligencia.jsx` |
| Séries recorrentes, calendário e memórias de cálculo | `frontend/Recorrencias.jsx`, `frontend/recorrencia/Formulario.jsx`, `Calendario.jsx` |
| Diálogos de exportação, agrupamento, ajuda, totalização e prévia de texto | `frontend/shared/components/3TonDataGrid/components/GridExportDialog.tsx`, `GridGroupingDialog.tsx`, `GridHelpDialog.tsx`, `GridSummaryDialog.tsx`, `GridTextPreviewDialog.tsx` e `frontend/shared/components/TagSearchPanel/HelpModal.tsx` |
| Documentação e testes | `DESIGN_SYSTEM.md`, `PADROES_UI_UX.md`, `AGENTS.md`, `backend/test/action-api.test.js`, `fundacao.test.js`, `interface.test.js`, `titulos-interface.test.js` |

## Integridade e exceções

- Pagamentos, recebimentos, transferências, compras, parcelas, estornos, aberturas de conta e comandos de recorrência reutilizam as garantias transacionais e de idempotência dos serviços. A resposta interrompida era um ponto de risco para inclusões repetidas. A interface passou a usar o resultado persistido por meio do reenvio da mesma chave, protegido por usuário e família.
- A retomada depois de fechar a aba e a verificação automatizada de exclusões sem chave ficam como evolução. Nesses casos, consulte a listagem ou o histórico antes de reenviar. Uma consulta por chave vinculada ao histórico da operação pode dar suporte à recuperação entre sessões.
- As prévias e os alcances existentes para alterações de parcelas e séries permanecem no fluxo financeiro original. As confirmações representam a operação específica, e a exclusão definitiva fica em diálogo próprio.
- Toolbars de grids, controles de linha, cartões e ações do dashboard mantêm seu contexto de uso. A exportação conserva a ação de interromper a leitura. Trocar filtros reinicia a consulta deliberadamente. A seleção para conciliação é renovada junto com o extrato.
- A migração é conceitual e segue a referência do SCOUNTAS com componentes próprios do Monetta. A mudança de backend é uma verificação opcional de escopo em requisições com chave, sem migration.

Os contratos dos componentes, exemplos e regras para novas telas estão no [Design System](DESIGN_SYSTEM.md).

## Verificação

| Verificação | Resultado |
| --- | --- |
| ESLint, TypeScript e build Vite | Concluídos com os executáveis locais. O ambiente não dispõe do comando `npm`. O Vite sinalizou o tamanho de um chunk de produção. |
| Suíte Node com Edge e PostgreSQL `Monetta_test` | 34 verificações passaram na suíte completa. O roteiro geral ainda procurava o rótulo antigo **Descartar**. Após atualizar a expectativa para **Descartar alterações**, o roteiro passou na reexecução isolada. |
| Interface em desktop e celular | Contas a pagar e a receber, planejamento, cadastros e operações financeiras validados pelo Edge. A regressão de compras conferiu a ordem dos botões, `Esc`, histórico, `Ctrl+Shift+S`, processamento e o envio único. A de despesas conferiu o reinício do formulário após inclusão sequencial. |
| Contraste | Os pares de texto e fundo dos botões preenchidos avaliados nos dois temas atingiram no mínimo 5,47:1. |
| Integridade | Testes com chaves repetidas, concorrência, parcelas, baixas, estornos, faturas, recorrências, rollback e escopo de família. Testes de perda de resposta em isolamento confirmaram o reenvio do corpo original. |

A validação financeira usou o banco de teste, além de respostas simuladas para cenários de rede.
