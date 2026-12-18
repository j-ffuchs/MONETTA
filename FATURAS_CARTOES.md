# Faturas de Cartões

Uma fatura de cartão representa uma única obrigação financeira lógica. As compras detalhadas e os complementos consolidados representam sua composição, não devendo gerar duplicidade na contabilização das despesas ou obrigações.

## Cadastro e operação

Em **Cadastros → Cartões de crédito**, escolha a modalidade **Detalhado**, **Consolidado** ou **Híbrido**. Cartões existentes mantêm o controle detalhado. Novos cartões começam como híbridos. A modalidade orienta o lançamento e pode ser alterada sem reclassificar registros anteriores. Qualquer modalidade aceita compras individuais.

O cadastro aceita categoria padrão para o complemento, conta preferencial de livre utilização, gasto mensal planejado e alerta mensal de gastos. A previsão de gasto e o alerta são usados no comparativo de faturas. O limite de crédito e seu alerta de utilização continuam independentes.

Em **Movimentações → Faturas de Cartões**, use **Lançar fatura** para gravar o total apurado ou **Informar previsão** para estimar um ciclo. O formulário consulta o ciclo ao selecionar cartão e mês. Se ele já existir, o formulário atualiza esse mesmo registro. O menu da linha permite visualizar compras e parcelas, confirmar a previsão, conciliar com o emissor, registrar pagamento, consultar o histórico, anexar comprovantes ou cancelar um lançamento elegível.

**Previsões de vários meses** grava até 12 ciclos em uma única transação, com valores independentes. A confirmação preserva a estimativa que estava vigente. Alterações anteriores da previsão continuam disponíveis no histórico. **Evolução e projeção** compara valores por mês e por cartão em horizontes de 3, 6 e 12 meses. O comprometimento compara o total do mês de vencimento com as receitas conhecidas na competência correspondente.

Em **Faturas de Cartões** e na consulta **Cartões de crédito → Faturas**, **Valor da fatura** mostra o valor estimado do ciclo quando a previsão está vigente e o valor apurado nos demais ciclos. A coluna **Situação** identifica as faturas previstas. Quando o ciclo aberto contém apenas uma previsão, **Saldo a pagar** aparece como **A confirmar**. O filtro por **Instituição financeira** em **Faturas de Cartões** inclui as previsões dos cartões vinculados ao banco. A consulta do ciclo destaca o valor previsto e a ação **Confirmar valor da fatura** está disponível no menu da linha em **Faturas de Cartões**.

**Cartões de crédito → Meus cartões** continua sendo o ponto de entrada para compras individuais e consulta de limite. A rota anterior `/cartoes/faturas` continua disponível para operações por cartão. O painel indica limite total, utilizado e disponível estimado. Para cartões consolidados, o sistema conhece os valores informados e as parcelas registradas. Parcelamentos ainda desconhecidos podem reduzir o limite real informado pelo emissor.

## Ciclo, referência e composição

A referência exibida deriva do **mês de vencimento** registrado. Um fechamento em 25/12 com vencimento em 05/01 pertence à referência janeiro. O campo `competencia` da fatura continua armazenando o primeiro dia do mês do ciclo, usado na chave única `(cartao_id, competencia)`. O serviço de ciclos aplica datas civis, limita os dias 29 a 31 ao último dia do mês e usa a regra do cartão para compras processadas no dia do fechamento. A atribuição justificada do primeiro ciclo continua disponível.

O backend publica `mes_referencia` no formato `AAAA-MM` nas consultas de faturas, painel do cartão, ciclo, detalhes, prévia de compras e linhas de fatura da Central Financeira. Os títulos, alertas e compromissos projetados também disponibilizam o campo quando representam faturas. A gravação manual e cada resultado de previsão em lote devolvem a mesma propriedade. Detalhes de documentos e parcelas do painel expõem o mês da fatura vinculada em `mes_referencia_fatura`. `referenciaFaturaSql` calcula a referência a partir da coluna PostgreSQL `date`. `mesReferenciaFatura` aplica a mesma regra às datas civis em texto, inclusive em ciclos ainda não gravados.

As telas usam `formatInvoiceReference` de `frontend/invoiceReference.js` para apresentar rótulos como **Março/2027**, sem converter o mês em um instante. Nas grids, `invoiceReferenceColumn` mantém `AAAA-MM` para ordenação e agrupamento cronológicos e usa o rótulo em português para exibição, pesquisa, filtros de texto e exportação. A coluna preserva os identificadores usados pelas preferências da grid. Relatórios de caixa usam os vencimentos para projeção e as datas efetivas para movimentos realizados.

