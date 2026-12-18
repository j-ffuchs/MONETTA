# Fase 6 · Inteligência financeira

A versão atual do simulador, das preferências e dos alertas está descrita em [Monetta Decision](MONETTA_DECISION.md). O texto abaixo registra o fluxo original.

Em Planejamento, as quatro páginas usam as permissões da família ativa. Consulta pode visualizar registros e simular. Administrador e Financeiro podem gravar alterações, salvar simulações e confirmar a conversão. A atualização de uma instalação existente usa `npm run setup` e reinício da API.

## Metas financeiras

Defina o valor, a conta de projeção, o prazo e o acumulado. O aporte sugerido divide o restante pelos meses até o prazo, incluindo o mês atual, com arredondamento para cima em centavos. Atualize o acumulado ao destinar ou liberar recursos. O histórico registra cada variação, inclusive a troca de conta e a liberação ao arquivar. A reserva reduz o saldo livre no fluxo diário. Para mover dinheiro entre contas, use Transferências. Evite reservar o mesmo valor em uma meta e em uma provisão.

## Gestão de dívidas

Informe a data de contratação, o primeiro vencimento, o número de parcelas, o valor total já com encargos e, se aplicável, o credor. O cronograma separa principal e encargos por rateio proporcional ao valor contratado de cada parcela, com ajuste de centavos pelo acumulado. O lançamento cria uma única despesa parcelada. Para evitar duplicidade, registre somente obrigações que ainda não estejam em Contas a pagar. O menu da dívida abre a próxima parcela. Baixas e cancelamentos atualizam o saldo pelas regras de títulos.

## Lista de desejos e simulador

1. Cadastre um desejo e escolha **Simular compra** no menu da linha. Também é possível iniciar uma simulação independente.
2. Preencha conta ou cartão, categoria, datas e condições. O preço final é o preço informado mais encargos menos desconto. A entrada vence na compra e reduz o montante parcelado. O cartão determina a conta, os ciclos e o limite. As condições aceitam até 120 parcelas.
3. Compare o fechamento mensal e o saldo livre de cada dia. O primeiro déficit pode aparecer mesmo quando o mês termina positivo. O cálculo usa o razão e os eventos da Fase 5, reduz o complemento variável elegível e preserva a separação entre benefícios e dinheiro livre.
4. Compare pagamento à vista, entrada de 20%, 3, 6 ou 12 parcelas, cartões disponíveis, adiamentos de 30, 60 e 90 dias e os três meses seguintes. A opção à vista remove os encargos e aceita um desconto próprio. As demais opções mantêm os encargos informados. Cada alternativa é recalculada e ordenada por diagnóstico, preço final e último vencimento. Escolha **Usar condições** para revisar os dados.
5. Salve a simulação. Na lista, abra **Consultar simulação** e depois **Converter em despesa**. Apenas a confirmação cria o compromisso. Entrada e saldo parcelado geram documentos separados na mesma transação. A compra no cartão segue a fatura. A conversão não liquida contas. O desejo vinculado fica marcado como convertido.

## Interpretação e limites

- O horizonte inclui a janela do planejamento, a data final solicitada e o último vencimento. Se uma recorrência aberta ultrapassa os dados gerados ou falta histórico para uma previsão relevante, o diagnóstico sinaliza dados insuficientes.
- A comparação identifica déficit anterior, novo ou agravado, margem mínima, limite, orçamento e recursos destinados a metas e provisões. O comprometimento divide saídas por entradas sem transferências internas. Sem entradas, o percentual fica indisponível.
- O preço máximo é pesquisado até o preço informado. A poupança adicional é testada como saldo inicial extra na conta da compra até o valor do preço mais encargos. As pesquisas mantêm datas, entrada, encargos e desconto. Os resultados dependem dos dados cadastrados.
- A conversão reavalia a simulação salva sob o bloqueio da família e rejeita alterações nas premissas financeiras. Revise e salve uma nova simulação se as condições mudarem. A conversão pelo simulador aceita Compatível e Atenção. Os demais diagnósticos exigem revisão. Os fluxos normais de despesas permanecem disponíveis.
