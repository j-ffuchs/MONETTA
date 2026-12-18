# Monetta Decision

## Diagnóstico e plano

O simulador existente usa a série diária do Planejamento, as parcelas do núcleo financeiro e o calendário real dos cartões. Metas, desejos e simulações são registros de objetivos por família. As fotografias guardam as premissas e a conversão usa o comando financeiro transacional com chave idempotente.

A Central Financeira também reconhece ciclos com valor desconhecido e ocorrências virtuais ainda fora da geração de títulos. O Decision anterior lia apenas títulos efetivos e o incremento de fatura materializado. A checagem de cobertura considerava somente séries abertas, omitindo séries com data final posterior à janela e falhas de geração. O risco de insuficiência também dependia de o cenário agravar o déficit anterior. A busca de preço máximo era limitada pelo preço consultado.

1. Compartilhar a composição de obrigações da Central com o Decision e manter a série diária do Planejamento, com regressão de caixa, recorrências e faturas.
2. Ampliar a simulação com parâmetros auditáveis, diagnóstico, indicadores e comparação com o cenário-base.
3. Comparar cartões, datas e prazos, e calcular capacidade por conta e cartão.
4. Evoluir desejos, reflexão e histórico reaproveitando objetivos e as permissões da família.
5. Integrar imprevistos, reservas, metas e custo de oportunidade ao mesmo motor.
6. Revalidar a conversão e integrar alertas com o mecanismo do aplicativo. Validar as rotas, permissões, temas e largura móvel.

Os ciclos e vínculos financeiros existentes são a fonte de verdade. A implementação é validada em testes locais e no banco explicitamente chamado Monetta_test.

## Versão 2

| Área | Implementação |
| --- | --- |
| Fundação | A Central Financeira compartilha a composição de obrigações com o Decision. O Planejamento mantém a série diária, as transferências agendadas, as previsões por categoria, a reserva virtual e a liberação de provisões vinculadas. |
| Simulação | Compra à vista, parcelas diretas ou no cartão, entrada, desconto, total negociado, juros simples, parâmetros por perfil, diagnóstico, score e comparação com a projeção sem compra. |
| Otimização | Alternativas de preço, prazo, conta da fatura, cartão e data. Comparação de até cinco fotografias salvas. Capacidade à vista por conta e data e capacidade por cartão sem juros. |
| Desejos e histórico | Necessidade, prioridade, estabelecimento, forma pretendida, quantidade de parcelas, URL, estado, reflexão, realização vinculada e teste conjunto à vista. Reavaliação preserva o resultado original. |
| Segurança financeira | Cenários de imprevistos combináveis, bloqueio de contas protegidas, piso desejado de saldo e impacto estimado em metas. O dinheiro da compra pode ser comparado a um aporte de mesmo valor. |
| Integração | Confirmação explícita, recálculo e comandos existentes de lançamento. Avisos opcionais de fim da reflexão e chegada da data sugerida ficam em Notificações. |

### Como usar

1. Em **Planejamento → Simulador de compras → Simular compra**, informe o preço. A simulação rápida usa hoje e identifica automaticamente a conta quando existe uma única conta de projeção elegível. Quando houver mais de uma, selecione a conta. Para gravar no histórico, informe também a categoria.
2. Informe as condições comerciais e, se desejado, os imprevistos. Expanda os gráficos e os motivos do score após simular. Abra **Alternativas** para selecionar novas condições.
3. Grave o resultado e abra **Comparar cenários** para consultar ou recalcular até cinco avaliações. Cada fotografia exibe seu cenário de referência e sua data final. A reavaliação com dados atuais preserva a fotografia anterior.
4. Em **Poder de compra**, calcule os valores à vista para hoje e para 30, 90 e 180 dias, separados por conta. No cartão, veja a capacidade para o prazo configurado e a maior parcela sem juros.
5. Em **Lista de desejos**, registre a intenção e, opcionalmente, um período de reflexão em dias. Use **Simular desejos juntos** para avaliar o total em uma mesma conta e data, ou simule um desejo individual com os detalhes do pagamento.
6. No histórico, abra uma avaliação e escolha **Registrar compra**. O sistema confere a fotografia com a situação atual antes da confirmação e revalida novamente dentro da transação de lançamento.

### Cálculos e diagnóstico

