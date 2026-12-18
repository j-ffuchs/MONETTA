# Previsões financeiras

## Auditoria anterior à implementação

| Área | Situação verificada no código e nas migrations |
| --- | --- |
| Cadastro | `planos` contém previsões únicas de despesa, orçamento e provisão. O índice `plano_mes` limita uma previsão por categoria no mês da data cadastrada. A versão e a chave do comando já protegem edição e repetição da operação. |
| Estimativa | Manual e médias de 3, 6 e 12 meses. As médias dividem pela janela inteira, excluem ajustes negativos e podem consultar meses ainda abertos quando a previsão está no futuro. |
| Consumo | Rateios de documentos pelo valor líquido de cancelamento das parcelas, com competência do documento. Faturas consolidadas e ajustes usam as views de composição. Baixas, pagamentos de fatura e transferências ficam fora do consumo econômico. |
| Fatura consolidada | Já oferece categorias e rateio, hoje exigindo o complemento inteiro. Rateio desatualizado é substituído pela categoria do lançamento. Qualquer evolução precisa preservar o título único e considerar apenas a parte disponível após as compras detalhadas. |
| Caixa | Fluxo do Planejamento já incorpora o complemento e provisões. A Central usa títulos e simula recorrências ainda sem documento. Misturar esses conjuntos sem identificar a origem poderia contar duas vezes uma obrigação e sua previsão. |
| Decision | Usa o Planejamento com a agenda da Central. Reduz um único evento de previsão pela compra simulada. A regra precisa considerar a distribuição e a natureza para evitar abatimento incorreto. |
| Interface | O acesso, a grade compartilhada, o painel de tags e o editor já existem. A previsão usa filtros de data e cenário sem seletor rápido de competência. |
| Lacunas | Recorrência de previsões, margem própria, distribuição, projeção geral ou por cartão, histórico de edição e encerramento com memória. O catálogo tem categoria, sem entidade de subcategoria. |

A auditoria da estrutura usou as migrations do PostgreSQL. A aplicação e os dados de produção estão fora da execução desta entrega.

## Conceitos e cálculo

Uma previsão estima uma receita ou despesa e participa do caixa projetado pelo complemento. Uma recorrência financeira registra uma obrigação ou entrada conhecida e segue as regras de geração, suspensão e baixa do próprio módulo. O orçamento define um limite de consumo. Provisões e metas reservam disponibilidade conforme suas regras existentes.

Toda funcionalidade que realize projeções financeiras deverá utilizar o mecanismo centralizado de projeção do Monetta, considerando as previsões financeiras e evitando a duplicidade de despesas, receitas, compromissos e liquidações.

O mecanismo fica em `backend/previsoes.js`. As regras continuam em `planos`; as ocorrências de recorrência são calculadas sob demanda e têm identidade estável por regra e competência. O horizonte de fluxo usa a configuração existente, limitado a 12 meses na tela de Planejamento. A consulta por competência permite buscar meses específicos além da janela. **Todos** reúne as ocorrências dos últimos 12 meses e do horizonte corrente, além das previsões únicas legadas acessíveis. Um intervalo personalizado admite até três anos quando precisa expandir a consulta.

- A data inicial ancora a periodicidade. Os intervalos mensais preservam o dia original e ajustam fevereiro e meses curtos ao último dia civil. Semanal e quinzenal usam 7 e 14 dias e um valor manual por ocorrência. Uma estimativa histórica nessas periodicidades estima o total da competência.
- Métodos históricos trabalham com os 3, 6 ou 12 meses anteriores completos, limitados ao mês civil atual. Um mês anterior ao primeiro movimento reconhecido é marcado como sem histórico. As lacunas a partir do primeiro mês observado são exibidas como meses sem movimento. Com janela insuficiente, o cálculo usa a referência manual quando preenchida. Sem referência, mostra a insuficiência e deixa a estimativa indisponível.
- Média, mediana, maior valor e média ponderada incluem os ajustes econômicos elegíveis. Os pesos da média ponderada crescem de 1 até o tamanho da janela. O valor base recebe a margem percentual uma vez. A aritmética usa centavos inteiros com arredondamento ao centavo; o cenário opcional no Fluxo ajusta o total já calculado.
- A distribuição pode usar data específica, início, fim, dias com intervalo semanal, todos os dias ou uma lista de dias. Dias acima do último dia civil ajustam-se ao fim do mês. O residual é distribuído nos dias ainda disponíveis, com centavos indivisíveis distribuídos uma vez. Se as datas projetadas passaram na competência atual, o complemento entra a partir de hoje.
- Projeção geral participa do consolidado. A modalidade por conta afeta a conta indicada. A modalidade por cartão usa o calendário existente e o vencimento do ciclo, inclusive datas gravadas. A compra consome pela competência econômica e o caixa segue o vencimento. A previsão de cartão é consultiva para caixa e mantém o limite real do cartão.
- Uma conta ou cartão pode também restringir o consumo, mediante seleção explícita. Por padrão, o meio escolhido define o destino do caixa e o consumo continua pela categoria, como nas previsões legadas. A opção de incluir subcategorias usa a árvore do catálogo.

