# Central Financeira

Acesse **Movimentações → Central Financeira**. A tela abre pelos vencimentos do mês atual. Use as setas, o seletor de mês compartilhado ou **Mês atual** para navegar. A seleção é mantida na sessão. A agenda e a projeção exigem um intervalo limitado. **Filtros** oferece intervalo personalizado, competência, liquidação, natureza, origem, situação, conta, cartão, categoria, contraparte, valor e condições de atenção. Os indicadores no topo abrem a composição dos saldos e da projeção acumulada. No recorte por vencimento, **Vencidos de períodos anteriores** apresenta o saldo em atraso fora do intervalo e abre os respectivos registros. Os controles de seleção e totais da grid aparecem no rodapé durante a simulação. Para agrupar, use **Agrupar colunas** e escolha **Agenda de vencimentos**.

Selecione uma linha ou abra seu menu de contexto para consultar a origem, alterar, liquidar ou consultar o histórico. Enter e duplo clique abrem a edição disponível ou a consulta. Ctrl+Enter abre a confirmação de baixa. Escape fecha o diálogo ou abre a confirmação de descarte quando há alterações. Delete usa a confirmação de exclusão do administrador. A tela trabalha com compromissos existentes e mantém as inclusões gerais nos módulos de origem.

## Origem e identidade

A API Express monta o serviço em `backend/central-financeira.js` dentro da transação da requisição. O serviço usa `titulos_financeiros_posicao` e a consulta de detalhes de `backend/titulos.js`. Parcelas diretas entram como `parcela-<id>`, incluindo documentos vinculados à Gestão de Dívidas. A parcela associada a cartão integra a composição de `fatura-<id>` e fica acessível ao consultar a fatura. O total confirmado do ciclo já incorpora a composição detalhada. A previsão de uma série recebe ID de natureza, série e competência. Ciclos esperados ainda sem registro usam cartão e competência na identidade.

Na consulta por competência, **Faturas da competência** totaliza os saldos dos ciclos do recorte da agenda. O indicador **Faturas no caixa até DD/MM** usa o vencimento como limite da projeção. Uma fatura do ciclo de dezembro com vencimento em janeiro entra nos totais da competência de dezembro e na projeção de caixa que alcançar seu vencimento em janeiro.

A resposta inclui `mes_referencia` para faturas. Valores monetários usam strings decimais, `numeric` no PostgreSQL e centavos inteiros nos cálculos. Ausência de valor é `null`. Valores efetivamente pagos e recebidos são somados pelas datas efetivas das baixas, dos estornos e das reversões, cada evento no seu próprio período. A série histórica de caixa usa os movimentos do razão. **Total a pagar com faturas** soma os indicadores **Total a pagar** e **Faturas de cartões**. Atrasos exigem saldo positivo e vencimento anterior ao dia civil de São Paulo. A tela usa `totalizadores_vencimento` para as obrigações do intervalo e `atrasos_anteriores` para as pendências anteriores. As pendências anteriores ainda participam da projeção financeira e o contrato existente de `totalizadores_periodo` continua disponível.

Durante a atualização entre versões, a tela também aceita a resposta com `totalizadores` e separa os atrasos anteriores usando os registros retornados pela agenda. A contagem de estimativas fica nos detalhes da projeção e na aba de fluxo de caixa.

## Faturas e recorrências

Cartões detalhados mostram os ciclos com lançamentos ou previsão. Cartões em modalidade **Consolidado** também mostram ciclos esperados do mês atual em diante, conforme o calendário do cartão. No modelo **Híbrido**, um lançamento detalhado ou uma previsão explícita fornece a evidência de existência de ciclo. Uma fatura **Prevista** mostra a estimativa em **Valor pendente**, considerando o maior valor entre a previsão informada e o saldo apurado. A estimativa adicional participa do fluxo projetado. O total a pagar considera os saldos apurados. Use **Confirmar valor da fatura** para efetivar o valor de uma previsão ou **Informar valor da fatura** para preencher um ciclo ainda sem valor. Confirme `0,00` quando o ciclo estiver sem composição e sem cobrança. O editor, a consulta da composição e o serviço de pagamento são os mesmos do módulo de faturas.

