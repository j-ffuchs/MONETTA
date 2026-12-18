# Design System do Monetta

A interface usa Material UI, Manrope e o tema em `frontend/ui/theme.js`. A unidade de espaçamento é 4 px. Tipografia, elevação, bordas, breakpoints, estados de foco e cores semânticas partem do tema. Os botões de ação têm altura mínima de 38 px e de 44 px em telas estreitas. A saída usa cinza-azulado com contraste próprio nos temas claro e escuro. Consulte também [Padrões de interface e navegação](PADROES_UI_UX.md).

## Botões e rodapés

| Ação | Uso | Aparência |
| --- | --- | --- |
| `close`, `back`, `cancel` | Encerrar consulta, voltar à origem, abandonar operação em edição, respectivamente | Fundo neutro, ícones Fechar, Voltar e Cancelar |
| `save`, `add`, `edit`, `next`, `transfer` | Gravar, incluir, editar, avançar uma etapa e transferir | Primária e ícone correspondente |
| `saveAndNew` | Gravar e abrir uma inclusão vazia | Primária outlined |
| `confirm`, `pay`, `receive` | Confirmar, pagar, receber, liquidar | Sucesso |
| `attention`, `reverse` | Confirmar ação de atenção, estornar ou reverter | Atenção |
| `delete`, `cancelOperation` | Excluir ou cancelar efetivamente um registro | Perigo |
| `print`, `export`, `download`, `view`, `custom` | Ações secundárias e personalizações | Outlined por padrão |

`MonettaButton` aceita as propriedades usuais de `Button` do MUI. `action` escolhe ícone, tratamento e rótulo. Use `label` para completar o significado em contexto. `loading` mostra o indicador e impede nova interação com a ação. `loadingLabel` substitui a mensagem de processamento. `tooltip` adiciona informação complementar. `disabledReason` explica uma ação indisponível e permite alcançar a explicação por teclado. Condições essenciais também devem aparecer no conteúdo.

`MonettaActionBar` recebe `actions` com as propriedades dos botões e admite ações condicionais. Informe `id` se repetir semântica e rótulo na mesma barra. A barra alinha à direita, ordena a saída por último no DOM e permite quebra de linha sem modificar a ordem de TAB. `info` recebe texto, total ou saldo calculado pela tela. `busy` desabilita o conjunto. `sticky` é opção para rodapés de páginas roláveis. Em diálogos, o corpo rola e o rodapé fica fora da área de rolagem.

```jsx
<RecordDialog title="Editar cadastro" onClose={close} dirty={dirty} busy={busy} shortcuts
  actions={(form, requestClose) => [
    { action: 'save', type: 'submit', form, loading: busy, 'data-save-shortcut': 'save' },
    { action: 'cancel', onClick: requestClose },
  ]}>
  {(_, formId) => <Stack id={formId} component="form" onSubmit={submit}>
    <TextField required name="nome" label="Nome" onChange={() => setDirty(true)}/>
  </Stack>}
</RecordDialog>
```

O `RecordDialog` fornece um rodapé **Fechar** por padrão para consultas. Use `actions` para configurar o rodapé e `info` para conteúdo complementar à esquerda. Ações que afetam parcelas, recorrências e registros liquidados usam os alcances, as prévias e os impedimentos dos respectivos serviços. Deixe ações de perigo em confirmações próprias, identificando o registro e as consequências. A toolbar, os menus contextuais, os controles em linhas e o seletor de cor mantêm sua semântica local. A exportação permite cancelar explicitamente a leitura em progresso.

## Confirmação, navegação e processamento

`MonettaConfirmDialog` evolui `ConfirmDialog`. O alias continua disponível em `Page.jsx`, e `DeleteDialog` usa a variante de perigo. Informe `title`, `message` ou conteúdo, `onConfirm` e `onCancel`. Use `variant` com `confirmation`, `attention` ou `danger`. `label`, `cancelLabel`, `info`, `error` e `busy` permitem complementar o diálogo. A opção segura recebe o foco inicial. Em baixas, faturas e recorrências, o próprio formulário de confirmação apresenta os dados de origem e o alcance aplicável.

