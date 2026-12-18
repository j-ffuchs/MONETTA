# Matriz de aceitação financeira

## Faturas consolidadas

`backend/test/faturas-consolidadas.test.js` testa a posição única por ciclo, confirmação concorrente, lançamentos consolidados e híbridos, complemento zero e divergente, mudanças em compras parceladas, rateio, previsão em lote, virada de ano, crédito, conciliação, pagamentos concorrentes, estorno, projeção e o escopo de acesso aos comprovantes. Com `CHROME_PATH`, o cenário de interface exercita navegação direta, lançamento, histórico, temas, filtros em largura móvel, recuperação de erro e perfil Consulta.

O caso sintético do BB confirma R$ 4.705,55 no ciclo de dezembro de 2026 e vencimento em 08/01/2027. A API verifica a exclusão em dezembro, a inclusão em janeiro e a integridade do registro. O teste de interface verifica o saldo do mês com a pesquisa da fatura. A regressão de títulos cobre também competência e vencimento distintos nas duas naturezas, baixas parciais antecipadas e em atraso, estornos em outro mês, extrato e escopo por família.

Especificação de testes a implementar. Usar banco PostgreSQL exclusivo para integração, identificado e verificado antes de qualquer limpeza. Fixar relógio e fuso, criar ao menos duas famílias e executar os comandos pelo serviço e pela API. Valores abaixo em BRL.

- **Abertura e caixa.** Abrir conta com 1.000 em D. Antes de D, saldo zero. Em D, saldo 1.000 e renda operacional zero. Receita prevista 300 e despesa prevista 120 mantêm 1.000. Receber 100 e pagar 50 produz 1.050, residuais 200 e 70. Liquidar os residuais produz 1.180.
- **Transferência.** Transferir 500 entre duas contas incluídas. Origem −500, destino +500 e consolidado estável. Injetar erro entre pernas e verificar rollback integral. Repetir com uma conta fora do filtro e verificar o efeito na seleção.
- **Parcelas e datas.** 100 em três produz 33,33, 33,33 e 33,34. Documento com rateio deve fechar nos centavos. Data-âncora 31/01 gera 29/02 em 2024, 28/02 em 2025 e retorna a 31/03. Testar dezembro/janeiro e ciclo excepcional.
- **Ciclo.** Fechamento 25 e vencimento 5. Compras em 24/01, 25/01 e 26/01 vencem em 05/02, 05/03 e 05/03 pela política proposta. Com inclusão no fechamento, a segunda vence em 05/02. Processamento em 26/01 de compra em 24/01 deve deslocar ciclo. Correção manual mantém autoria.
- **Fatura e consumo.** Compra de 300 gera consumo 300, caixa zero e dívida 300. Baixa de 100 reduz caixa em 100 e deixa dívida 200. Baixa de 200 encerra. Consumo acumulado continua 300. Repetir pagamento integral de uma vez, validar uma saída por pagamento e impedir edição da parcela fechada.
- **Reversões.** Estornar baixa de 50 recupera saldo anterior e reabre residual. Cancelar obrigação pendente a remove da projeção. Antecipar parcela de 100 com desconto de 5 produz desembolso 95 e obrigação quitada. Estorno de compra após fechamento aparece como crédito identificado e mantém fatura anterior conferível.
- **Concorrência.** Duas requisições da mesma baixa com a mesma chave devolvem um resultado persistido. Com chaves distintas e residual suficiente para uma só, a outra falha sem débito. Reuso de chave com outro valor gera conflito.
- **Planejamento.** Expandir a mesma recorrência duas vezes gera uma instância por data. Trocar uma ocorrência por documento preserva um evento na projeção. Orçamento 1.000, consumo 400 e compromissos distintos 250 deixam 350. Estimativa mensal 900 acrescenta 250 nesse exemplo. Provisão 2.400 em 12 aportes sugere 200; reservar 200 reduz livre e mantém consumo. Vincular a conta a pagar substitui a previsão.
- **Fluxo e simulação.** Caixa 100, saída 150 no dia 5 e entrada 200 no dia 20 geram mínimo −50 e final 150. Pagar parte da saída antes da data-base deve reduzir o saldo inicial e projetar só o residual. Simular compra extra de 60 no dia 3 gera mínimo −110. Conferir déficit preexistente e agravamento de 60. Comparar contagens e saldos reais antes/depois. Revalidar limite ao converter uma simulação salva.
- **Controle e operação.** Usuário consulta lê seu grupo e tem escrita negada. Trocar ID na URL, filtros, exportação ou referência de conta de outra família deve falhar. Usuário autorizado em duas famílias vê somente a selecionada. Rodar migrations e seeds duas vezes mantém contagens e hashes válidos. Validar restauração em cópia isolada com totais por conta e obrigação.
- **Interface.** Exercitar lançamento, baixa parcial, confirmação e extrato em modo claro/escuro, teclado e tela estreita. Conferir foco, indicação textual de status, paginação, erro e carregamento. Verificar que o tema acompanha o usuário em nova sessão.

