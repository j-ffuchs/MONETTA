# Regras financeiras propostas

As regras vigentes de títulos, baixa integral ou parcial, encargos, estorno, projeção e alertas estão em [Contas a pagar e a receber](CONTAS_A_PAGAR_E_RECEBER.md#regras-permanentes).

## Do documento ao extrato

Contas a pagar e Contas a receber usam o mês civil do vencimento registrado como recorte mensal padrão, independentemente da competência econômica e da origem do título. Os indicadores de pagamento e recebimento usam as datas efetivas das baixas e dos estornos. A competência econômica e o ciclo da fatura permanecem registrados para as respectivas consultas.

A ocorrência situa a compra, a competência situa o consumo, o vencimento situa a obrigação e a data efetiva situa o caixa. Um documento previsto gera parcelas em aberto. A liquidação cria uma baixa, suas alocações, movimento assinado e auditoria em uma transação. Pagamentos parciais preservam o residual. Vencida é condição derivada de residual positivo e vencimento anterior à data de consulta. Uma baixa retroativa altera o extrato a partir da data efetiva, com auditoria no instante da operação.

Registrar abertura por movimento próprio datado. Ajuste exige justificativa e conciliação apresenta diferença antes de qualquer correção. Saldo em D = soma dos movimentos efetivados até D, inclusive contralançamentos. Transferir R$ 500,00 entre duas contas gera −500 e +500 na mesma transação. Transferência para investimento reduz liquidez imediata conforme flags da conta, preservando patrimônio. Empréstimo recebido aumenta caixa e principal devido. Amortização reduz principal. Juros, multas e tarifas são discriminados como encargos. Reembolso e estorno referenciam origem e reduzem consumo líquido. Cancelamento encerra somente o residual elegível. Estornar baixa exige contralançamento e reversão da alocação.

## Parcelas e cartões

Dividir em centavos inteiros, atribuir o resto à última parcela e exigir que cada parcela seja positiva. R$ 100,00 em três resulta em 33,33 + 33,33 + 33,34. Calcular meses a partir do dia de referência original e limitar ao último dia do mês. Antecipação registra principal baixado, desconto e desembolso efetivo. Preservar o histórico de parcelas liquidadas ou em ciclo fechado.

Usar processamento quando informado, senão compra. Encontrar o fechamento efetivo do cartão, com exceção por ciclo antes da regra padrão. No fechamento, a proposta inicial inclui a compra no próximo ciclo, configurável. Para fechamento 25 e vencimento 5, compras em 24/01 e 26/01 vencem em 05/02 e 05/03 respectivamente. Vencimento é a data configurada associada ao ciclo, ajustada ao calendário daquele mês. Alocar as parcelas seguintes aos ciclos consecutivos. Permitir corrigir a primeira fatura com motivo e auditoria.

Compra cria consumo e obrigação. Fatura agrega parcelas, créditos e encargos. Fechar exige conferência e congela composição. Pagar R$ 100 de uma fatura de R$ 300 gera uma saída de R$ 100 e deixa R$ 200 a pagar. Proposta de alocação determinística por vencimento e ID. Pagamento antecipado usa o mesmo serviço. Reabertura requer permissão e justificativa, preservando baixas. Estorno após fechamento gera crédito vinculado no ciclo permitido. Refinanciamento reclassifica saldo anterior em dívida vinculada e separa novos encargos. Limite utilizado soma obrigações de cartão em aberto inclusive futuras. Créditos e ajustes do emissor precisam de conciliação. Limite e cheque especial ficam fora do saldo livre.

## Projeção diária

1. Fixar grupo, contas incluídas, data-base após o encerramento do dia e cenário. Partir do razão nessa data. Distinguir saldo consolidado, imediatamente disponível, reservado e livre. Deduzir cada reserva protegida uma única vez dentro do conjunto de contas selecionado.
2. Expandir ocorrências até o horizonte. Identificar cada evento pela origem e ocorrência. O documento gerado substitui a previsão. Considerar o residual por data de caixa. Consolidar compras do cartão no vencimento da fatura. Parcelas diretas entram nos seus vencimentos. Separar atrasados em aberto e explicitar a data de regularização assumida.
3. Para cada categoria/mês, estimar o complemento variável por máximo(0, estimativa − realizado elegível − comprometido elegível), usando a mesma competência e perímetro. Parametrizar histórico de 3, 6 ou 12 meses ou estimativa manual. Alocar o complemento em dias explicitados no cenário. Ausência de histórico fica visível.
4. Acumular entradas e saídas por dia antes de resumir por mês. Conservar menor saldo diário, primeira data de déficit, conta afetada e origens. Transferências com só uma conta selecionada têm efeito líquido na seleção. Cenário realista usa contratos e médias. Otimista e conservador alteram só premissas identificáveis, preservando obrigações contratadas.
5. Reserva virtual reduz capacidade de compra. Transferência real para reserva movimenta duas contas. Vincular a provisão ao compromisso quando este surgir e substituir a previsão. Para R$ 2.400 em 12 aportes restantes e reserva zero, sugerir R$ 200 por aporte. Meta divide valor faltante pelos aportes restantes, alerta para recursos já destinados e distingue contribuição planejada de efetiva.

Orçamento proposto reconhece consumo integral por competência. Valor disponível = limite − realizado − compromissos ainda fora do realizado. Fatura paga não consome novamente o orçamento. Sinalizar normal até 70%, atenção até abaixo de 90%, crítico de 90% a 100%, excedido acima. Parâmetros editáveis.

## Monetta Decision

Executar duas vezes o mesmo motor sobre uma leitura consistente dos dados, primeiro com o cenário-base e depois com eventos hipotéticos. À vista gera saída datada. Entrada e parcelas incidem apenas sobre seus respectivos valores. Cartão usa ciclos e limite do cartão escolhido. Validar soma de entrada, parcelas e encargos contra o preço final. Estender o horizonte até o último vencimento ou data final solicitada, a que for maior.

Exibir séries diárias, comparação mensal, totais, vencimentos, saldo mínimo, primeiro déficit e seu valor, comprometimento da renda, metas e reservas atingidas. Separar problema já presente, agravamento e novo problema pelo par de resultados. Dados ausentes que alterem o diagnóstico produzem “Dados insuficientes”. Déficit novo/agravado, limite excedido ou obrigação inviabilizada produz “Não recomendada”. Violação de margem, meta ou orçamento produz “Atenção”. Para “Compatível”, verificar todas as condições do cenário. Exibir déficit preexistente mesmo se a compra não o agravar.

Comparar alternativas sob as mesmas premissas: descontos à vista, entrada, número de parcelas, cartões, adiamentos de 30/60/90 dias e meses seguintes. Ordenar por viabilidade, custo total e duração do compromisso. Encontrar preço máximo e poupança prévia por reavaliação do cenário. Uma entrada maior pode piorar o caixa inicial. Só apresentar melhora medida. Salvar a simulação como fotografia das premissas. Converter exige confirmação, revalidação transacional e chave idempotente.

## Indicadores e rastreabilidade

Patrimônio líquido soma ativos menos passivos abertos na data. Renda comprometida divide compromissos do período pela renda operacional do mesmo período. Participação essencial divide consumo essencial por renda. Taxa de poupança usa (renda operacional − consumo líquido) / renda operacional na competência. Reserva em meses divide reserva disponível por média mensal de despesas essenciais, exibindo janela e cobertura. Denominador zero gera “sem base”. Comparativos exibem diferença absoluta, percentual quando definido, perspectiva temporal e filtros. Cada valor deve abrir os registros que compõem numerador e denominador.


## Compras à Vista

Em Movimentações, Compras à Vista registra uma despesa cotidiana integralmente paga. A data informada vale para ocorrência, competência, vencimento e pagamento. Despesas continua aceitando obrigações, rateios e baixas posteriores. Somente meios ativos com movimentação imediata e sem exigência de cartão de crédito são elegíveis.

A operação comprar_vista identifica a origem do documento. O lançamento, a parcela única, o rateio, a liquidação e a saída passam pela transação financeira habitual, com chave de idempotência e auditoria. O saldo continua sendo a soma do extrato. A alteração corrige esses mesmos registros, preserva seus identificadores e audita os valores anteriores e posteriores. A versão lida protege contra edições concorrentes. O cancelamento gera contralançamento na data original e encerra o residual. Compras conciliadas ficam disponíveis somente para consulta. Compras canceladas permanecem na lista e ficam fora do total filtrado.

O cadastro de contrapartes já possui categoria_id. Compras à Vista e Despesas usam useCategoriaCredor para sugerir uma categoria ativa de despesa no primeiro rateio. A escolha manual tem precedência e remover o credor preserva a categoria. O lançamento nunca modifica o cadastro. A tela usa Page, Filters, DataGrid, RecordDialog e Feedback. Salvar e incluir outro conserva data, conta e meio de pagamento. A implementação utiliza as tabelas existentes e dispensa migration.

## Manutenção de documentos financeiros

- Uma receita ou despesa pendente, inclusive vencida, pode ser alterada pelos perfis Financeiro e Administrador enquanto todas as suas parcelas estiverem intactas. Um documento avulso parcialmente liquidado admite edição dos dados de identificação e observações enquanto conservar saldo. Baixas, inclusive estornadas, e cancelamentos protegem os dados financeiros do documento. Documentos previstos e compras à vista conservam seus fluxos próprios.
- A alteração conserva o identificador e a operação de criação do documento. Referências inativas já vinculadas podem permanecer. Se o cronograma direto precisar mudar, preservam-se vencimentos individuais já reprogramados quando o primeiro vencimento e o número de parcelas forem mantidos.
- Em Despesas, cada compra no cartão aparece uma vez, com o valor total, cartão, contagem de parcelas liquidadas e situação derivada. A ação **Visualizar parcelas** mostra as obrigações, seus vencimentos, a competência e a situação de cada fatura.
- Uma compra de cartão fica pendente antes de qualquer cobertura, parcialmente paga quando há cobertura parcial e paga quando todas as parcelas estão liquidadas. A cobertura segue a posição existente das parcelas, que inclui pagamentos, créditos e reclassificações. Uma fatura fechada pode comprometer uma compra pendente.
- Compras sem impedimentos admitem recálculo por valor, quantidade, cartão, ocorrência, processamento ou primeiro ciclo manual. O calendário aplica as regras e exceções do cartão e a prévia é revalidada na gravação. Os centavos residuais ficam na última parcela. Faturas de destino precisam estar abertas e livres de operações que comprometam a distribuição de cobertura. Os totais e o limite são derivados dos novos vínculos. Os ciclos antigos preservam o calendário mesmo quando a compra sai deles.
- Se houver ciclo encerrado, baixa ou evento de fatura que comprometa a compra, somente a descrição e as observações podem mudar enquanto houver saldo e o documento permanecer íntegro e sem parcelas canceladas. A auditoria preserva a versão anterior. Compras pagas ou canceladas ficam para consulta. As correções financeiras continuam usando as rotinas de estorno, cancelamento e reabertura aplicáveis.

## Exclusão definitiva

- Somente o perfil Administrador, com a permissão `excluir_definitivamente`, pode excluir registros da família selecionada. A API aplica essa regra em todos os pedidos de exclusão e responde com HTTP 403 quando o perfil não autoriza a ação.
- Cadastros admitem exclusão quando estiverem sem dependências. O saldo de abertura integra o histórico da conta, mesmo quando é zero. A API identifica dependências antes da remoção e as chaves estrangeiras do PostgreSQL continuam protegendo os vínculos.
- Documentos pendentes com edição integral e transferências ainda agendadas admitem exclusão. A remoção da compra inclui todas as suas parcelas, seus rateios e suas tags em uma transação. Todo impedimento em uma parcela bloqueia a operação inteira. Transferências efetivadas, baixas, conciliações, movimentos de conta e faturas são preservados em seus fluxos financeiros. Usuários e vínculos de acesso seguem a inativação.
- A trilha de auditoria preserva ator, família, instante, entidade, identificador e dados anteriores à exclusão. O número de documento de contrapartes é omitido, conforme a política aplicada a gravações de cadastros. Operações financeiras de origem ficam registradas para manter a idempotência de pedidos antigos.
- Despesas e relatórios de consumo usam o documento uma única vez, ou seus rateios quando a análise é por categoria. A projeção de caixa usa as parcelas diretas e os saldos das faturas nos vencimentos. O extrato e o saldo do Dashboard usam o razão da conta. Pagamentos e recebimentos afetam esse razão pelo evento de baixa.

Uma fatura de cartão representa uma única obrigação financeira lógica. As compras detalhadas e os complementos consolidados representam sua composição, não devendo gerar duplicidade na contabilização das despesas ou obrigações. Consulte [Faturas de Cartões](FATURAS_CARTOES.md).

Faturas e a agenda padrão da Central Financeira usam o vencimento como referência mensal. O fechamento define o ciclo de vinculação de compras e parcelas. A competência da compra define seu consumo econômico, incluindo o complemento e os ajustes conforme o ciclo que os originou. O caixa projetado acompanha os vencimentos e as previsões registradas. O caixa realizado e o histórico usam as datas dos movimentos ou eventos efetivos, inclusive os estornos.

## Projeções compartilhadas

Toda funcionalidade que realize projeções financeiras deverá utilizar o mecanismo centralizado de projeção do Monetta, considerando as previsões financeiras e evitando a duplicidade de despesas, receitas, compromissos e liquidações. Consulte [Previsões financeiras](PREVISOES_FINANCEIRAS.md).