`useMonettaDirtyState` recebe o estado do editor. Ative `dirty` em mudanças confirmadas de campos e lookups, parcelas, seleções persistidas e anexos, conforme o formulário. Preserve a marca em erro e limpe após gravar ou descartar. O guardião de navegação usa o roteador para menu e histórico, e o navegador trata recarga e fechamento de aba com seu aviso nativo. `Esc` é tratado pelo diálogo ativo do Material UI, inclusive em diálogos aninhados. O filtro descarta seu rascunho quando cancelado. O formulário exibe as opções **Descartar alterações** e **Continuar editando** quando há alterações.

`useMonettaActionState` retorna `busy`, `begin()` e `end()`. Valide o formulário, obtenha o bloqueio com `begin()` e chame `end()` no `finally`. O bloqueio é imediato e protege envio pelo botão, Enter e atalhos. Passe `busy` ao diálogo para proteger o fechamento e preservar os campos durante a operação. Informe falhas no contexto da ação e mantenha os valores digitados.

Ative `shortcuts` apenas em gravações optativas. `Ctrl+S` aciona o botão que declara `data-save-shortcut="save"` e `Ctrl+Shift+S` aciona `data-save-shortcut="new"`, com a validação nativa. O diálogo ativo limita o alcance do atalho e o navegador conserva seus atalhos quando a tela não oferece a ação correspondente.

## Inclusão sequencial e retorno à listagem

- Em Compras à Vista, **Salvar e incluir outro** mantém a data, a conta e o meio de pagamento. Limpa valor, descrição, categoria, credor e observações. Após sucesso, gera outra chave e devolve o foco a Descrição.
- Em despesas, receitas e títulos manuais, a inclusão sequencial reabre com os padrões de um novo lançamento. Compras no cartão, prévias, pagamento ou recebimento imediato, baixas, transferências, estornos e operações em séries usam seus fluxos próprios.
- Mantenha a listagem montada enquanto o editor ou consulta estiver aberto e atualize a consulta em seu estado atual. Alterar filtros continua reiniciando a página. Preferências da grid persistem segundo o [padrão de grids](PADROES_UI_UX.md#preferências). Sair da rota pode encerrar o contexto transitório.
- Na grid, use a barra compartilhada para o CRUD e as ações da seleção. Os botões de registro usam `MonettaButton`, que mantém ícones, foco e explicações de indisponibilidade. A resolução de ação e o retorno à lista por ID seguem o [padrão do MonettaGrid](DATA_GRID.md).

## Integridade e retomada de operações

Comandos em `backend/financeiro.js` gravam a chave, a assinatura do conteúdo e o resultado na transação que realiza a movimentação. A chave é única por família. O bloqueio transacional por família serializa comandos concorrentes. Abertura de conta registra a chave e o vínculo à conta. Parcelas e recorrências mantêm restrições de integridade próprias. Esses mecanismos permitem dois lançamentos legítimos com descrição, valor e data iguais.

Em perda da resposta, `frontend/monettaApi.js` repete uma vez o comando coberto com o mesmo corpo, chave e escopo da sessão. O servidor reaproveita o resultado gravado. O cabeçalho opcional `X-Monetta-Operation-Scope` impede a repetição em outra família ou usuário se a sessão mudar. Se a resposta continuar incerta, o formulário orienta a recuperar o resultado repetindo os mesmos dados e a consultar o histórico antes de uma nova inclusão. O contexto de retomada é mantido na aba enquanto ela estiver aberta. Cadastros comuns e exclusões sem chave dependem de verificação da listagem após perda de comunicação. Um recurso futuro pode acompanhar operações em aberto entre sessões usando a chave emitida para cada intenção.

Use os componentes compartilhados em telas novas e registre exceções justificadas aqui. Valide teclado, contraste, temas, largura móvel, último campo em formulários extensos, permissões, falhas e repetição de envio.


