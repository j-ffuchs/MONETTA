# Padrões de interface e navegação do Monetta

## Referência oficial

O SCOUNTAS em `C:\JFF\SCOUNTAS` é a referência oficial de interface, experiência de uso e navegação. Ele tem precedência sobre o DESPESAS nesses aspectos. A integração entre os projetos é conceitual. O Monetta mantém seu próprio código, dependências e identidade financeira.

A análise do SCOUNTAS percorreu os componentes React seguintes.

- `frontend/src/App.js` usa BrowserRouter, layout com AppBar e Drawer persistente no desktop e temporário em telas estreitas, grupos expansíveis, identificação por pathname, permissões e ações de sessão no cabeçalho.
- `components/ui/PageShell.js` oferece coluna flexível, espaçamento e preenchimento da altura disponível. `components/cadastros/ResourcePage.js` reúne título, filtros, grid, fluxo de inclusão e edição e feedback da operação.
- O SCOUNTAS orienta o uso da grid junto aos filtros e ao layout da tela. O Monetta mantém cópias próprias do `3TonDataGrid` e do `TagSearchPanel`, adaptadas do 3Ton Desktop ao tema e aos contratos do Monetta.
- `components/Dialog.js` organiza título, corpo rolável, rodapé de confirmação e aviso de alterações pendentes. `theme/theme.js` centraliza Manrope, espaçamento de 4 px, estados, cores e bordas. `theme/AppThemeProvider.js` troca o tema. O Monetta conserva a preferência por usuário no backend. `components/cadastros/CadastroPages.js` já usa o input nativo de cor em Seções. O Monetta combina esse controle com uma paleta acessível.

## Menus e rotas

**Movimentações → Central Financeira** usa a rota `/movimentacoes/central-financeira`. Os indicadores do período ficam acima das abas e abrem modais de composição com `MonettaGrid`. A aba inicial **Lançamentos** reserva a altura para a grid. O rodapé de simulação aparece quando o modo é ativado. A aba **Fluxo de caixa projetado** compartilha o período e aceita acesso direto com `?aba=fluxo-caixa`. O botão **Filtros** inicia a barra da grid e a atualização manual fica disponível em **Mais ações**. [Central Financeira](CENTRAL_FINANCEIRA.md)

Use rótulos em português e caminhos em minúsculas, sem acentos e com hífens. O agrupamento abre e fecha no menu. Uma URL direta, a atualização do navegador e o histórico do navegador sincronizam a seleção com a rota. A página ativa recebe `aria-current="page"`, e o grupo correspondente fica destacado. O botão do cabeçalho recolhe a barra no desktop e abre a gaveta em telas estreitas. A gaveta fecha ao selecionar uma tela.

- **Dashboard** · Visão geral `/`.
- **Cadastros** · sob `/cadastros/`, Bancos `bancos`, Tipos de contas `tipos-conta`, Contas financeiras `contas-financeiras`, Categorias e subcategorias `categorias`, Tipos de pagamento `tipos-pagamento`, Cartões de crédito `cartoes-credito`, Pessoas e estabelecimentos `contrapartes`, Centros de custos `centros-custo` e Tags `tags`.
- **Movimentações** · sob `/movimentacoes/`, Compras à Vista `compras-a-vista`, Despesas `despesas`, Receitas `receitas`, Contas a pagar `contas-a-pagar`, Contas a receber `contas-a-receber`, Despesas Recorrentes `despesas-recorrentes`, Receitas Recorrentes `receitas-recorrentes`, Transferências `transferencias`, Extrato financeiro `extrato` e Conciliação bancária `conciliacao`. Despesas reúne as parcelas diretas e uma linha por documento no cartão. Contas a pagar reúne parcelas diretas e faturas consolidadas. O indicador de origem e as ações contextuais permitem navegar entre títulos, documentos, faturas e séries.
- **Cartões de crédito** · sob `/cartoes/`, Meus cartões `meus-cartoes`, Faturas `faturas`, Compras parceladas `compras-parceladas` e Compromissos futuros `compromissos-futuros`. O cadastro edita os dados do instrumento. Meus cartões consulta limite e posição.
- **Faturas de Cartões** · em Movimentações, `/movimentacoes/faturas-cartoes` gerencia lançamentos, previsões, conciliações e pagamentos da família. A consulta por cartão permanece disponível em `/cartoes/faturas`. Contas a pagar e o Dashboard apontam para a gestão em Movimentações.
- **Configurações** · Usuários em `/configuracoes/usuarios`, para administradores, e Preferências em `/configuracoes/preferencias`. A atribuição dos perfis atuais ocorre no formulário de usuário.