- A projeção parte de saldos próprios do razão até a data-base civil de São Paulo. Vencimentos abertos em atraso são posicionados em hoje. Receitas, obrigações, recorrências vigentes e transferências têm data de caixa. Consumo de categoria e complemento de previsão usam competência.
- O valor da compra é preço mais encargos menos desconto. A entrada sai na data da compra. O total parcelado informado tem precedência sobre taxa e encargos. A taxa calcula juros simples sobre o principal financiado pelo número de meses informado. O rateio usa centavos inteiros e deposita a diferença de arredondamento na última prestação.
- O cartão usa a regra vigente no dia do fechamento e as datas registradas em cada ciclo. O vencimento define o mês de referência. A projeção usa a fatura e seu complemento, evitando contabilizar a parcela existente novamente no caixa. A simulação verifica o limite disponível atual de forma conservadora.
- O saldo livre é saldo próprio menos reserva virtual. A conta vinculada a uma meta ou provisão define a localização da reserva. As contas protegidas ficam indisponíveis para financiar o cenário. Saídas dessas contas exigem alocação antes de uma recomendação positiva. As receitas estimadas são excluídas por padrão.
- A série diária determina mínimo, primeiro déficit e recuperação. O mínimo mensal considera o saldo no fechamento de cada mês. A participação das saídas divide despesas projetadas pela renda projetada na janela, excluídas transferências internas. Sem entradas, o indicador fica indisponível.
- A recomendação tem quatro resultados. **Compatível** sinaliza as condições atendidas, **Atenção** indica margem abaixo do desejado, meta exposta ou outros fatores explicitados, **Não recomendada** indica insuficiência nova ou agravada, limite excedido ou reserva mínima comprometida e **Dados insuficientes** indica informação necessária ausente. O texto de necessidade orienta a reflexão.
- O score usa pesos de 30 para liquidez, 20 para reserva, 15 para renda, 10 para dívida e crédito, 10 para resistência a imprevistos, 10 para metas e 5 para custo. A escala de 0 a 100 normaliza pelo total dos pesos avaliados. Risco financeiro limita o resultado a 39 e atenção a 79. Dados insuficientes deixam o score indisponível. As faixas são Favorável a partir de 80, Atenção a partir de 60, Risco elevado a partir de 40 e Desfavorável até 39.
- O prazo configurado parte de hoje e aumenta para cobrir a última parcela ou o último dia do imprevisto. As opções de data avaliam vencimentos conhecidos, pontos do ciclo de cartão e os intervalos de 30, 60, 90 e 180 dias dentro da janela. A primeira e a melhor data se referem a essas opções. O ranking considera risco antes da preferência de custo, parcela, prazo ou liquidez.
- A capacidade por conta ou cartão procura com centavos inteiros o maior valor compatível para aquele cronograma e parte do caixa projetado e do limite atualmente disponível. As capacidades são individuais. O teste conjunto serve para avaliar a soma de intenções.
- Redução de renda, atrasos e aumentos de despesas podem ser combinados com saídas avulsas. Atraso é aplicado às receitas na janela selecionada, e aumento de gastos recorrentes incide sobre valores já identificados como recorrentes. Cada cenário mostra datas, dias de insuficiência, reserva e crédito estimado pela maior falta. O rendimento informado calcula um único período e é estimativo.

### APIs e persistência

| Método e caminho sob /api/v1 | Uso |
| --- | --- |
| POST /financeiro/decision/simular | Calcula o cenário com os dados da família ativa. Aceita `configuracao`, `imprevistos` e as premissas comerciais. |
| POST /financeiro/decision/desejos | Calcula o valor dos desejos autorizados, selecionados por IDs, em uma única compra hipotética à vista. |
| POST /financeiro/decision/poder-de-compra | Calcula as capacidades à vista e por cartão. |
| GET /financeiro/decision/indicadores | Resume intenções, compras registradas, adiamentos e desistências na lista de desejos. |
| GET e PUT /financeiro/decision/configuracao | Lê e grava parâmetros da pessoa na família ativa. |
| GET /financeiro/objetivos | Lista objetivos ou consulta uma fotografia salva por ID. |
| POST /financeiro/objetivo e /financeiro/converter | Usa os comandos existentes, suas permissões e chaves idempotentes. |
| GET e PUT /financeiro/notificacoes | Inclui os avisos de Decision habilitados e registra a leitura pessoal. |

O perfil Consulta pode calcular, consultar e configurar preferências pessoais. A escrita de objetivos e a realização financeira seguem a permissão de movimentação. As simulações calculam em memória. Somente a gravação da avaliação, a edição de preferências e os comandos explícitos de lançamento criam ou alteram registros.

A migration 021 acrescenta `preferencias_decision`, os detalhes de desejos e o instante de novos objetivos. O instante fica nulo nos objetivos anteriores. A migration 022 acrescenta as leituras de notificações de Decision. Ambas são aditivas. Os IDs, fotografias, relações, saldos e faturas existentes são preservados. Fotografias da versão 1 continuam consultáveis. Para registrar uma compra a partir delas, salve uma reavaliação na versão atual.

### Homologação e retorno

