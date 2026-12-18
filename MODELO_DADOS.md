# Modelo relacional inicial

Cada entidade de negócio tem id, grupo_id, datas de criação e alteração e ator responsável. Usar PK em id e UNIQUE(grupo_id,id) para FKs compostas entre registros do mesmo grupo. Catálogos editáveis são inicializados por família a partir de seeds com chave estável. Identidade e definições globais de permissão são exceções ao escopo familiar.

```mermaid
erDiagram
 USUARIOS ||--o{ USUARIOS_GRUPOS : participa
 GRUPOS_FINANCEIROS ||--o{ USUARIOS_GRUPOS : autoriza
 PERFIS ||--o{ USUARIOS_GRUPOS : atribui
 GRUPOS_FINANCEIROS ||--o{ CONTAS_FINANCEIRAS : possui
 BANCOS |o--o{ CONTAS_FINANCEIRAS : identifica
 TIPOS_CONTA ||--o{ CONTAS_FINANCEIRAS : classifica
 LANCAMENTOS_FINANCEIROS ||--|{ LANCAMENTOS_RATEIOS : distribui
 CATEGORIAS ||--o{ LANCAMENTOS_RATEIOS : classifica
 LANCAMENTOS_FINANCEIROS ||--|{ PARCELAS : origina
 CARTOES_CREDITO ||--o{ FATURAS_CARTAO : agrupa
 FATURAS_CARTAO |o--o{ PARCELAS : inclui
 PARCELAS ||--o{ ALOCACOES_LIQUIDACAO : recebe
 LIQUIDACOES ||--|{ ALOCACOES_LIQUIDACAO : aplica
 LIQUIDACOES |o--o{ MOVIMENTACOES_CONTA : contabiliza
 TRANSFERENCIAS |o--o{ MOVIMENTACOES_CONTA : contabiliza
 CONTAS_FINANCEIRAS ||--o{ MOVIMENTACOES_CONTA : registra
```

## Entidades e integridade

- **Identidade.** usuarios com login único, hash, ativo e troca obrigatória. sessoes guarda digest, expiração e revogação. usuarios_grupos é único por usuário e grupo. perfis_permissoes associa perfis a permissões. preferencias_usuario armazena tema. parametros_financeiros guarda margens e premissas versionadas por grupo.
- **Cadastros.** bancos tem código opcional verificado. tipos_conta define natureza e disponibilidade padrão. contas_financeiras referencia tipo e banco opcional, titular, mínimo e flags de consolidação, liquidez e projeção. categorias referencia categoria superior do grupo, com mesma natureza e validação de ciclos. tipos_pagamento declara exigência de cartão e liquidação. contrapartes, centros_custo e tags qualificam documentos. lancamentos_tags é uma associação única por par.
- **Origem.** lancamentos_financeiros guarda natureza, descrição, contraparte, ocorrência, competência, tipo de pagamento e valor nominal. lancamentos_rateios divide o valor por categoria. parcelas guarda sequência, vencimento, conta prevista e eventual fatura. UNIQUE(documento_id,numero). Somatório de parcelas e rateios deve fechar com o documento ao confirmar a transação.
- **Caixa.** liquidacoes identifica o pagamento ou recebimento efetivo, conta, data, valor e operação. alocacoes_liquidacao permite distribuir uma baixa por várias parcelas, com principal, juros, multa e desconto identificados. movimentacoes_conta é o razão assinado que origina o extrato. Cada linha referencia exatamente uma origem tipada (liquidação, transferência, abertura, ajuste ou contralançamento). Unicidade por origem e perna impede repostagem. transferencias referencia contas distintas e contém duas pernas opostas quando efetivada. conciliacoes registra conta, data de corte, saldo bancário informado e vínculos aos movimentos conferidos.
- **Crédito.** cartoes_credito guarda emissor, final de quatro dígitos, limites, conta padrão e dias do ciclo. excecoes_ciclo substitui datas por cartão/competência. faturas_cartao tem chave única por cartão/ciclo e datas efetivas. Itens de compra vêm das parcelas. Créditos e encargos têm origem identificada em itens de ajuste. A baixa da fatura distribui o pagamento pelas obrigações componentes. Totais pagos e em aberto são derivados dessas alocações.
- **Planejamento.** regras_recorrencia e ocorrencias distinguem regra e instância, com unicidade por regra/data nominal. orcamentos e orcamentos_itens definem mês, metodologia e categoria. provisoes e metas_financeiras têm objetivo, prazo, conta e destinação. metas_movimentacoes e alocações de reserva identificam valores efetivamente vinculados. dividas referencia credor e cronograma de principal e encargos. simulacoes_compra guarda inputs, versão do motor, premissas, data-base e resultados. lista_desejos pode originar simulação. Desejo ou simulação convertidos referenciam o documento definitivo.
- **Controle.** auditoria registra ator, grupo, operação, entidade, antes/depois filtrados e justificativa. requisicoes_idempotentes usa chave única por grupo/operação/chave, hash do pedido e resultado. O mesmo pedido retorna o resultado anterior e conteúdo divergente gera conflito.