## Evidência da Fase 1
Os testes em backend/test exercitam a API com PostgreSQL e a interface com Chrome headless. Ambos passaram em Monetta_test, incluindo revogação de sessão, alternância de grupo e tema persistido após recarga em largura móvel.

## Evidência da Fase 2
A integração verifica sementes idempotentes, saldo inicial negativo, data inválida, repetição da abertura, conflito de versão, preservação após inativação, ciclo de categorias, vínculo entre famílias e bloqueio de escrita para Consulta. O Chrome exercita abertura em duas etapas com saldo de R$ 1.234,56 e inclusão rápida de contraparte.

## Evidência da Fase 3

Os testes HTTP em Monetta_test cobrem previsão sem efeito em caixa, recebimento parcial e total, pagamento antecipado com desconto, estorno, cancelamento residual, chave repetida, baixas concorrentes, divisão de centavos, ano bissexto, mudança de ano, rollback após a primeira perna de transferência, agendamento, ajuste e conciliação com divergência. O teste de navegador registra e paga uma despesa à vista, abre os rateios e verifica o saldo do extrato.

## Evidência da Fase 4

A suíte HTTP verifica fechamento anterior, posterior e no próprio dia nas duas políticas, processamento, atribuição manual, virada de ano, fevereiro bissexto, exceção de ciclo e proteção da fatura fechada. Exercita compra sem caixa, limite incluindo parcelas futuras, baixa direta bloqueada, pagamento parcial e total, concorrência com repetição da chave, reversão, estorno de compra em outro ciclo, transporte de crédito, refinanciamento, ajustes de limite e isolamento entre famílias. No Chrome, uma compra de R$ 100 em três parcelas gera prévia de R$ 33,33, R$ 33,33 e R$ 33,34. O pagamento da primeira recompõe R$ 33,33 no limite.

## Regressão da interface antes da Fase 5

O teste de navegador exercita URL direta antes do login, seleção pela rota, recarga, paginação, menu de contexto, inclusão e inativação, paleta por teclado, cor personalizada persistida, restauração e remoção de cor, tema persistido, largura móvel e perfil Consulta. Também percorre despesa à vista, extrato, conciliação, compra parcelada e pagamento de fatura usando Monetta_test.

## Compras à Vista

Execute npm test com CHROME_PATH apontando para Chrome ou Edge para incluir os cenários de interface. Os arquivos de teste rodam em sequência porque usam o mesmo banco Monetta_test e o mesmo usuário inicial. A suíte HTTP mantém os pedidos concorrentes dentro do cenário de idempotência.

`backend/test/lookup-interface.test.js` exercita `MonettaLookup` em um diálogo com tema escuro e largura móvel. O roteiro cobre pesquisa por trechos e termos em qualquer ordem, acentos, maiúsculas, ausência de resultados, mouse, teclado, opções assíncronas, seleção múltipla, seleção por ID e integridade do `FormData`. Rode `node --test backend/test/lookup-interface.test.js` com `CHROME_PATH` para executar esse cenário sem PostgreSQL. Os roteiros de interface financeira verificam a sugestão de categoria, o carregamento na edição e o envio dos vínculos ao salvar.