Em [Contas a pagar](CONTAS_A_PAGAR_E_RECEBER.md), uma fatura entra no mês do vencimento registrado e contribui com seu saldo residual uma vez. Compras e parcelas vinculadas continuam disponíveis na composição da fatura. Pagamentos e reversões usam suas datas efetivas para o indicador de caixa.

`null` indica que o vencimento está ausente ou fora do intervalo civil aceito e aparece como **Referência indisponível**. Campo ausente ou formato inesperado aparece como **Referência inválida na resposta**. A seção de exceções em [auditoria-referencia-faturas.sql](backend/auditoria-referencia-faturas.sql) lista os IDs, vencimentos e motivos em uma consulta de leitura.

O lançamento manual e a previsão consultam por mês de referência. O backend usa primeiro o vencimento registrado de um ciclo existente. Para um ciclo novo, usa a configuração do cartão e verifica a chave do ciclo antes de gravar. Quando vários ciclos vencem no mesmo mês, a entrada por mês pede que o usuário abra o lançamento pela fatura da lista. Se o ciclo calculado existir com outro vencimento, a consulta orienta localizar a fatura pela lista. A confirmação revalida a referência, o ciclo e a revisão na transação.

As telas de faturas usam **Mês de referência** como nome acessível do seletor rápido e ocultam o rótulo visual. Na gestão, os intervalos de vencimento editam o período do seletor. A aplicação de um filtro de fechamento ou pagamento sem intervalo de vencimento consulta todos os vencimentos. Depois, pode-se combinar esses filtros com um mês específico pelo seletor. O período de pagamento considera baixas vigentes e ignora as estornadas. As tags operam sobre os resultados autorizados.

A fatura permite corrigir fechamento e vencimento individualmente. A correção de fechamento atualiza o início do ciclo seguinte se ele estiver aberto e sem baixa. Compras já vinculadas preservam sua associação. Em **Composição**, use **Vincular a outro ciclo** para mover uma parcela entre ciclos elegíveis do mesmo cartão. A operação mantém a origem, o destino e a justificativa no histórico.

O serviço calcula o complemento em centavos a partir do total informado menos a composição líquida, que inclui compras, parcelas, encargos, créditos e estornos. Por exemplo, uma confirmação de R$ 1.850,00 com R$ 750,00 detalhados gera complemento de R$ 1.100,00 e um único título de R$ 1.850,00. Uma compra posterior de R$ 200,00 reduz o complemento para R$ 900,00. Com complemento zero, a fatura fica integralmente detalhada.

Quando os lançamentos superam o total informado, salve como rascunho e revise a composição. A revisão pode registrar créditos, estornos e encargos com descrição ou ajustar o vínculo de uma parcela. A confirmação e o pagamento ficam bloqueados enquanto houver divergência. Se o total já havia sido confirmado, ele permanece como referência da obrigação durante a revisão.

O rateio opcional cobre exatamente o complemento. O formulário exibe o saldo e permite atribuí-lo à categoria padrão. Se o complemento mudar após uma compra ou ajuste, as parcelas do rateio ficam disponíveis para revisão. Enquanto o rateio estiver desatualizado, o planejamento usa o complemento atual na categoria do lançamento. O complemento e os ajustes da fatura participam da competência no mês de fechamento. O planejamento atribui os ajustes à categoria do complemento, à categoria padrão ou à categoria da compra vinculada, conforme a informação disponível. As compras permanecem na competência dos seus documentos.

## Obrigações, caixa e permissões

- **Contas a Pagar.** A posição da fatura fornece um título por cartão e ciclo. O título mostra cartão, vencimento, valor, saldo e situação da baixa. **Consultar documento de origem** abre a fatura. As parcelas de cartão continuam vinculadas à composição. Uma projeção pura aparece no fluxo previsto.
- **Projeção.** O caixa projetado usa o saldo conhecido mais a diferença positiva até o valor previsto. Uma estimativa abaixo das parcelas conhecidas sinaliza divergência e a projeção mantém o compromisso conhecido. A confirmação retira a diferença projetada e usa o saldo confirmado. O fluxo realizado usa os movimentos efetivos do razão.
- **Pagamento.** Preencha data, conta e valor. Meio de pagamento e comprovante são opcionais na tela de faturas. O valor sugerido é o saldo pendente. Pagamentos parciais e múltiplos atualizam a posição em Contas a Pagar e o razão existente. Para estornar, abra **Pagamentos e ajustes** e selecione o pagamento. Baixas conciliadas com a conta exigem tratamento da conciliação antes do estorno. Para corrigir uma fatura com pagamentos, estorne as baixas antes de alterar o lançamento ou a composição.
- **Renegociação.** O refinanciamento explícito exige fatura fechada, ciclos de destino disponíveis, quantidade de parcelas, encargos informados e justificativa. A transferência de crédito exige saldo credor e ciclo posterior disponível.
- **Situação.** A grid apresenta previsão, ciclo em aberto, confirmação e cancelamento. A situação financeira separa pendente, parcialmente paga e paga. Vencimento e conciliação aparecem separadamente. A conciliação compara o total conferido com a instituição.
- **Acesso.** Administrador e Financeiro gerenciam os registros da família. Consulta navega, visualiza e baixa documentos autorizados. Cancelamentos preservam o histórico. Os dados financeiros continuam sujeitos ao escopo de família, à chave idempotente, ao bloqueio transacional e à revisão do ciclo.
- **Anexos.** Cada PDF, imagem, CSV ou TXT pode ter até 2 MB. Documentos ficam vinculados à fatura e comprovantes podem ficar vinculados ao pagamento. O histórico registra a inclusão e remoção. O armazenamento preserva a associação do arquivo ao ciclo e permite integrar um importador em outra etapa.