## Consumo, classificação e histórico

O consumo usa o documento econômico e seus rateios. Documentos reconhecidos contribuem pelo valor líquido de cancelamento das parcelas. Em documentos marcados como previstos, o principal baixado entra no realizado e o residual em aberto entra no comprometido. A baixa substitui a parcela correspondente do compromisso. As recorrências virtuais da Central contam somente quando ainda fora do conjunto materializado. Transferências e pagamentos de faturas ficam fora do conjunto econômico.

O complemento é `max(0, previsto - consumido)`, com consumo líquido de créditos e estornos. O excesso é `max(0, consumido - previsto)` e o percentual usa a estimativa como denominador. Categorias específicas recebem prioridade sobre previsões que incluem subcategorias, seguidas pelo escopo de conta ou cartão e pela ordem estável de data e ID. O saldo de uma mesma movimentação pode ser dividido entre previsões elegíveis. A consulta de consumo exibe cada parcela atribuída e permite abrir documentos e faturas autorizados.

O índice legado conserva uma regra de previsão por categoria no mesmo mês de início. As sobreposições que surgem em competências posteriores ou por hierarquia são tratadas na alocação.

Em **Faturas de Cartões**, a ação **Classificação gerencial** de uma fatura confirmada consolidada ou híbrida permite distribuir até o complemento disponível por categoria e competência econômica. Ela substitui a classificação legada somente para o cálculo das previsões daquela fatura. O saldo fica sem classificação. Se a composição mudar e tornar a classificação superior ao complemento, a classificação fica pendente de revisão e deixa de contribuir enquanto estiver acima do limite. As compras detalhadas permanecem na competência dos documentos. Faturas legadas continuam elegíveis pelo rateio ou pela categoria registrada, e a tela sinaliza falta de detalhe quando aplicável.

A pausa cria um intervalo. A reativação fecha esse intervalo. O encerramento de uma regra limita as ocorrências futuras. Em cada ocorrência recorrente, **Revisar esta ocorrência** registra uma referência manual e sua margem para aquele mês. **Alterar esta e futuras** divide a regra a partir da competência selecionada e mantém a regra anterior até o mês precedente. A edição de regra inteira pode mudar o cálculo de competências ainda sem encerramento registrado.

Competências anteriores deixam de projetar complemento. **Registrar encerramento da competência** grava uma fotografia dos valores e da memória de cálculo. **Reprocessar competência** exige motivo e revisa o consumo a partir dos movimentos vigentes, conservando a estimativa da fotografia. A auditoria registra o responsável, a data e as fotografias anterior e posterior. Uma ocorrência explícita preserva o valor anterior da primeira revisão; as ocorrências futuras sem revisão ou encerramento recalculam sua estimativa na consulta. Lançamentos retroativos continuam permitidos pelo fluxo financeiro de origem. O saldo da previsão de um mês fica naquele mês.

## Utilização e integrações