Use uma cópia controlada, aplique as duas migrations e verifique [a integridade da referência de faturas](HOMOLOGACAO_REFERENCIA_FATURAS.md). Compare quantidade de registros, IDs e vínculos de objetivos, documentos, parcelas, baixas e faturas antes e depois. Compare os saldos do razão e revise uma amostra de ciclos com fechamento e vencimento em meses distintos. Execute testes de migração, cálculo e conversão idempotente. Antes de uma implantação autorizada, obtenha e valide um backup consistente do PostgreSQL, incluindo um teste de restauração separado.

Para voltar à versão anterior da aplicação, mantenha as migrations aditivas e os dados criados. Preserve o backup e as fotografias gravadas durante a janela. Qualquer restauração de banco exige plano separado para conciliar as operações posteriores ao backup.

### Cobertura e limites

Os testes exercitam a composição centesimal, caixa diário com saldo mensal positivo, limite, desconto, entrada, preservação de movimentos, score, imprevistos, desejos em conjunto, preferências pessoais, isolamento entre famílias, leitura de avisos e conversão repetida. As suítes de títulos e faturas cobrem líquido residual, transferências, recorrências, projeção, faturas sem valor e integridade dos registros históricos. A suíte de interface do Planejamento cobre simulação, gravação, confirmação, rotas, temas e largura móvel.

O melhor dia é selecionado entre datas relevantes avaliadas. A previsão de limite disponível em datas futuras depende de dados de uso do emissor e fica fora da classificação atual. O impacto em metas informa redução de disponibilidade junto ao prazo registrado. O atraso em meses requer hipóteses de aporte futuro e fica indeterminado. As comparações exibem o gráfico de saldos e as medidas de fluxo nas grades. Indicadores de intenção, compras registradas, adiamentos e desistências aparecem na lista de desejos. Benefícios do cartão, alertas por melhora de capacidade, métricas de tempo efetivo de reflexão e economia comprovada ainda precisam de trabalho. A conversão existente confirma e grava compromissos. Ajustes de condições exigem nova avaliação.

### Arquivos da entrega

| Etapa | Arquivos |
| --- | --- |
| Fundação e otimização | `backend/central-financeira.js`, `backend/planejamento.js`, `backend/ciclos.js`, `backend/decision.js` |
| Simulador, desejos, histórico e segurança financeira | `backend/objetivos.js`, `backend/financeiro.js`, `frontend/Inteligencia.jsx`, `frontend/DecisionPanels.jsx` |
| Notificações, preferências e rotas | `backend/avisos.js`, `backend/migrations/021-preferencias-decision.sql`, `backend/migrations/022-avisos-decision.sql`, `frontend/Planejamento.jsx`, `frontend/navigation.js`, `frontend/src.jsx` |
| Cobertura | `backend/test/decision.test.js`, `backend/test/titulos.test.js`, `backend/test/planejamento-interface.test.js` |
| Documentação | `MONETTA_DECISION.md`, `ARQUITETURA.md`, `INTELIGENCIA.md`, `PADROES_UI_UX.md` |

### Validação desta entrega

A rodada final passou em 42 testes, com PostgreSQL no `Monetta_test` e um esquema isolado. Incluiu condições comerciais, Decision, Planejamento, receitas e despesas recorrentes, faturas, títulos, preservação de fotografias na migração e interface no Edge. A interface foi exercitada no desktop e em largura móvel, nos temas claro e escuro. ESLint, TypeScript e Vite passaram diretamente pelos executáveis instalados, pois o comando npm estava indisponível no terminal.

### Compatibilidade com a API anterior

Durante a atualização, o Simulador de compras continua carregando o histórico e os cadastros se a API em execução responder 404 à consulta de preferências do Decision. Nesse caso, o formulário oferece os campos aceitos pela API anterior. As opções da versão 2 ficam disponíveis após a atualização e a reinicialização da API com as migrations aplicadas. Falhas reais do histórico aparecem na própria grid. Falhas do formulário aparecem separadamente e permitem nova tentativa pela ação de atualizar.

A página de preferências distingue a ausência da rota na API anterior de uma falha de consulta. Ela oferece nova tentativa após a atualização e acesso ao Simulador de compras enquanto a persistência de preferências estiver indisponível.

## Previsões na decisão de compra

O simulador abate a parcela da compra que já está coberta pelo complemento elegível na competência econômica da compra. Os novos vencimentos são simulados pelas datas da conta ou do cartão. A comparação exibe a projeção de obrigações, a base com previsões e o saldo após a compra. O cenário conservador retira receitas incertas e mantém as margens cadastradas para despesas. Consulte [Previsões financeiras](PREVISOES_FINANCEIRAS.md).