Valores em NUMERIC(18,2), datas financeiras DATE e instantes TIMESTAMPTZ. CHECK para valores positivos, dias de 1 a 31 e sequência válida. Índices por grupo/conta/data/id no razão, grupo/vencimento em parcelas e grupo/cartão/competência em faturas. Restringir exclusão de origens com histórico. Bloquear parcelas e faturas em ordem estável antes de calcular saldo baixável. Integridade entre linhas exige serviço transacional e validação diferida ou reconciliação de controle. Saldos são reconstruíveis por soma do razão. Proposta de razão de caixa com subrazões de obrigações, suficiente para reconstruir caixa e passivos sem um plano contábil geral.

## Esquema entregue na Fase 2
A migration 002 cria os nove cadastros, o razão inicial movimentacoes_conta e requisicoes_abertura. FKs compostas vinculam referências ao grupo. Cada conta tem no máximo um movimento de abertura. A vista do saldo considera movimentos até o dia da consulta em America/Sao_Paulo. A migration 003 aplica sementes a cada família existente e instala um gatilho para novas famílias.

## Fase 3

A migration 004 preserva as aberturas existentes e amplia movimentacoes_conta com origem transacional e conciliação. lancamentos_financeiros, lancamentos_rateios e lancamentos_tags caracterizam o documento. parcelas define o cronograma. liquidacoes representa baixas individuais, com referência à operação de estorno. parcelas_posicao calcula o residual a partir das baixas vigentes, descontos e cancelamentos. transferencias guarda agendamentos e sua situação. conciliacoes conserva os valores de corte e os movimentos conferidos. operacoes_financeiras registra ator, assinatura, chave, tipo e resultado no mesmo commit que o razão.

## Fase 4

As migrations 005 a 007 acrescentam faturas por cartão/competência, vínculos de cartão no documento e de fatura na parcela, eventos da fatura, ajustes de limite e valor conferido no fechamento. posicao_faturas agrega compras, encargos, principal, créditos e pagamentos. posicao_parcelas_cartao distribui a cobertura pelos itens da fatura. parcelas_posicao continua sendo a fonte das baixas diretas. Pagamento e sua reversão ligam o evento da fatura e o movimento bancário pela mesma operação. A reclassificação vincula origem e destino e preserva os documentos de consumo.

## Manutenção de documentos

A migration 008 cria a vista `documentos_posicao`. Ela agrega a posição das parcelas informadas nas vistas existentes e combina essa posição com baixas, cancelamentos, vínculos e eventos de fatura para indicar situação e elegibilidade. A versão de manutenção considera o documento e suas parcelas para detectar alterações simultâneas. Os vínculos financeiros são validados novamente na transação de escrita.

`lancamentos_financeiros` já é a origem de despesas, receitas e compras no cartão. A migration acrescenta `primeira_competencia` e `motivo_ciclo` para preservar atribuições manuais. A recuperação de registros antigos utiliza a auditoria de atribuição vinculada ao documento e à família. Os identificadores, valores e vínculos existentes são conservados. A permissão de exclusão e os índices de referências de eventos de fatura são incluídos na mesma migration.

Compras → parcelas → faturas é o caminho das obrigações. Eventos da fatura identificam pagamentos, estornos, créditos, encargos e refinanciamentos. O pagamento do ciclo chega ao razão por `movimentacoes_conta`. A exclusão elegível remove explicitamente as parcelas, rateios e tags antes da origem. A auditoria tem referência própria ao alvo e permanece disponível após a exclusão.

## Receitas recorrentes materializadas

`receitas_recorrentes` identifica a série. `receitas_recorrentes_vigencias` registra regra, âncora, cálculo, data, natureza e referências. `receitas_recorrentes_suspensoes` registra intervalos e `calendario_receitas` agrupa datas por família e localidade. O vínculo no documento é único por série e competência. O documento guarda a regra aplicada e a memória. A parcela guarda o valor e a data previstos. A baixa registra valor, data e conta efetivos e pode encerrar a previsão com divergência. `tipos_conta.beneficio` identifica recursos de uso restrito. Consulte [Receitas Recorrentes](RECEITAS_RECORRENTES.md).

## Títulos e liquidações

A posição unificada `titulos_financeiros_posicao` consulta parcelas diretas e faturas. `liquidacoes.principal` determina a baixa do saldo. `liquidacoes.valor` representa o caixa depois de encargos e desconto. A chave de operação conecta a baixa ao razão e ao estorno. A preferência de antecedência do alerta referencia a associação de usuário e família. As migrations 011 a 013 e o fluxo transacional estão detalhados em [Contas a pagar e a receber](CONTAS_A_PAGAR_E_RECEBER.md).

## Fase 5

A migration 014 cria planos por grupo com controle de versão e referências compostas a contas, categorias e documentos. O índice mensal impede duplicar o mesmo tipo de plano por categoria. Cada documento pode substituir uma única provisão. A fila avisos_programados usa grupo, usuário, título, vencimento e etapa como chave e conserva a leitura pessoal. A série diária é calculada sob demanda, sem gravar movimentos projetados no razão.

## Fase 6

As migrations 015 e 016 adicionam objetivos e aportes_meta. Objetivos mantém os quatro tipos, versão de edição, vínculos de família e o retrato da simulação com data-base, versão do motor e assinatura. As dívidas reutilizam documentos, rateios e parcelas. A entrada de uma conversão possui vínculo próprio. Aportes_meta registra a variação da reserva virtual por conta e operação, sem alterar o razão.