1. Abra **Planejamento → Previsões financeiras**. Adicione uma descrição, natureza, categoria, periodicidade, estimativa e modalidade. Para cadastrar sem meio definido, escolha **Geral**.
2. Use o recorte rápido de competência ou **Filtros**. Abra **Consultar consumo** para ver as movimentações e os meses da estimativa. A aba **Previsões recorrentes** reúne a gestão das regras. **Previsto versus realizado** compara os totais mensais e mostra o desvio.
3. A **Central Financeira** apresenta o saldo de obrigações e o saldo com complementos. Na composição deste último, as linhas de previsão abrem a respectiva ocorrência. Operações de pagamento e baixa continuam nas linhas de obrigações.
4. O **Fluxo de Caixa** do Planejamento usa o complemento na série diária. A projeção resumida de títulos apresenta também o saldo com previsões. No **Monetta Decision**, a compra simulada substitui o complemento elegível pela categoria e competência da compra, respeitando o escopo. As parcelas simuladas entram pelas próprias datas financeiras. O cenário conservador retira receitas incertas e mantém as margens cadastradas para despesas. A simulação preserva as regras e os movimentos reais.
5. A consulta sinaliza histórico insuficiente, sobreposição, consumo a partir de 80%, classificação incompleta, estimativa abaixo de 80% da média de seis meses completos e aumento do realizado acima de 120% dessa média. A Central e o fluxo mantêm o saldo negativo visível nas respectivas projeções.

## Implantação, backup e retorno

- `023-evolucao-previsoes.sql` amplia `planos` e cria revisões mensais e pausas. `024-classificacao-gerencial-faturas.sql` cria as tabelas e a visão auxiliares à projeção. `025-escopo-categorias-previsoes.sql` adiciona a opção de escopo de subcategorias. Os defaults preservam conta, categoria, data, valor e método da previsão legada.
- A implantação em produção depende de autorização e da [homologação de integridade](HOMOLOGACAO_REFERENCIA_FATURAS.md). Na janela autorizada, valide o ambiente, faça backup consistente, confira o catálogo do backup e ensaie a restauração em uma base isolada. Compare documentos, parcelas, faturas, vencimentos, limites, títulos, baixas e razão antes e depois. O ensaio de migração na suíte compara as linhas de uma base legada isolada.
- Para voltar antes da liberação da escrita, restaure a versão anterior da aplicação e mantenha as tabelas aditivas enquanto verifica o backup. Se houver novas regras, exporte os dados de planejamento para análise antes de reativar um aplicativo antigo que desconhece recorrência ou os novos destinos. Caso precise restaurar o backup, faça primeiro o ensaio isolado e reconcilie toda gravação legítima posterior à cópia. O procedimento e as assinaturas estão na homologação citada.

## Validação e pontos de acompanhamento

Os testes de Planejamento cobrem recorrências, margem, histórico, distribuição, alocação e compra simulada. As suítes de títulos, faturas e Decision exercitam a integração em `Monetta_test`. A regressão da migration compara a previsão legada, os documentos, parcelas, cartões, títulos e registros de caixa em schema isolado. A suíte de interface usa a mesma aplicação com API de teste, incluindo navegação direta, versão móvel e tema escuro quando o Edge está habilitado.

O alerta de recorrência variável usa pelo menos três meses com consumo reconhecido entre os seis meses completos anteriores. A diferença entre o maior e o menor total deve superar 20% e a recorrência precisa estar ativa e sem previsão elegível no mês atual. Uma possível evolução é permitir que o usuário classifique a variabilidade no cadastro e ajuste esse limiar. Fluxo resumido, Planejamento e Central compartilham o cálculo de previsões e mantêm os respectivos conjuntos de obrigações. A Central e o Decision incluem também as recorrências virtuais do seu horizonte.

## Arquivos da entrega

| Área | Arquivos |
| --- | --- |
| Núcleo e API | `backend/previsoes.js`, `planejamento.js`, `financeiro.js` e `cadastros.js` |
| Projeções | `backend/central-financeira.js`, `decision.js` e `titulos.js` |
| Interface | `frontend/Planejamento.jsx`, `CentralFinanceira.jsx`, `SaldosCentral.jsx`, `FaturasCartoes.jsx`, `Inteligencia.jsx` e `ProjecaoFinanceira.jsx` |
| Migrations | `backend/migrations/023-evolucao-previsoes.sql`, `024-classificacao-gerencial-faturas.sql` e `025-escopo-categorias-previsoes.sql` |
| Testes | `backend/test/planejamento.test.js`, `planejamento-interface.test.js`, `titulos.test.js`, `faturas-consolidadas.test.js` e `decision.test.js` |
| Documentação | `PREVISOES_FINANCEIRAS.md`, `PLANEJAMENTO.md`, `REGRAS_NEGOCIO.md`, `FATURAS_CARTOES.md`, `CENTRAL_FINANCEIRA.md`, `MONETTA_DECISION.md`, `TESTES_FINANCEIROS.md` e `README.md` |
