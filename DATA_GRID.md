# Grids de registros do Monetta

`MonettaGrid` compõe `3TonDataGrid` e `TagSearchPanel`. Declare um `gridId` estável, campos pesquisáveis, identificador único por linha e um rótulo acessível. Use `FilterDialog` em `toolbar` e mantenha a consulta, a paginação e as preferências no fluxo já adotado pela tela. [Padrões de interface e navegação](PADROES_UI_UX.md#grids-e-pesquisa)

## Valores negativos

Declare colunas de valor com `valueType: 'currency'` para moeda ou `valueType: 'decimal'` para decimais. A 3TonDataGrid exibe em vermelho os valores abaixo de zero, inclusive nos sumários dessas colunas. A regra usa o valor fornecido pelo `accessor`, vale também para células com formatação personalizada e aplica o vermelho do tema em desktop e celular. Zeros, valores positivos e células vazias usam as cores habituais.

## Ações e permissões

`onAdd` oferece a inclusão para o perfil autorizado. `recordActions.edit` e `recordActions.delete` indicam que o perfil pode alterar ou excluir registros elegíveis nessa lista. Use uma função para explicar o impedimento de uma linha em que a ação esteja indisponível. Retorne as ações aplicáveis em `actions(row)`, usando os IDs reservados `edit` e `delete`. A função `run` deve abrir o diálogo existente ou retornar a promessa da ação quando a própria ação faz a requisição.

```jsx
<MonettaGrid
  gridId="cadastros-exemplo"
  label="Cadastro de exemplo"
  rows={rows}
  columns={columns}
  toolbar={filtros}
  onAdd={canWrite ? () => abrirEditor({}) : undefined}
  recordActions={{
    edit: canWrite,
    delete: isAdmin ? () => 'Este registro possui vínculos ativos.' : false,
    defaultAction: canWrite ? undefined : 'view',
  }}
  actions={row => [
    { id: 'view', label: 'Consultar', run: () => consultar(row) },
    ...(canWrite ? [{ id: 'edit', label: 'Editar', run: () => abrirEditor(row) }] : []),
    ...(isAdmin && row.podeExcluir ? [
      { id: 'delete', label: 'Excluir definitivamente', run: () => pedirConfirmacao(row) },
    ] : []),
  ]}
  recordChange={recordChange}
  onRefresh={recarregar}
/>
```

A barra, o botão da última coluna, o menu de contexto e os atalhos resolvem as ações da tela pela mesma definição. O botão da última coluna e o clique direito apontam para a linha clicada. Em seleção múltipla, o clique direito preserva o grupo marcado se a linha já pertencer à seleção. A barra e os atalhos de registro exigem uma única linha selecionada na página atual. As caixas de seleção financeiras de lote seguem os fluxos das próprias telas.

Ações personalizadas podem declarar `id`, `icon`, `shortcut`, `visible(row)`, `disabled(row)`, `disabledReason` e `toolbar: true`. Use `listActions` para operações que recebem seu contexto da tela, como pagamento em lote ou exportação de uma consulta. Cada ação de lista recebe `id`, `label`, `onExecute` e, quando aplicável, `toolbar` e `disabledReason`. Ações da seleção entram em **Mais ações** assim que uma linha elegível é selecionada. As ações de lista têm acesso pelo mesmo menu.

O componente bloqueia novos acionamentos enquanto aguarda uma promessa retornada pela ação. O diálogo continua responsável pelo bloqueio do envio com `useMonettaActionState`, pelo tratamento da resposta e pelo fechamento. Abra a confirmação existente para excluir, cancelar, estornar ou liquidar. Preserve versões, chaves de idempotência, prévias e a seleção de alcance de parcelas e recorrências. Use os impedimentos fornecidos pela consulta quando disponíveis e apresente a resposta da API no diálogo. Vínculos verificados somente pelo servidor são confirmados no envio. [Design System](DESIGN_SYSTEM.md#confirmação-navegação-e-processamento)

`recordActions.preferEdit` faz Enter e duplo clique tentarem a edição disponível e recorrerem à ação padrão quando necessário. A Central Financeira usa essa opção e registra `Ctrl+Enter` na ação de liquidar para abrir a confirmação. Seu agrupamento opcional usa a coluna **Agenda de vencimentos**.

`aggregatable: false` desativa os sumários de uma coluna, inclusive os gravados em preferências. A Central Financeira aplica essa regra a **Valor pendente**, que reúne entradas e saídas.

## Marcação coletiva por coluna

Sempre que uma coluna da 3TonDataGrid possuir checkboxes destinados à seleção ou marcação de registros, deverá disponibilizar um checkbox no cabeçalho para marcação e desmarcação coletiva, respeitando os filtros, a paginação, as permissões e as regras de negócio. Colunas que alterem informações persistidas deverão habilitar explicitamente esse comportamento.

```jsx
const [marcados, setMarcados] = useState(() => new Set());
const coluna = {
  key: 'lote',
  label: 'Lote',
  width: 100,
  sortable: false, searchable: false, filterable: false, groupable: false,
  copyable: false, exportable: false,
  checkbox: {
    kind: 'selection',
    isChecked: (_row, id) => marcados.has(id),
    isRowVisible: row => row.podeParticiparDoLote,
    isRowCheckable: row => podeOperar && !row.bloqueado,
    rowLabel: row => 'Selecionar ' + row.descricao,
    header: { showCounter: true },
    onChange: evento => setMarcados(anteriores => applyCheckboxSelection(anteriores, evento)),
  },
};
```

`checkbox` desenha as caixas da coluna. Informe `kind: 'selection'` para marcação temporária e `kind: 'edit'` para edição direta de um atributo. Use `label` dentro da configuração para identificar uma coluna cujo título visual esteja vazio. `isRowVisible` oculta a caixa e `isRowCheckable` mantém a caixa visível e desabilitada. Ambas excluem a linha do lote e do contador de elegíveis. Edições diretas também respeitam `permissions.canEdit` e `canEditCell`.

`header: false` desabilita o cabeçalho para uma exceção documentada. Colunas de edição direta precisam de `header: {}` ou das opções de cabeçalho para habilitar o lote. Use `header: { confirmBulkChange: true }` quando o atributo persistido exigir confirmação de quantidade e campo. Booleans informativos continuam usando `valueType: 'boolean'`, e o editor inline convencional mantém a edição por célula.

O tooltip indica o alcance efetivo. De zero marcados o clique passa a todos marcados. O estado parcial também passa a todos marcados. De todos marcados o clique desmarca o alcance. Sem elegíveis, a caixa fica desabilitada. A tecla Espaço aciona a caixa em foco. O cabeçalho mantém ordenação, menu, redimensionamento e reordenação na área restante.

| `header.scope` | Alcance |
| --- | --- |
| `filtered` | Padrão. Conjunto recebido após filtros de negócio, pesquisa por tags, filtros de coluna e antes do corte da página local. |
| `page` | Apenas a página atual após os filtros aplicáveis. É o alcance efetivo no modo remoto quando o resultado completo ainda não está carregado. |
| `all` | Exige opção explícita e `allCheckboxRows` com todo o conjunto autorizado, antes dos filtros e da paginação. Sem esse conjunto, usa o resultado filtrado disponível ou a página remota. |

`onChange` recebe uma vez por ação `{ columnId, checked, scope, rowIds, rows, count }`. Uma alteração individual informa `scope: 'row'`. O evento coletivo inclui as linhas cujo valor muda. O chamador controla os valores por ID estável. `applyCheckboxSelection` aplica o evento a um `Set` em uma atualização. Para persistência, retorne a promessa de uma operação em lote e atualize os valores somente após sucesso. Falhas aparecem no aviso da grid. O serviço continua validando autorização, regras de negócio e integridade. Cada coluna mantém seu próprio estado.

`showCounter` exibe marcados e elegíveis no rodapé. Se houver linhas carregadas marcadas fora do alcance, também mostra o total no conjunto disponível. Os totalizadores de negócio podem derivar os valores do mesmo conjunto de IDs e das linhas recebidas de `renderSummary` ou `onFilteredRowsChange`. Cliques, ordenação, buscas e paginação mantêm as marcas fora do alcance. Use `useMonettaGridCheckRefresh` com a resposta autorizada para reconciliar as marcas em recargas bem-sucedidas. Em fonte parcial, a atualização da mesma consulta remove também linhas que saíram de seu resultado. Marcas de outras consultas são preservadas até que sua elegibilidade possa ser avaliada. Reinicie as marcas quando mudar o contexto do lote, como a conta de conciliação ou o mês da Central.

`selectionMode="multiple"` usa o mesmo cabeçalho e aceita `selectionHeaderCheckbox` com as opções de alcance e contador ou `false`. O clique dispara o `onSelectionChange` existente e, quando informado, `onSelectionBulkCheckChange` com o evento da coluna `_selection`. `isRowSelectable` limita a seleção nativa, inclusive o atalho existente Ctrl+A na página. Com `allCheckboxRows`, a grid também reconcilia marcas nativas que perderam a elegibilidade ou saíram do conjunto autorizado.

Na Central Financeira, **Simular** e **Lote** são seleções independentes. As contagens ficam no resumo da simulação e na ação de lote para preservar espaço para as linhas. O menu da simulação mantém os recortes por categoria e vencimento. Quando há marcas fora do filtro, também mantém as opções de substituir a seleção inteira por pendências filtradas ou limpá-la globalmente. As colunas **Lote** em Contas a Pagar e Contas a Receber, e **Conferir** na Conciliação Manual, preparam a seleção para o fluxo existente. A execução financeira continua na ação e confirmação correspondentes.

## Barra e atalhos

**Atualizar** aparece primeiro, somente com ícone, nas listas com recarga. Nas telas de competência, use `toolbarBeforeRefresh` para colocar **Filtros** e a limpeza antes da atualização. Depois vêm **Filtros**, **Limpar filtros** quando disponíveis, **Incluir**, **Alterar**, **Excluir** e as demais operações. À direita, **Exportar**, quando disponível, precede o grupo com **Ajustar todas as colunas**, **Mostrar/ocultar colunas**, **Agrupar colunas…**, **Alternar densidade** e os três pontos de **Mais opções do grid**. Esse grupo permanece visível e pode passar para a linha seguinte em larguras menores. Os três pontos abrem o menu completo de configuração da grid, incluindo quebra de linha, preferências e ajuda.

Em uma grid com até 880 px, as operações fixadas com `toolbar: true` ficam em **Mais ações**. O painel de tags continua acima da barra.

| Comando | Comportamento |
| --- | --- |
| Insert | Incluir, conforme a ação da lista |
| Enter | Alterar a linha selecionada ou abrir a ação explicitamente configurada em uma consulta |
| Delete | Abrir o fluxo de exclusão da linha selecionada |
| Duplo clique | Alterar a linha clicada ou acionar `defaultAction` quando a tela a define |
| F2 | Alterar. Uma célula editável mantém a edição inline |
| F5 | Atualizar quando a lista oferece a ação |
| Shift+F10 ou tecla de menu | Abrir o menu de contexto |
| Setas | Navegar. Em seleção simples, a navegação vertical também seleciona a linha |
| Ctrl+F | Focar a pesquisa por tags |

`recordActions.shortcuts` permite desativar `f2`, `refresh`, `contextMenu` (Shift+F10) ou `arrows`. Para duplicação, a tela pode definir `shortcut: 'Ctrl+D'` em uma ação elegível. Os comandos de registro respondem com foco na área de linhas. Campos de texto, pesquisa, editores inline, controles das células, portais e diálogos têm seu próprio teclado. A configuração de `defaultAction` usa o ID de uma ação retornada pela tela. Com Alterar configurado, Enter continua reservado para Alterar e o padrão explícito vale para duplo clique.

## Retorno à lista

Use `const [recordChange, reportChange] = useMonettaGridChange()` e passe `recordChange` à grid. Após sucesso, chame `reportChange('insert', id)`, `reportChange('edit')` ou `reportChange('delete', id)`, feche o diálogo quando apropriado e recarregue os dados. Informe `loading` durante toda a recarga e mantenha os dados exibidos da mesma consulta.

A inclusão seleciona e revela o registro na página exibida. Em uma lista agrupada, a grid pode expandir o grupo que contém o novo registro. Quando a API retorna um identificador de documento e a grid apresenta parcelas, use `recordActions.matchesInsert(row, id)` para localizar a primeira linha correspondente na ordem exibida. A alteração preserva a seleção por ID. A exclusão seleciona o próximo ID sobrevivente, o anterior ou limpa a seleção quando a página fica vazia. Se a paginação recuar porque a última página deixou de existir, a seleção recai na última linha da página válida. O foco retorna à grid quando continua no mesmo contexto. A recarga preserva a consulta atual e a seleção de inclusão se limita à página exibida.

## Telas revisadas

| Área | Operações reutilizadas |
| --- | --- |
| Cadastros, contas, cartões, categorias e demais tabelas auxiliares | Inclusão, edição, exclusão administrativa, consulta, inativação e reativação |
| Usuários | Adicionar membro e editar acesso de outro membro |
| Compras à Vista | Nova compra, consulta, alteração e cancelamento |
| Despesas, Receitas, Contas a Pagar e Contas a Receber | Inclusão, edição, exclusão autorizada, consulta do documento e da série, histórico, duplicação, pagamento, recebimento, baixa, estorno e reprogramação conforme a tela |
| Despesas e Receitas Recorrentes e calendário | Inclusão, edição, exclusão autorizada, duplicação, consulta, ações do ciclo de vida, operações de calendário e CSV existente |
| Transferências, Extrato e Conciliação | Inclusão e manutenção de agendamentos, ajuste de saldo e conferência de movimentos conforme a tela |
| Meus cartões, Compras Parceladas, Faturas, Compromissos Futuros e seus detalhes | Compra, consulta, gestão de faturas, pagamento, estorno, vínculo de parcelas, previsões, projeção e operações de anexos |
| Planejamento, objetivos, simulador, Dashboard e consultas em diálogos | Operações já oferecidas em cada lista. Consultas e prévias sem ação mantêm filtros, pesquisa, ordenação e exportação |

**Meus cartões** apresenta um resumo do cartão sem grid principal. A inclusão e o ajuste do limite permanecem no cabeçalho da página. Em **Compras à Vista**, Cancelar compra mantém sua própria confirmação e fica entre as ações operacionais.

## Evolução da recuperação de operações

Os comandos financeiros que já gravam a chave de idempotência continuam recuperáveis pelo protocolo existente. Em cadastros comuns e exclusões que não gravam essa chave, uma perda de resposta exige consultar a lista ou a auditoria antes de reenviar. Uma evolução é disponibilizar a consulta do resultado de uma intenção entre sessões, com o mesmo escopo de família e usuário. [Integridade e retomada de operações](DESIGN_SYSTEM.md#integridade-e-retomada-de-operações)

## Arquivos da implementação

| Área | Arquivos |
| --- | --- |
| Composição e controlador | `frontend/shared/components/3TonDataGrid/MonettaGrid.jsx`, `3TonDataGrid.tsx`, `types.ts`, `hooks/useGridController.ts`, `hooks/useGridKeyboard.ts`, `utils/keyboard.ts` |
| Barra e menus | `components/GridToolbar.tsx`, `GridHelpDialog.tsx`, `GridMenuEntries.tsx`, `gridMenuTypes.ts`, `menuItems.tsx`, `GridRowActionButton.tsx` |
| Resolução e seleção | `hooks/useGridRecordActions.tsx`, `hooks/useRecordChange.ts` |
| Integrações | `frontend/Cadastros.jsx`, `Cartoes.jsx`, `ComprasVista.jsx`, `Configuracoes.jsx`, `FaturasCartoes.jsx`, `Financeiro.jsx`, `Inteligencia.jsx`, `Planejamento.jsx`, `Recorrencias.jsx`, `Titulos.jsx`, `recorrencia/Calendario.jsx` |
| Documentação e teste | `DATA_GRID.md`, `DESIGN_SYSTEM.md`, `PADROES_UI_UX.md`, `backend/test/grid-actions-interface.test.js`, `backend/test/fixtures/grid-actions.jsx` |
