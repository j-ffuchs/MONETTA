# Cadastro integrado pelo MonettaLookup

Use `MonettaLookup` em campos de seleção de chave estrangeira. O componente pesquisa por trechos e palavras em qualquer ordem, ignora caixa e acentuação e confirma somente identificadores. Forneça a lista autorizada em `options` e informe `loading`, `error` e `helperText` quando a tela conduz a consulta. Sem `options`, uma entidade registrada carrega as opções pela API. Use `value` e `onChange(id, opção)` ou `defaultValue`. `name` disponibiliza os IDs em `FormData`. Nos campos múltiplos, o valor é um array de IDs. Em campos com descrições longas, reserve largura para o controle. A opção `wrapOptions` quebra as linhas das opções e disponibiliza o texto completo da seleção ao passar o ponteiro pelo campo.

## Cadastro pelo campo

Declare `entity`, `allowCreate` e, quando couber, `allowEdit`. O botão + abre o editor e a opção **Cadastrar** aproveita a busca sem resultados como nome. Ajuste o título da ação ao contexto com `createLabel` ou `editLabel`. `readOnly` e `disabled` desabilitam essas ações. `required` exige a seleção de um registro, e `clearable` controla a ação de limpar. `getOptionLabel` e `filterOptions` personalizam a apresentação e a pesquisa.

```jsx
<MonettaLookup entity="categorias" label="Categoria" name="categoria_id"
  value={categoriaId} onChange={setCategoriaId} required allowCreate allowEdit
  options={categoriasDeDespesa}
  filters={(registro, natureza) => registro.ativo && registro.natureza === natureza}
  context="Despesa" initialCreateValues={{natureza: 'Despesa'}}/>
```

Use a mesma elegibilidade de negócio na consulta de origem e em `filters`. O predicado avalia os registros retornados de inclusão e edição, inclusive quando foram gravados por outro lookup da mesma tela. `context` fornece dados ao predicado e `initialCreateValues` sugere valores no formulário. `onCreated` e `onUpdated` recebem o registro gravado e a opção da lista depois da confirmação e seleção. Regras como a categoria padrão do credor permanecem no `onChange` normal.

## Registro de entidades e persistência

Registre os catálogos e títulos em `frontend/ui/lookupRegistry.js`. Os catálogos usam o `CatalogEditor` convencional, os endpoints de cadastro e a permissão `movimentar` da família. O servidor valida as referências, registra a auditoria e fornece a versão exigida para edição. O `LookupModalProvider` organiza os diálogos e atualiza o cache em memória com a consulta autorizada de opções. A confirmação do backend antecede a seleção. Se o registro ficar fora do contexto ou a lista não puder ser atualizada, o componente informa o resultado e preserva a seleção anterior.

O diálogo compartilha foco, Escape, confirmação de descarte, processamento e rodapé com os demais editores. O registro de entidades abertas impede ciclos e cliques repetidos. O registro criado é independente do lançamento de origem. Em categorias, a inclusão integrada verifica nomes equivalentes na mesma família, natureza e categoria superior sob o bloqueio transacional existente. Quando a categoria equivalente é elegível, o editor oferece a seleção dela.

## Ações por contexto

- Despesas, receitas, títulos manuais, compras à vista e recorrências integram categorias e contrapartes. Os editores relacionados também oferecem a inclusão dos catálogos aplicáveis, como contas financeiras, meios de pagamento, cartões, centros de custo e tags.
- Os campos relacionados nos cadastros convencionais permitem abrir os editores registrados, como banco, tipo de conta e categoria padrão. Em Categorias, Natureza vem antes de Categoria superior. A busca lista categorias da natureza selecionada e a troca de natureza limpa o vínculo no formulário. A própria categoria superior usa seleção, pois recursão no cadastro da categoria fica no editor convencional.
- Categorias, contrapartes, bancos e centros de custo têm edição rápida nos campos habilitados. Tags múltiplas têm inclusão. Contas financeiras, cartões, tipos de conta e meios de pagamento têm edição em suas rotas próprias, pois podem afetar abertura, ciclo, classificação ou regras de liquidação.
- Rateios de fatura e campos de planejamento integrados permitem cadastrar categorias. Em baixas, estornos, transferências, consultas e filtros, os lookups selecionam registros dentro do recorte da operação. Documentos financeiros, parcelas e vínculos históricos seguem suas próprias telas e permissões.

## Arquivos da integração

- O componente, o registro e o provedor ficam em `frontend/ui/MonettaLookup.jsx`, `frontend/ui/lookupRegistry.js` e `frontend/ui/LookupModalProvider.jsx`. O provedor é montado em `frontend/src.jsx`.
- `frontend/CatalogEditor.jsx` é usado por `frontend/Cadastros.jsx` e pelos diálogos do lookup. `frontend/useCategoriaCredor.js` mantém a regra de categoria padrão.
- Os fluxos integrados passam por `frontend/Financeiro.jsx`, `frontend/ComprasVista.jsx`, `frontend/recorrencia/Formulario.jsx`, `frontend/recorrencia/CamposReceita.jsx`, `frontend/FaturasCartoes.jsx`, `frontend/Planejamento.jsx` e `frontend/Inteligencia.jsx`. Contas a Pagar e Contas a Receber reutilizam o editor de lançamentos.
- `backend/cadastros.js`, `backend/server.js` e `frontend/monettaApi.js` atendem a consulta por ID e o retorno de categoria equivalente. O banco de dados usa o esquema e o bloqueio transacional existentes.
- A cobertura está em `backend/test/lookup-catalog.test.js`, `backend/test/lookup-interface.test.js`, `backend/test/fixtures/lookup.jsx`, `backend/test/fundacao.test.js` e `backend/test/interface.test.js`.

Sempre que for criado um campo de seleção de chave estrangeira, use o lookup padronizado. Comboboxes e autocompletes isolados para essa finalidade exigem justificativa técnica documentada.

Sempre que a entidade permitir cadastro integrado e o usuário possuir as permissões necessárias, disponibilize a opção de inclusão rápida pelo próprio lookup.