O motor existente calcula ocorrências ainda ausentes segundo vigências, suspensões, periodicidade e calendário de pagamento. Documentos já gerados, inclusive ocorrências canceladas, bloqueiam outra geração para a mesma série e competência. Uma previsão de cobrança recorrente em cartão aparece nas ocorrências previstas da fatura. O cálculo da estimativa usa o maior valor entre o incremento previsto da fatura e as ocorrências de cartão ainda ausentes no ciclo sem confirmação, evitando sobrepor essas projeções. A confirmação da geração revalida o valor e o vencimento e grava só a ocorrência selecionada, sob o bloqueio transacional da família.

## Baixas e integridade

Use **Pagar**, **Receber** ou **Pagar fatura** para revisar data, conta, meio e valor. Juros, multa e desconto seguem as regras das baixas diretas. Uma baixa parcial preserva o saldo residual. Em **Consultar histórico de liquidações**, selecione a baixa para estornar quando disponível. Os serviços originais revalidam vínculos e conciliação e gravam as reversões no histórico e no razão. A operação registra um fato financeiro informado pelo usuário.

Marque até 100 títulos da mesma natureza na coluna **Lote**. Revise os valores individuais, remova itens se precisar e informe as referências comuns. Na revisão, habilite as colunas de juros, multa ou desconto se precisar ajustar uma baixa direta. O comando de lote é atômico. O backend compara todos os saldos revisados com a posição atual e revalida cada baixa na mesma transação. Os comandos usam chaves idempotentes, bloqueio da família e a auditoria existente, com a Central identificada como origem. Administradores podem excluir documentos integrais elegíveis, sujeitos às restrições e aos relacionamentos originais.

**Liquidação sequencial** seleciona a próxima linha elegível da mesma natureza na lista filtrada e ordenada. As referências da última operação ficam sugeridas durante a sequência. Use Ctrl+Enter ou a ação da linha para abrir a próxima confirmação. Desative a opção para parar. Cada operação exige confirmação. Os filtros e as etiquetas permanecem ativos durante uma baixa, a consulta da origem ou a alternância entre abas. Preferências de layout, ordenação e agrupamento seguem o repositório do grid. Filtros favoritos, visualização inicial e modo sequencial são guardados localmente por usuário e família. O mês volta ao atual ao abrir a tela.

## Saldos e projeção

O saldo de cada conta é a soma dos movimentos do razão até a data efetiva de referência. A Central compartilha essa apuração com o cadastro de contas. O saldo inclui abertura, pagamentos, recebimentos, transferências efetivadas, ajustes, estornos e valores negativos. Limites de crédito e recebimentos pendentes ficam fora dos saldos realizados. As preferências vigentes da conta definem sua inclusão, inclusive em consultas históricas.

- **Saldo patrimonial financeiro** soma as contas marcadas com **Incluir no saldo consolidado**, configuração já disponível no cadastro.
- **Saldo financeiro disponível** soma as contas de uso livre marcadas com **Considerar no saldo disponível**. Desmarque essa opção para manter uma reserva fora do saldo de uso corrente. Benefícios têm uso vinculado e ficam fora do disponível. O saldo de uma conta inativa com recursos ou débitos continua sujeito às mesmas preferências de inclusão.
- A migração `020-saldo-disponivel.sql` habilita a nova opção para todas as contas existentes. **Incluir nas projeções** mantém sua função sobre a participação dos compromissos vinculados no fluxo geral. **Disponibilidade imediata** continua sendo usada no planejamento para identificar liquidez imediata.
- Clique em um saldo para consultar conta, instituição, tipo, saldo na referência, mínimo desejado e participação em cada total. O modal sinaliza saldo negativo ou abaixo do mínimo.

