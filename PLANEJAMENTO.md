# Planejamento financeiro

Execute `npm run setup` antes de iniciar a versão com a migration 014. No Dashboard, abra o Assistente de planejamento. Ele consulta os cadastros e indica onde ajustar o mínimo por conta, as receitas e despesas recorrentes e os limites do mês. Cada etapa abre o formulário ou a lista de origem. Volte ao assistente para conferir os indicadores.

## Fluxo e calendário

O fluxo parte das movimentações efetivas até hoje em São Paulo e usa as contas marcadas para projeção. A janela acompanha RECORRENCIAS_JANELA_MESES até o limite de 12 competências incluindo a atual. As séries usam os documentos gerados pelo serviço de recorrências. O calendário apresenta uma agenda pesquisável, inclusive dos vencidos. Os atrasados entram no fluxo hoje. Títulos sem conta afetam apenas o consolidado. O filtro de datas recorta a série depois da acumulação.

O saldo livre desconta reservas virtuais. A coluna de disponibilidade imediata considera as contas marcadas como imediatas. Benefícios aparecem separados. Uma transferência agendada entra nas duas pontas e afeta apenas a ponta selecionada no filtro de conta. O fluxo aponta as contas abaixo do mínimo e o primeiro saldo livre negativo. O dashboard mantém a projeção de títulos e recorrências, sem os cenários de planejamento.

No **Calendário financeiro**, use o seletor **Competência** no cabeçalho para navegar entre meses ou exibir todos os registros da agenda. Em **Filtros**, as datas de competência definem um intervalo personalizado e podem ser combinadas com as datas da agenda, a conta e o cenário. Títulos diretos usam a competência do documento. Faturas usam o mês do vencimento registrado. Transferências agendadas, provisões e previsões usam sua data da agenda. O vencimento continua determinando os atrasos e o fluxo de caixa.

## Planos da família

- Em Orçamento mensal, escolha uma categoria e um mês. A compra conta pela competência, inclusive no cartão. Os rateios descontam cancelamentos proporcionalmente. Documentos previstos aparecem como compromissos. A liquidação da fatura não cria consumo. Normal até 70%, atenção acima disso, crítico de 90% a 100% e excedido acima de 100%. Os dois limites intermediários são editáveis.
- Em Previsões financeiras, a estimativa mensal é manual ou baseada nos 3, 6 ou 12 meses completos anteriores. Meses sem consumo contam como zero. Sem histórico positivo, o sistema sinaliza a ausência e não gera complemento. Os cenários otimista e conservador aplicam −10% e +10% à estimativa antes de descontar realizado e compromissos da categoria na família. Só o complemento positivo entra na conta escolhida. Previsões de meses encerrados deixam de afetar o caixa.
- Em Provisões financeiras, o aporte sugerido divide o valor faltante pelos meses até a data, incluindo o atual e arredondando para cima em centavos. A reserva é virtual. Para mover dinheiro use Transferências e evite reservar o mesmo recurso duas vezes. Vincular uma despesa direta aberta da mesma conta substitui a saída planejada pelas parcelas residuais e libera a reserva por vencimento. Após baixa integral a provisão vinculada fica encerrada. Se a conta do título mudar, revise o vínculo.
- Administrador e Financeiro podem manter planos. Consulta pode acompanhar e configurar suas notificações. Os comandos financeiros usam chave idempotente, versão, grupo e auditoria.

## Notificações internas

Em Visão geral, ajuste a antecedência em Alertas financeiros para 1, 3, 5 ou 7 dias. A API verifica os vencimentos no início da execução, a cada hora e ao abrir a caixa. Cada usuário recebe uma entrada por família, título, vencimento e etapa. A leitura é pessoal. A lista ativa descarta etapas anteriores e títulos sem saldo. A entrega é interna ao Monetta.

## Verificação

Em `backend/test/titulos.test.js`, a comparação diária parte de R$ 3.000 com reserva de R$ 200 e provisão de R$ 2.400. O teste vincula a despesa e efetiva a baixa, compara o saldo ao razão e verifica toda a série sem duplicidade. Há verificações de isolamento, orçamento, complemento e fila. Defina CHROME_PATH para habilitar os testes visuais, inclusive `backend/test/planejamento-interface.test.js`.

## Previsões recorrentes, consumo e cenários

Consulte [Previsões financeiras](PREVISOES_FINANCEIRAS.md) para recorrência, distribuição, classificação gerencial de faturas, competência, estimativas e encerramento. Os complementos são calculados em `backend/previsoes.js` e incorporados às projeções em centavos.

A [documentação das previsões financeiras](PREVISOES_FINANCEIRAS.md) reúne a auditoria, as regras de consumo, a prévia de estimativa e distribuição, a integração com a Central e o Decision e o procedimento de homologação das migrations 023 a 025.