Cada funcionalidade principal tem rota, submenu, título e componente React de página próprios. Cadastros com o mesmo comportamento delegam ao componente de recurso compartilhado. Use abas somente para seções complementares de uma mesma entidade. Use atalhos do Dashboard para levar à rota canônica da operação. Adicione novas opções ao mapa em `frontend/navigation.js` quando houver uma página funcional.

### Planejamento disponível

- **Planejamento** · sob `/planejamento/`, Fluxo de caixa `fluxo-caixa`, Calendário financeiro `calendario-financeiro`, Previsões financeiras `previsoes-financeiras`, Provisões financeiras `provisoes-financeiras`, Orçamento mensal `orcamento-mensal`, Notificações `notificacoes` e Assistente de planejamento `assistente`.

- **Planejamento** · sob `/planejamento/`, Metas financeiras `metas-financeiras`, Simulador de compras `simulador-compras`, Comparar cenários `comparar-cenarios`, Poder de compra `poder-de-compra`, Histórico de decisões `historico-decisoes`, Lista de desejos `lista-desejos` e Gestão de dívidas `gestao-dividas`.

As preferências pessoais do simulador ficam em **Configurações → Monetta Decision**, em `/configuracoes/monetta-decision`. A interface de projeção reutiliza o motor descrito em [Monetta Decision](MONETTA_DECISION.md).

### Destinos das fases seguintes


- **Gerencial** · sob `/gerencial/`, Análise de receitas `receitas`, Análise de despesas `despesas`, Análise por categoria `categorias`, Análise por conta `contas`, Análise por banco `bancos`, Análise por tipo de pagamento `tipos-pagamento`, Evolução financeira `evolucao-financeira`, Patrimônio líquido `patrimonio-liquido` e Comparativo entre períodos `comparativo-periodos`.
- **Configurações** · sob `/configuracoes/`, Perfis e permissões `perfis-permissoes`, Parâmetros financeiros `parametros-financeiros`, Auditoria `auditoria` e Backup `backup`.

## Componentes