Os cenários conferem o débito de R$ 35,00, a correção para R$ 42,50 em outra conta, a manutenção do identificador da saída e a reversão integral. Conferem também rollback em data anterior à abertura, rejeição de edição obsoleta e bloqueio após conciliação. O teste de navegador verifica a categoria sugerida e a escolha manual, o preenchimento da próxima compra e a consulta pelo perfil de leitura em largura móvel.

## Manutenção de documentos

A suíte HTTP em Monetta_test cobre exclusão por Administrador, dependências, isolamento entre famílias, rejeição com HTTP 403 para o perfil Financeiro e manutenção da auditoria após remover o alvo. Exercita edição de receita e despesa pendentes, preservação do identificador e da operação original, conflito de versão, bloqueio após baixa e exclusão de transferência agendada.

Para cartão, a suíte verifica linha única em Despesas, parcelas e faturas vinculadas, alteração de valor, quantidade e cartão, diferença de centavos, recálculo de totais e limite, edição descritiva com cobertura parcial, bloqueio de compra paga ou em fatura fechada e exclusão integral elegível. Inclui uma falha em fatura de destino após iniciar o recálculo, com verificação de rollback, e uma disputa entre edição e fechamento usando duas sessões, em que somente um comando pode confirmar. A posição do extrato fica estável durante criação, manutenção e exclusão da compra, até o pagamento da fatura.

O teste de navegador verifica a confirmação de exclusão, ausência da ação no perfil Consulta, edição com categoria preenchida, prévia de recálculo, visualização de parcelas, edição descritiva, uso em largura móvel nos temas da aplicação e o estado de erro recuperável em Despesas.

A consulta somente leitura à base Monetta encontrou três compras no cartão e 15 parcelas. As somas coincidiram com os valores dos documentos, as sequências estavam completas e as faturas pertenciam aos cartões de origem. A consulta encontrou zero atribuições manuais na auditoria e zero eventos de implantação de saldo. A migration foi exercitada no banco de testes.

## Despesas recorrentes

`backend/test/recorrencias.test.js` usa a API e o PostgreSQL `Monetta_test`. Exercita geração no dia 31 e fevereiro bissexto, concorrência, janela sem término, reajustes sucessivos e os três alcances de edição, preservação de baixas e exceções, suspensão e retomada, encerramento, cancelamento, prorrogação, faturas, projeções, isolamento familiar, exclusão administrativa e rollback após falha em uma fatura de destino.

O roteiro de navegador em `backend/test/interface.test.js` cobre alinhamento dos formulários em desktop, empilhamento no celular, temas, sugestão de categoria, confirmação por prévia, navegação entre série e despesas, recarga e consulta por perfil de leitura. Execute `npm test` com `CHROME_PATH` configurado.

## Receitas recorrentes

`backend/test/receitas-recorrentes.test.js` valida cálculo por dias úteis, feriados por escopo, sábado, ajuste manual, regras de datas, geração mensal e anual, janela aberta concorrente, idempotência, três alcances de edição, vigências, proteção de recebimentos, mudanças de situação, prorrogação, autorização e rollback. Cobre a divergência entre valor previsto e recebido, baixa parcial, estorno, compra de R$ 250,00 após crédito de R$ 990,00 em benefícios, segregação dos saldos e projeção na data prevista.

`backend/test/interface.test.js` percorre a rota direta em desktop, sugestão de categoria, formulário de valor por dia útil, prévia, memória de cálculo, recebimento com diferença, navegação entre lançamentos e origem, dashboard, recarga, tema escuro, celular, consulta e recuperação de indisponibilidade. A suíte completa usa `npm test` com `CHROME_PATH` e PostgreSQL na base `Monetta_test`.

O roteiro de interface também verifica paginação, restauração e limpeza do layout dos cadastros, aplicação de tags por campo, combinação com situação, descarte de resposta antiga, atalho de foco e pesquisa local de despesas por frase, valor, exclusão e categoria. `backend/test/fundacao.test.js` cobre a pesquisa paginada e integral no PostgreSQL, o escopo da família, o catálogo de campos e operadores e a busca em contas por saldo, data de abertura, tipo de conta e sinalizador.

