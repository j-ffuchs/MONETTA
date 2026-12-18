# Filtro rápido de competência

Use `MonettaCompetenciaFilter` em um bloco no cabeçalho de toda listagem com recorte de competência. Passe o bloco em `Page.actions` para alinhá-lo à direita do título quando houver espaço. O componente usa os controles e o tema do Monetta, com navegação por teclado e quebra de linha em telas estreitas.

```jsx
const [competencia, setCompetencia] = useCompetencia(user, 'despesas');
const period = new URLSearchParams(competencyParams(competencia));
const query = useFinancialQuery(api, 'financeiro/despesas' + (period.size ? '?' + period : ''), revision);

<Page title="Despesas" actions={<MonettaCompetenciaFilter value={competencia} onChange={setCompetencia} />}>
  <MonettaGrid gridId="despesas" label="Despesas" columns={columns}
    rows={(query.data ?? []).filter(row => matchesCompetency(row.competencia, competencia))}
    pageResetKey={String(period)} loading={query.loading} error={query.error} />
</Page>
```

`value` usa `month` em YYYY-MM e `mode` com `month`, `all`, `range` ou `previous`. A faixa personalizada usa `from` e `until`, em YYYY-MM-DD. `onChange(next)` recebe o novo estado completo. `allowAll`, `showNavigation` e `showCurrentMonth` são opções booleanas ativadas por padrão. `label` configura o nome acessível. Use `showLabel={false}` para ocultar o rótulo visível. `minMonth` e `maxMonth` permitem restringir o intervalo aceito pela tela. `useCompetencia` inicia no mês civil local e usa o armazenamento de sessão do navegador, isolado por família, usuário e tela. `Mês atual` reaplica o período corrente. O estado de inspeção de pendências é transitório.

O seletor é controlado e a página compõe seus parâmetros com filtros avançados. Informe a dimensão pelo `label` existente. Em Contas a Pagar e a Receber, use `label="Vencimento"` e `periodParams(value,'vencimento')`. O mês inicial e o atalho **Mês atual** usam o calendário de São Paulo. As preferências por vencimento têm uma chave de sessão própria para evitar reaplicar intervalos salvos com a semântica antiga. O diálogo edita o intervalo personalizado de vencimento e permite combinar competência e realização. No Orçamento Mensal, o intervalo personalizado usa a competência. Escolher um mês ou **Todos** substitui a faixa personalizada do seletor. Limpar os filtros adicionais preserva o período. Em títulos, **Restaurar filtros padrão** limpa os adicionais e volta ao mês atual.

A API usa datas parametrizadas. Use `competenciaDe` inclusivo e `competenciaAntes` exclusivo no mês. Use `competenciaAte` inclusivo em intervalos personalizados. Quando a seleção for todos, omita os parâmetros para manter o contrato da listagem. Em telas com a paginação local atual, tags, ordenação, totalizadores e exportação operam sobre o conjunto filtrado pela API. Inclua o período na chave de reinício da grid. Em futuras telas com paginação de servidor, aplique competência e tags no conjunto autorizado antes da paginação e calcule os totais sobre esse conjunto.

| Tela | Campo e consulta |
| --- | --- |
| Despesas e Receitas | Competência do documento, inclusive documentos gerados por recorrências. `GET /financeiro/despesas` e `GET /financeiro/parcelas`. |
| Compras à Vista | Competência do documento em `GET /financeiro/compras-vista`. O filtro avançado de ocorrência permanece disponível. |
| Contas a Pagar e a Receber | Vencimento registrado da parcela direta ou da fatura. Os dois endpoints usam `vencimentoDe`, `vencimentoAntes` e `vencimentoAte`. A competência do documento ou do ciclo da fatura só entra quando selecionada nos filtros avançados. |
| Gestão de Faturas de Cartões | Mês de referência derivado de `faturas_cartao.vencimento`. `GET /cartoes/faturas` aceita `vencimentoDe`, `vencimentoAte` e `vencimentoAntes`, além de `fatura` para links diretos. Os parâmetros `competencia*` conservam o recorte pelo ciclo. |
| Consulta de Faturas por cartão | Usa o vencimento nas faturas do painel. As ações operacionais usam o ciclo para identificar o destino de um vínculo. |
| Orçamento Mensal | Competência do plano em `GET /financeiro/orcamentos`, com o cálculo de consumo compartilhado com o planejamento. |
| Calendário financeiro | Competência do documento, referência da fatura pelo vencimento e data da agenda para transferências e planos. `GET /financeiro/planejamento` aplica os parâmetros `competencia*` somente em `calendario`. |
| Central Financeira | Abre por vencimento. Os filtros avançados permitem competência ou liquidação. O nome acessível do seletor identifica o tipo ativo. A opção de todos fica desativada porque a agenda e a projeção exigem um intervalo limitado. |

Em títulos, o aviso de vencidos anteriores considera filtros avançados, tags e filtros de coluna e soma o saldo residual. O atalho abre as pendências em uma consulta própria. Pagamentos e recebimentos são totalizados pelas datas efetivas. [Contas a pagar e a receber](CONTAS_A_PAGAR_E_RECEBER.md#operação-das-telas) detalha os escopos.

A vigência dos cadastros de recorrência, as datas de Extrato, Conciliação e Transferências e o horizonte de Compromissos Futuros conservam seus significados. Em telas com recorte mensal, associe o rótulo e os parâmetros à dimensão documentada.