- `Workspace` em `frontend/ui/Workspace.jsx` recebe grupos, caminho, usuário e ações de tema e sessão. Possui cabeçalho, menu e localização. Exemplo de grupo em `visibleNavigation(user)`. O controle visual de acesso complementa a autorização da API.
- `Page` e `Feedback` em `frontend/ui/Page.jsx` estruturam o título, ações e estados. Use `<Page title="Categorias">` com os controles específicos da tela.
- `MonettaGrid` compõe o `3TonDataGrid` e o `TagSearchPanel` em `frontend/shared/components`. Use a composição em toda grid de registros, incluindo cadastros, consultas, movimentações, relatórios e modais. Mantenha componentes genéricos de tabelas no interior da implementação compartilhada e documente qualquer exceção. Use `Status` em `frontend/ui/Status.jsx` para os indicadores.
- Use `RecordDialog`, `MonettaButton`, `MonettaActionBar` e `MonettaConfirmDialog` para rodapés, ações e confirmações. Informe `dirty` e `busy` nos editores. A saída fica no fim da ordem visual e de teclado. Consulte o [Design System](DESIGN_SYSTEM.md) para os atalhos, estados e exemplos.
- `DeleteDialog` reutiliza `ConfirmDialog` para exclusão definitiva. Identifique o registro, descreva o efeito da remoção e mantenha o foco inicial em Cancelar. Mantenha a mesma confirmação na barra, no menu da linha e no teclado. Exiba no diálogo os impedimentos retornados pela API.
- O formulário financeiro reutiliza os campos de inclusão em documentos editáveis e apresenta descrição e observações na edição restrita. O diálogo de detalhes apresenta o motivo do bloqueio e usa os mesmos indicadores da lista.
- Em Receitas Recorrentes, **Alterar período** fica no menu da série. O diálogo exibe as competências inicial e final e pede confirmação após a prévia do impacto nos lançamentos.
- Na inclusão e duplicação de despesas e receitas recorrentes com término, agrupe **Mês/ano inicial**, **Nº de prestações** e **Mês/ano final** nessa ordem. A quantidade é opcional e calcula o término pela periodicidade, contando o mês inicial como a primeira prestação. Ao editar o mês final, limpe a quantidade e use a data informada. Em séries sem término, exiba apenas o mês inicial.
- Use `FormRow` para agrupar campos relacionados. A partir do breakpoint `sm`, os campos ocupam duas ou três colunas de largura proporcional. Em telas menores, os campos são empilhados na ordem de leitura. Cartões agrupam os dias e os limites, a bandeira e os quatro últimos dígitos, as compras no fechamento e a modalidade de controle, e o gasto mensal planejado e seu alerta. Contas agrupam cheque especial e saldo mínimo. Receitas e despesas agrupam as datas de ocorrência, competência e primeiro vencimento quando aplicável.
- Contas a pagar e a receber reúnem os atalhos de situação e prazo e os demais filtros no diálogo. Situação financeira e prazo são chips distintos nas linhas. A consulta aceita `?titulo=<id>` e abre o título ao navegar de um alerta. Prévia de lote e histórico usam `MonettaGrid` com identificadores próprios.
- Em Extrato e Conciliação, o diálogo reúne conta, período e situação. A data final padrão é a data de abertura da tela. Os indicadores ficam acima da grid e as ações operacionais permanecem na barra de ferramentas.
- `ColorPicker` e `ColorSwatch` em `frontend/ui/ColorPicker.jsx` centralizam seleção e exibição de cores. Exemplo `<ColorPicker value={cor} onChange={setCor} allowEmpty />`. Escolher uma amostra aplica a cor, o controle nativo seleciona cor personalizada, a restauração aplica `defaultColor` e a remoção usa o valor vazio. A API persiste `#RRGGBB` ou nulo. A amostra inclui borda, rótulo acessível e tooltip com o código.

### Seleção de registros relacionados

> Sempre que for necessário implementar um campo de seleção de registros relacionados ou chaves estrangeiras no Monetta, deverá ser utilizado o componente compartilhado de seleção pesquisável. O componente deverá permitir digitação, pesquisa em qualquer posição do texto, pesquisa por múltiplas palavras, ignorar maiúsculas, minúsculas e acentuação, mantendo a integridade da chave estrangeira selecionada.

Use `MonettaLookup` de `frontend/ui/MonettaLookup.jsx`. O componente usa o `Autocomplete` do Material UI, com a altura e os tokens dos campos pequenos. Abra as opções pelo campo, pela seta ou pelo teclado. A busca começa na digitação e exige que todos os termos estejam na descrição, em qualquer ordem. As setas percorrem as opções, Enter confirma a opção destacada, Esc fecha a lista e Tab avança no formulário. Ao sair sem confirmar, o campo restaura a descrição da seleção anterior ou fica vazio.

- `options` recebe registros com `{id, nome}`. `getOptionLabel` permite compor uma descrição com campos do registro, como na parcela de origem de um estorno. A comparação usa `id`. `filterOptions` permite fornecer um filtro específico quando necessário. Prefira filtrar a elegibilidade em `options` para preservar a pesquisa padrão.
- `value` e `onChange` trabalham com o identificador ou com `''` quando o campo está vazio. Use `defaultValue` quando o formulário só precisa ler a seleção no envio. Com `multiple`, use um array de IDs. Se houver `name`, `FormData` recebe somente IDs confirmados e campos de seleção múltipla podem ser lidos com `getAll(name)`. O texto de pesquisa fica separado do valor do formulário.
- `label` identifica o campo e `placeholder` pode explicar o estado vazio. `required` exige um registro válido no envio. O botão **Limpar seleção** aparece por padrão nos campos opcionais preenchidos. `clearable` pode ajustar esse comportamento. `disabled` impede interações e omite o campo do envio. `readOnly` exibe a seleção e conserva seu valor no envio. Use `error` e `helperText` para mensagens do formulário.
- As telas carregam as listas autorizadas pelos endpoints de opções existentes e passam `loading` enquanto aguardam. Use `options={undefined}` antes da primeira resposta e o mecanismo de erro da tela se a consulta falhar. Envie a seleção atual junto às opções elegíveis quando a regra permitir preservar um vínculo histórico. O componente resolve o rótulo do valor inicial assim que as opções chegam. A pesquisa local evita novas requisições a cada tecla. Avalie pesquisa no servidor quando o volume medido justificar, com debounce de cerca de 300 ms, limite de resultados, equivalência da busca por termos, cancelamento ou descarte de respostas obsoletas e estados de erro e carregamento.
- Mantenha as dependências no formulário. Ao trocar o credor, chame a regra de categoria padrão com o ID confirmado. Ao trocar uma natureza que restringe a conta, limpe a conta selecionada e recalcule as opções. Se o formulário usar prévia ou confirmação de descarte, atualize esses estados no `onChange` do lookup.