Para o mês atual ou futuro, **saldo projetado = saldo disponível hoje + receitas pendentes − despesas pendentes − faturas pendentes**. As parcelas de compras no cartão integram a fatura uma única vez. O cálculo usa o principal residual dos títulos e a parte estimada dos compromissos quando há previsão. Faturas sem valor completo e previsões estimadas sinalizam a qualidade do total. Compromissos sem conta continuam no total de uso livre quando elegíveis. Compromissos de benefício e os vinculados a contas com projeção geral desativada são tratados na consulta por conta.

O acumulado abrange vencimentos pendentes até a data final, incluindo atrasos e meses intermediários. A série diária concentra atrasos no dia atual. O menor saldo do período é o menor fechamento diário dentro do intervalo selecionado. A composição permite consultar cada origem, o resultado pelas datas de vencimento do intervalo e as obrigações vencidas anteriores já incluídas no acumulado. Os cartões usam o universo da família e o período, independentemente dos filtros da lista e da seleção.

Períodos encerrados usam o saldo realizado na data final e a série histórica do razão. O cadastro de obrigações fornece a posição atual, por isso a Central exibe pendências históricas como indisponíveis. A consulta limita a projeção futura a um ano.

Abra a aba **Fluxo de caixa projetado** ou use o endereço da Central com `?aba=fluxo-caixa`. O bloco **Resumo da projeção** fica à esquerda da lista diária e pode ser expandido acima dela em telas estreitas. As duas abas compartilham o período. A seleção de conta da projeção fica disponível nessa aba e a seleção dos lançamentos é preservada ao voltar.

O **Fluxo de caixa projetado** incorpora transferências agendadas e identifica seu efeito no resumo. O cartão de saldo projetado aplica a fórmula de receitas, despesas e faturas. Na aba, **Abaixo do saldo mínimo** lista as contas abaixo do limite desejado e **Risco de insuficiência por conta** abre a projeção por conta financeira. Essa consulta também está disponível em **Mais ações → Projeção por conta financeira** e mostra saldo, entradas, saídas, mínimo desejado e menor fechamento de cada conta. A consulta individual usa o vínculo informado no compromisso ou a conta vinculada ao cartão. Compromissos sem vínculo aparecem como não alocados e podem ser consultados na composição. O alerta considera também as insuficiências que ocorrem a caminho de um período futuro, mesmo com saldo geral positivo.

## Simulação de liquidações

Em **Simular liquidações**, use a coluna **Simular** ou o menu do rodapé para marcar todos os pendentes, somente despesas, receitas, faturas ou vencidos, ou para limpar a seleção. Os atalhos consideram todas as páginas do recorte filtrado. O rodapé soma os valores residuais conhecidos das linhas selecionadas no recorte. Previsões sem título ou parte confirmada, valores desconhecidos e registros liquidados ficam fora desses totais.

**Saldo simulado = saldo disponível hoje + receitas selecionadas − despesas selecionadas − faturas selecionadas**. Um saldo negativo recebe um aviso no rodapé. A simulação funciona também para o perfil de consulta e mantém a seleção de lote independente. A seleção é local e só calcula o cenário. A baixa continua na confirmação individual ou de lote.

Após pagar, receber ou estornar, a tela atualiza a consulta completa no mesmo mês, com os mesmos filtros e tags. Uma baixa sem diferença em uma conta disponível reduz o principal pendente e altera o saldo do razão no valor correspondente, preservando o saldo final projetado dentro do mesmo horizonte. Juros, multa e desconto alteram o valor efetivo do razão. As baixas parciais mantêm o principal residual. A reversão recompõe o saldo e a obrigação conforme a data efetiva do estorno.

## API e permissões