## Persistência

`017-faturas-consolidadas.sql` amplia cartões e ciclos, cria as tabelas de rateios e anexos e acrescenta as visões de complemento por competência e diferença projetada. `018-auditoria-composicao-fatura.sql` registra as mudanças de vínculo e valor das parcelas na auditoria existente. `019-integridade-composicao-fatura.sql` protege a composição quando há pagamento e integra os ajustes de competência. A chave única de cartão e competência, as parcelas, os eventos, o razão, a visão de títulos e a trilha financeira continuam compartilhados com o controle detalhado. O serviço `backend/faturas-consolidadas.js` valida previsão, lançamento, rateio e conciliação. `backend/faturas.js` aplica as regras de pagamento, estorno, encargos, transferências e limite.

O menu principal usa `/movimentacoes/faturas-cartoes`. O parâmetro `fatura` abre a entidade diretamente. As listas usam `MonettaGrid`, pesquisa por tags e filtros de negócio em diálogo.

| API | Referência e compatibilidade |
| --- | --- |
| `GET /cartoes/faturas` | Expõe `mes_referencia` em YYYY-MM. Aceita intervalos com sufixos `De`, `Ate` ou `Antes` para `vencimento`, `fechamento` e `pagamento`. O filtro `competencia*` continua consultando o ciclo armazenado. |
| `GET /cartoes/:id/ciclo` e `POST /financeiro/salvar_fatura` | Aceitam `mes_referencia` para resolver o ciclo pelo vencimento ou `competencia` para acessar um ciclo conhecido. A edição por linha usa o ciclo existente. |
| `POST /financeiro/prever_faturas` | Recebe o mês de referência em cada previsão. Lotes legados podem continuar enviando a chave do ciclo em todos os itens. |
| `GET /cartoes/:id/painel`, `POST /cartoes/previa` e `GET /financeiro/documentos/:id` | Expõem o mês de referência ao lado do vencimento, mantendo a identidade de faturas e parcelas. |
| `GET /financeiro/central` | A agenda padrão consulta vencimentos. `data=competencia` e `data=data_liquidacao` continuam disponíveis. |

## Arquivos da entrega

| Área | Criados | Alterados |
| --- | --- | --- |
| Backend | `backend/faturas-consolidadas.js`, migrations `017` a `019` | `backend/cadastros.js`, `ciclos.js`, `faturas.js`, `financeiro.js`, `planejamento.js`, `projecoes.js`, `server.js` e `titulos.js` |
| Interface | `frontend/FaturasCartoes.jsx` e `frontend/ResumoFaturas.jsx` | `frontend/Cadastros.jsx`, `Cartoes.jsx`, `Dashboard.jsx`, `Planejamento.jsx`, `ProjecaoFinanceira.jsx`, `Titulos.jsx`, `navigation.js`, `src.jsx` e `useFinancialQuery.js`, além de `shared/cadastros.json` |
| Testes e documentação | `backend/test/faturas-consolidadas.test.js` e `FATURAS_CARTOES.md` | `CONTAS_A_PAGAR_E_RECEBER.md`, `PADROES_UI_UX.md`, `README.md`, `REGRAS_NEGOCIO.md` e `TESTES_FINANCEIROS.md` |

## Classificação gerencial e previsões financeiras

O rateio gerencial facultativo usa apenas o complemento disponível da fatura e pode atribuir a competência econômica por linha. Seu efeito se limita ao consumo das previsões. Consulte [Previsões financeiras](PREVISOES_FINANCEIRAS.md#consumo-classificação-e-histórico).