```jsx
<MonettaLookup name="categoria_id" label="Categoria" required
  options={categoriasElegiveis} value={categoriaId} onChange={setCategoriaId}/>

<MonettaLookup name="contraparte_id" label="Credor" defaultValue={registro.contraparte_id}
  options={credores} loading={carregandoCredores} error={Boolean(erroCredores)} helperText={erroCredores}
  onChange={creditor.escolher}/>
```

Use seletores convencionais para opções fixas como situação, perfil, periodicidade, natureza, calendário e horizonte de projeção. Mantenha caixas de seleção para selecionar linhas de um lote ou marcar opções booleanas. Quando a entidade, o contexto e a permissão permitirem, habilite o cadastro integrado no próprio lookup. Use os predicados de elegibilidade da origem para validar e incorporar a opção após a gravação. Consulte [Cadastro integrado pelo MonettaLookup](LOOKUP.md). A pesquisa com tags e os controles nativos da grid seguem seus próprios padrões.

## Padrões visuais

- Use Material UI, Manrope e os tokens de `frontend/ui/theme.js`. Use a malha de 4 px, títulos semânticos, ícones Material, bordas discretas e cores semânticas no tema. Botões primários representam a ação principal. Ações de linha ficam no menu do registro.
- Use contêiner flexível com `minHeight: 0` e `minWidth: 0`. O cabeçalho fica fixo na área de linhas e a barra de ferramentas e a paginação permanecem fora dela. Quando falta espaço, a grid apresenta cada registro em duas colunas de campos rotulados, com os cabeçalhos de ordenação acessíveis em uma faixa horizontal. Em janelas baixas, a área principal permite rolagem para alcançar os controles.
- Formulários usam rótulos persistentes e mensagens próximas à ação, com rolagem no corpo do diálogo. Valide dados e permissões no backend. Para ação relevante ao histórico, use um diálogo explícito e preserve as condições financeiras existentes.
- Use status com texto, mesmo quando houver cor. Para listas vazias, informe que nenhum registro corresponde à consulta. Exiba carregamento, erro e sucesso. Formate valores em reais e datas em português do Brasil.
- Use `ColorPicker` em todo campo de cor. Bancos, tipos de conta, contas financeiras, categorias e subcategorias, tipos de pagamento, cartões, contrapartes, centros de custos e tags usam a mesma implementação.

## Grids e pesquisa

Centralize as melhorias no `3TonDataGrid`, no `TagSearchPanel` ou na composição `MonettaGrid`. Use um único painel de pesquisa por grid.

Configure as operações do registro na composição para compartilhar permissões, confirmações e execução entre a barra, os menus, o teclado e o duplo clique. [Uso do MonettaGrid](DATA_GRID.md)

O `TagSearchPanel` exibe uma lupa à esquerda para identificar o campo de pesquisa.