- `GET /api/v1/financeiro/central` recebe `de`, `ate`, `data`, `projecao_conta` e os filtros de negócio. Acrescenta `saldos`, `totalizadores_periodo`, `projecao_disponivel` e `projecoes_contas` à resposta de obrigações, liquidações, totalizadores filtrados e fluxo diário. Cada linha traz `grupo_pendente` e `saldo_simulavel` para totalização imediata em centavos. Usa a família da sessão e exige `consultar`.
- `POST /api/v1/financeiro/central_gerar_despesa` e `central_gerar_receita` recebem `chave`, `serie_id`, `competencia`, `vencimento` e `valor`. Exigem `movimentar` e validam a previsibilidade da ocorrência na série.
- `POST /api/v1/financeiro/liquidar`, `liquidar_fatura`, `liquidar_lote`, `estornar`, `reverter_pagamento` e `salvar_fatura` são os comandos existentes. A Central informa sua origem e, na baixa individual, o saldo esperado. Histórico e consulta de origem usam as rotas dos módulos responsáveis.

## Componentes e testes

A página usa `Page`, `MonettaGrid` com `3TonDataGrid` e `TagSearchPanel`, `FilterDialog`, `MonettaLookup`, `RecordDialog` e componentes compartilhados de botão e confirmação. Reutiliza `OperacaoTitulo`, `HistoricoTitulo`, `Entry`, `DocumentDetails`, `InvoiceEditor`, `InvoiceDetails` e as telas de consulta e edição de recorrência.

Os testes em `backend/test/titulos.test.js` exercitam no PostgreSQL saldo negativo, reservas, consolidação, histórico, horizonte futuro, compromissos não alocados, faturas sem valor, prevenção de duplicidade e independência da projeção em relação aos filtros. Os casos de pagamento, recebimento, baixas parciais, juros, multa, desconto e estornos verificam a integração do razão com as obrigações. `backend/test/titulos-interface.test.js` cobre navegação direta, temas, largura móvel, filtros, modais de composição, simulação com saldo negativo, seleção de faturas, pesquisa por tags, menu contextual e seleção sequencial.

A validação desta entrega passou nos testes de títulos sobre `Monetta_test` e de interface no Edge, além do ESLint, da verificação TypeScript e da compilação Vite do frontend.

Novos módulos geradores de obrigações devem avaliar sua origem na Central, declarar as chaves de identidade e de vinculação, indicar a conta e o vencimento quando conhecidos e reutilizar os comandos originais de liquidação. Aplique as regras de família antes da entrega de linhas à pesquisa local. Se a listagem migrar para paginação no servidor, aplique as tags antes de contar e paginar o conjunto autorizado.

## Arquivos da entrega

| Área | Arquivos |
| --- | --- |
| Central e composição | `backend/central-financeira.js`, `frontend/CentralFinanceira.jsx`, `frontend/SaldosCentral.jsx` |
| Saldos e cadastro | `backend/saldos-contas.js`, `backend/catalog-grid.js`, `backend/cadastros.js`, `shared/cadastros.json`, `backend/migrations/020-saldo-disponivel.sql` |
| Integração com o núcleo | `backend/financeiro.js`, `backend/titulos.js`, `backend/recorrencias.js`, `backend/server.js` |
| Navegação | `frontend/navigation.js`, `frontend/src.jsx`, `frontend/ui/Workspace.jsx` |
| Consultas e editores reutilizados | `frontend/Titulos.jsx`, `frontend/Financeiro.jsx`, `frontend/FaturasCartoes.jsx`, `frontend/Recorrencias.jsx`, `frontend/recorrencia/Formulario.jsx` |
| Resolução de atalhos | `frontend/shared/components/3TonDataGrid/types.ts`, `frontend/shared/components/3TonDataGrid/hooks/useGridRecordActions.tsx` |
| Testes | `backend/test/titulos.test.js`, `backend/test/titulos-interface.test.js` |
| Documentação | `CENTRAL_FINANCEIRA.md`, `ARQUITETURA.md`, `PADROES_UI_UX.md`, `DATA_GRID.md` |

## Obrigação e complemento de previsão

A composição do saldo com previsões inclui o complemento de receitas e despesas estimadas. Cada previsão aparece identificada e abre a consulta do Planejamento. A composição por obrigações mantém sua totalização própria. Consulte [Previsões financeiras](PREVISOES_FINANCEIRAS.md).