`backend/test/pesquisa.test.js` exercita o parser do TagSearchPanel com frases, moeda brasileira, exclusões e datas relativas ao fuso de São Paulo.

Os testes de alteração de período verificam a expansão de uma série mensal de 1 para 12 competências, a redução com preservação de baixas e ajustes individuais, a reabertura de previsões suprimidas e a conversão para período sem término. O roteiro de navegador confirma a prévia da alteração em desktop e o acesso ao diálogo em largura móvel.

## Contas a pagar e a receber

`backend/test/titulos.test.js` exercita previsões opcionais, saldos e alertas, liquidações integrais e parciais, encargos, desconto, estornos com e sem caixa, conciliação, concorrência, cancelamento, exclusão, parcelamento, faturas, lote e rollback após uma primeira baixa válida. O teste de migração cria uma estrutura anterior à versão 011, registra uma baixa com desconto e compara a posição e o razão antes e depois das novas migrations. A estrutura legada de teste é descartada pelo rollback da transação.

`backend/test/titulos-interface.test.js` cobre navegação direta, datas responsivas, categoria da contraparte, inclusão sem conta, baixa parcial e histórico, pesquisa por tags, prévia de lote, acesso a partir de alerta, perfil Consulta, temas claro e escuro, estados de espera e falha e recarga da lista no Chrome.

Validação da entrega em um esquema isolado de `Monetta_test` com Chrome. `npm run lint` e `npm run build` concluíram com êxito. `npm test` registrou 26 aprovações, sem falhas ou testes ignorados.

## Evidência da Fase 5

Em 14/12/2026, lint e build passaram. A suíte com PostgreSQL e Edge passou nos 29 testes executados, sem saltos. Após ampliar os testes de orçamento, cenários e aportes, a rodada específica de planejamento e títulos passou nos 12 testes executados. O navegador validou navegação direta, filtros, troca de tema, largura de 390 px, inclusão de limite e atualização do assistente. A API validou isolamento, leitura pessoal, substituição de provisão e igualdade entre fluxo diário e razão após baixa.

## Evidência da Fase 6

Em 14/12/2026, lint e build passaram. A suíte completa passou em 33 testes sem saltos. A rodada final de Decision e interface passou nos dois testes. A compra de R$ 1.200 com abertura de R$ 1.000 e entrada de R$ 500 dois dias depois mostrou déficit inicial de R$ 200 e recuperação para R$ 300. A API recusou simulações desatualizadas após nova reserva e após receita liquidada. Os testes verificaram também ciclo e limite de cartão, duplicidade, confirmação, isolamento, encargos proporcionais e histórico de aportes. No Edge foram verificadas as quatro rotas, a largura móvel, a troca de tema e a conversão de uma simulação salva.

## Previsões financeiras

- `planejamento.test.js` valida calendário civil, pausa, estimativas, margem, escopo de categorias, distribuição e abatimento do complemento.
- `titulos.test.js` valida a prévia e as projeções pela API, pausa, retomada, edição de ocorrência e de vigência, encerramento, reprocessamento retroativo e preservação do legado pelas migrations.
- `faturas-consolidadas.test.js` valida o teto da classificação gerencial, revisão concorrente, consumo do complemento e projeção de cartão pelo vencimento. Confere em separado as compras detalhadas e o total da fatura.
- `decision.test.js` verifica cobertura total e parcial da compra simulada, incluindo a substituição no caixa pelas datas efetivas da simulação.
- `planejamento-interface.test.js` cobre o cadastro, a prévia, o relatório histórico e a pausa de previsões recorrentes em largura móvel e tema escuro, junto das demais rotas de planejamento.

A comparação de integridade usa uma base de teste e um schema transacional com previsão legada, cartão, fatura, título e baixa. A [homologação em ambiente autorizado](HOMOLOGACAO_REFERENCIA_FATURAS.md) documenta a comparação com backup válido.