Colunas com checkboxes de seleção usam a marcação coletiva no cabeçalho. A seleção respeita os filtros e a paginação. Colunas que editam atributos persistidos habilitam o comportamento explicitamente. [Marcação coletiva por coluna](DATA_GRID.md#marcação-coletiva-por-coluna)

### Diálogo de filtros

Toda tela com filtros de negócio, como período, conta, cartão e situação, deve usar o diálogo **Filtros**, conforme Contas a Pagar e Contas a Receber. A regra vale para novas telas e manutenções. Use `FilterDialog` de `frontend/ui/FilterDialog.jsx` na propriedade `toolbar` do `MonettaGrid`. Para consultas resumidas ou seções cujo resultado ainda não foi aberto, coloque o botão junto ao título ou à ação da seção. Dispense linhas permanentes de filtros específicos. O `TagSearchPanel` e os controles nativos do `3TonDataGrid` são exceções e permanecem acessíveis na interface. Somente **Cartões de crédito → Faturas** (`/cartoes/faturas`) mantém os filtros de cartão e situação visíveis na página, conforme solicitado para essa consulta.

- Declare os valores padrão da tela em `defaults`, inclusive valores preenchidos automaticamente. O botão conta somente os campos cujo valor aplicado difere do padrão.
- O diálogo abre com os valores aplicados. **Aplicar filtros** atualiza a consulta, fecha o diálogo e volta à primeira página. Passe `pageResetKey` de `useFilters` em grids locais. Nas remotas, reinicie a página no mesmo fluxo que atualiza os filtros aplicados.
- **Limpar filtros** no diálogo restaura o rascunho aos padrões. **Cancelar**, **Fechar** e `Esc` descartam o rascunho. O atalho **Limpar filtros da tela** aplica os padrões imediatamente. As tags e os filtros nativos continuam disponíveis e combinam com os filtros de negócio.
- Reutilize `FormRow` para agrupar campos. O diálogo ocupa a tela em larguras estreitas, permite rolar os campos e mantém o rodapé de ações à vista. Reserve a altura liberada para as linhas da grid.

### Pesquisa local

Forneça o conjunto completo que atende aos filtros de negócio. A composição aplica as tags a esse conjunto e o 3TonDataGrid ordena, pagina e conta os resultados. Colunas pesquisáveis participam da busca geral e da escolha por campo. Use `accessor` para valores derivados, `valueType` para datas, números e valores monetários, e `textValue` para o rótulo pesquisável de apresentações personalizadas. Use `searchFields` para incluir campos como observações sem acrescentar colunas visíveis.

```jsx
const {filters, applyFilters, pageResetKey} = useFilters(defaults);
const {inicio, fim, contaId} = filters;

<MonettaGrid
  gridId="movimentos-receitas"
  label="Receitas"
  rows={filtrarReceitas(receitas, {inicio, fim, contaId})}
  columns={[
    { key: 'descricao', label: 'Descrição', compact: true },
    { key: 'valor', label: 'Valor', valueType: 'currency' },
    { key: 'vencimento', label: 'Vencimento', valueType: 'date' },
    { key: 'conta', label: 'Conta', accessor: row => contas.get(row.conta_id)?.nome },
  ]}
  searchFields={[{ key: 'observacoes', label: 'Observações' }]}
  pageResetKey={pageResetKey}
  defaultSorting={[{ columnId: 'vencimento', direction: 'desc' }]}
  actions={row => [{ label: 'Consultar', run: () => abrirDocumento(row.documento_id) }]}
  toolbar={<FilterDialog values={filters} defaults={defaults} onApply={applyFilters}>
    {(draft, change) => <CamposDoPeriodo filters={draft} onChange={change} />}
  </FilterDialog>}
  renderSummary={rows => <TotalReceitas rows={rows} />}
  loading={carregando}
  error={erro}
  onRefresh={atualizar}
/>
```

Cada linha precisa de uma chave estável. Informe `getRowId` quando a chave for composta ou usar outro campo. Resolva as permissões e a situação do documento em `actions(row)` e mantenha as validações no serviço. O menu da coluna de ações e o menu contextual usam as mesmas ações da tela. Pré-visualizações e grids de diálogo podem usar `fillHeight={false}`.

O painel confirma os termos com Enter, combina as etiquetas ativas e aceita frases entre aspas, exclusões com `-` ou `<>`, valores como `>R$ 1.234,56` e datas como `29/02/2020`, `02/2020`, `HOJE` e `ONTEM`. Digite `=` para escolher um campo. `Ctrl+F` foca o painel a partir da grid, `Ctrl+Z` desfaz uma alteração nas tags da sessão e `*` limpa as etiquetas com Enter. A barra pode sugerir nomes e descrições dos registros carregados. Aspas mantêm a frase como um termo contínuo para busca por trecho.

### Pesquisa e paginação no servidor

Os cadastros usam `useCatalogGrid(api, tipo)` e compartilham a lista de campos permitidos com o servidor em `shared/catalog-grid.mjs`. A composição envia as etiquetas ativas em `search.onChange`, e a grid usa `dataMode="server"` com `searchTagsMode="server"`.

```jsx
const { status, onStatus, onSearch, reload, loadAll, ...grid } = useCatalogGrid(api, tipo);

<MonettaGrid
  {...grid}
  gridId={`cadastros-${tipo}`}
  label={titulo}
  columns={colunas}
  pageResetKey={status}
  searchFields={catalogSearchFields(tipo)}
  search={{ onChange: onSearch, limits: serverTagLimits }}
  dataMode="server"
  searchTagsMode="server"
  pageSizeOptions={catalogPageSizes}
  multiSort={false}
  onRefresh={reload}
  loadAllRowsForExport={loadAll}
  loadAllRowsForGrouping={loadAll}
  toolbar={<FilterDialog values={{status}} defaults={{status:'todos'}} onApply={next => onStatus(next.status)}>
    {(draft, change) => <CampoSituacao value={draft.status} onChange={value => change('status', value)} />}
  </FilterDialog>}
/>
```

A API recebe `pagina`, `tamanho`, `ordenar`, `ordem`, `situacao` e `tags` serializadas como JSON. Exemplo de etiqueta `{"columnId":"saldo_atual","tipo":"F","operador":">=","valor":"100,50"}`. Cada termo usa um parâmetro, e o servidor escolhe campos e operadores de listas permitidas. A autorização da sessão delimita a família. O PostgreSQL filtra antes de contar e paginar. `integral=1` consulta o conjunto autorizado e filtrado em uma leitura para exportação e agrupamento. O contrato original de `busca` por nome permanece disponível. Alterações nas tags aguardam 250 ms, reiniciam a página e cancelam requisições anteriores. O modo remoto aceita até 12 etiquetas de 120 caracteres.

### Preferências

O provedor da sessão injeta o usuário e a rota no repositório de preferências do Monetta. Cada `gridId` identifica um layout estável. O navegador guarda largura, ordem, visibilidade, ordenação, tamanho da página, densidade e apresentação. O menu **Mais opções do grid** oferece restauração do padrão e remoção das preferências pessoais. As etiquetas ficam na sessão da tela e são preservadas nas atualizações da lista. Um layout salvo está disponível no navegador em que foi configurado.

## Checklist obrigatório

- [ ] A funcionalidade tem agrupamento, submenu, URL, página e título próprios.
- [ ] A navegação direta, recarga e histórico selecionam a rota corretamente.
- [ ] A tela segue o SCOUNTAS e reutiliza estrutura, filtros, 3TonDataGrid, TagSearchPanel, diálogos e seletor de cores.
- [ ] A grid possui identificador estável e pesquisa todos os registros elegíveis, inclusive quando a paginação é remota.
- [ ] Os filtros de negócio ficam no diálogo, voltam à primeira página ao aplicar e combinam com a pesquisa por tags.
- [ ] Ações, foco, confirmação, carregamento, vazio e erros estão contemplados.
- [ ] Os temas claro e escuro e a largura móvel foram verificados.
- [ ] A área útil, o rodapé da lista e os controles permanecem acessíveis.
- [ ] A interface respeita permissões, validações e regras financeiras.
- [ ] O padrão ou rota nova está documentado e lint, build e testes aplicáveis passaram.




## Filtro rápido de competência

Use [MonettaCompetenciaFilter](COMPETENCIA.md) em um bloco no cabeçalho para recorte mensal. Alinhe-o à direita do título na mesma linha quando houver espaço. Use o contorno no bloco e indique o foco do campo de mês e ano com um sublinhado. O campo padrão usa “Competência” como nome acessível. Nas telas de títulos, o rótulo visível “Vencimento” identifica a data usada na grade. Os intervalos de competência e realização aplicados no diálogo aparecem no cabeçalho. Em Faturas de Cartões e em Cartões de crédito → Faturas, o filtro rápido usa “Mês de referência” como nome acessível e recorta pelo vencimento. Em telas estreitas, permita a quebra de linha dos controles.
