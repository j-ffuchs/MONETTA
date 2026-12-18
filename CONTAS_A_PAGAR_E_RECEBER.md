# Contas a pagar e a receber

A integração com [Faturas de Cartões](FATURAS_CARTOES.md) mantém um título por cartão e mês de fechamento. A confirmação atualiza o título existente. A diferença entre a previsão e os compromissos conhecidos participa do fluxo projetado.

## Arquitetura

Receitas, despesas, compras à vista e compras no cartão já usavam `lancamentos_financeiros` e `parcelas`. Antes desta entrega, o formulário e o serviço exigiam conta e meio para lançamentos diretos. O banco exigia meio e pelo menos conta ou cartão no documento. A liquidação já tinha conta própria, com o meio herdado do documento e o saldo calculado a partir do valor efetivo acrescido do desconto de antecipação.

`lancamentos_financeiros` continua sendo o documento de origem. Seu valor é distribuído em `parcelas` e o resto da divisão em centavos fica na última. Cada parcela direta é um título com vencimento, saldo e histórico próprios. A fatura é o título de caixa das compras no cartão. Suas parcelas componentes explicam o consumo e podem ser abertas na conferência do ciclo. A view `titulos_financeiros_posicao` reúne essas duas fontes para consultas, projeções e alertas.

`liquidacoes` registra as baixas diretas. A referência a `operacoes_financeiras` liga cada baixa à sua movimentação no razão, quando houver caixa, e identifica o usuário responsável. `eventos_fatura` continua registrando as operações de cartão. `auditoria` preserva as alterações e os motivos. A única tabela nova guarda a antecedência dos alertas por usuário e família.

## Regras permanentes

1. O documento pendente admite conta financeira e meio de pagamento ou recebimento em branco. Os campos preenchidos no documento são sugestões para a baixa.
2. A liquidação direta exige uma conta ativa, meio ativo sem exigência de cartão e data efetiva entre a abertura da conta e o dia atual. Em pagamentos de faturas, a conta também precisa ser de livre utilização.
3. Um título pendente afeta as projeções pelo saldo restante. O saldo realizado continua vindo dos movimentos efetivados.
4. Cada baixa registra principal, juros, multa, desconto e valor efetivo. O principal abate o título. O valor efetivo, calculado como principal mais juros e multa menos desconto, movimenta a conta. Um valor efetivo zero encerra o principal correspondente sem lançamento de caixa.
5. Um título pode receber várias baixas, inclusive em contas e meios diferentes. O principal precisa ser positivo e caber no saldo. A situação financeira e o prazo são indicadores independentes. Um título parcialmente pago pode estar vencido.
6. Estorno exige motivo e preserva a baixa original. Quando houver caixa, registra um movimento inverso. O saldo é reaberto pelo principal estornado. Baixas conciliadas ficam protegidas.
7. Compras de cartão entram no fluxo pela fatura. Juros, multas e créditos do cartão são registrados no ciclo. Ao liquidar a fatura, a baixa usa o saldo consolidado do ciclo, sem replicar encargos no pagamento. A baixa direta de uma obrigação avulsa com cartão de crédito permanece fora deste fluxo.
8. Recorrências geram uma ocorrência por série e competência. O padrão é manter essas ocorrências pendentes. A baixa automática exige a opção explícita no formulário. Ela só se aplica às ocorrências elegíveis a partir da ativação, após atingir o vencimento e enquanto o responsável tem permissão. Um título com histórico de baixa fica fora do processamento automático, inclusive após estorno.
9. Grids de títulos, histórico, lote, vencimentos e alertas usam `MonettaGrid`, `3TonDataGrid` e `TagSearchPanel`. Os filtros de negócio reduzem o conjunto e a pesquisa local aplica as tags antes da paginação.
10. Financeiro e Administrador operam baixas e alterações. Consulta tem acesso à leitura e pode ajustar os próprios alertas. A exclusão definitiva exige Administrador e documento integralmente elegível, sem histórico financeiro ou dependências. A exclusão de um documento abrange suas parcelas. Títulos recorrentes conservam o vínculo com sua série.
11. O cancelamento exige justificativa e saldo em aberto. Liquidações vigentes precisam ser estornadas antes do cancelamento. A manutenção de títulos com saldo e histórico de baixa fica limitada aos dados de identificação e observações. Uma parcela avulsa pendente sem baixa vigente admite reprogramação conforme a integridade do documento.
12. Toda escrita financeira usa a transação do serviço e o bloqueio por família. Um lote confirma o saldo de cada título e o total antes de gravar. Cada item tem operação própria vinculada ao lote. A chave da requisição protege a repetição com o mesmo conteúdo.
13. Cada obrigação tem uma origem única. A projeção e as telas operacionais leem as mesmas parcelas diretas e faturas, com escopo da família autenticada.

## Operação das telas

Em **Movimentações**, abra **Contas a pagar** ou **Contas a receber** para criar e consultar títulos. Em **Receitas** e **Despesas**, deixe a opção imediata desmarcada para lançar um título pendente. Ao marcar **Pagar agora** ou **Receber agora**, informe conta, meio e data da liquidação. A categoria padrão da contraparte é sugerida e pode ser trocada no lançamento.

As ações da linha abrem a consulta, o documento, a recorrência de origem e o histórico. O diálogo de recebimento usa largura média em desktop e uma linha inteira para o meio de recebimento. Em telas estreitas, os campos ficam empilhados. Selecione títulos que tenham saldo em aberto para liquidá-los em lote. A prévia confirma cada saldo antes de aplicar uma conta, um meio e uma data comuns.

**Contas a pagar e Contas a receber usam o vencimento como referência padrão do filtro mensal para todas as origens.** A grade reúne parcelas diretas e uma obrigação por fatura, com o vencimento de cada registro. O mês abre pela data civil de São Paulo. O diálogo **Filtros** permite personalizar o intervalo de vencimento e cruzá-lo com competência, data efetiva de pagamento ou recebimento, situação, contraparte, categoria, origem e demais critérios. O cabeçalho identifica o vencimento e mostra os intervalos adicionais ativos. A opção **Todos** retira o recorte mensal e conserva os filtros adicionais. A exportação usa as linhas da grade conforme o alcance escolhido no diálogo.

| Indicador | Regra |
| --- | --- |
| Total em aberto | Soma dos saldos residuais positivos dos títulos da grade. |
| Total vencido | Saldo em aberto com vencimento anterior a hoje, dentro do conjunto da grade. |
| A pagar/receber hoje | Saldo em aberto da grade com vencimento no dia civil atual de São Paulo. |
| Próximos 7 dias | Saldo em aberto da grade com vencimento de amanhã até o sétimo dia, inclusive. |
| Pago/Recebido no período | Soma líquida por data efetiva, com cada estorno ou reversão contado na sua própria data. Usa as datas do recorte rápido como janela de caixa, ou o intervalo de realização informado no diálogo. Inclui títulos liquidados nessa janela mesmo quando vencem fora dela. Com **Todos**, usa todo o histórico elegível ou o intervalo de realização informado. |

Os indicadores respeitam os filtros de negócio aplicáveis, as tags e os filtros da grid antes da paginação. O aviso de vencidos anteriores soma as pendências que venceram antes do mês selecionado e antes de hoje. O atalho abre uma consulta de pendências anteriores com saldo próprio. Esse saldo fica fora do total em aberto do mês selecionado. A consulta separada já atende à revisão de vencidos sem misturar seus valores aos compromissos do mês.

O Dashboard usa o saldo realizado de hoje como base. A projeção oferece janelas de 7, 15, 30, 60 e 90 dias e um intervalo personalizado. Os vencidos em aberto entram no primeiro dia da projeção. Um título sem conta participa do consolidado e fica sem atribuição em consultas por conta. O fluxo livre e o dos benefícios são somados separadamente. Os alertas são calculados a partir das posições vigentes, com uma linha por título e atalho direto. A antecedência é de 3 dias por padrão, ajustável para 1, 3, 5 ou 7 dias. O alerta de déficit usa o horizonte padrão de 30 dias.

## API e migrations

- `GET /api/v1/financeiro/contas-a-pagar` e `GET /api/v1/financeiro/contas-a-receber` aceitam `vencimentoDe` inclusivo, `vencimentoAte` inclusivo e `vencimentoAntes` exclusivo. Os limites entram como parâmetros SQL sobre a coluna de vencimento. `competencia*` continua disponível para o recorte econômico, usando o ciclo para faturas. `pendentes=1` seleciona saldos residuais e `titulo` permite consulta direta por ID no escopo autorizado.
- `realizacao=1` seleciona títulos com eventos de caixa na janela opcional `realizacaoDe`, `realizacaoAte` ou `realizacaoAntes` e retorna a soma líquida da janela em `liquidado_periodo`. O modo anterior com `de` e `ate` continua disponível para consumidores legados.
- A correção do filtro mensal e dos indicadores usa as tabelas e views existentes. Dispensa migration e preserva datas, saldos, identificadores e relacionamentos.
- `GET /api/v1/financeiro/titulos/:id/historico` devolve eventos e baixas. O ID usa `parcela-<id>` ou `fatura-<id>`.
- `GET /api/v1/financeiro/projecao` retorna saldos, indicadores, possíveis déficits e próximos vencimentos. Aceita `de` e `ate`.
- `GET /api/v1/financeiro/alertas` consulta alertas e `PUT` altera a preferência do usuário.
- `POST /api/v1/financeiro/liquidar_lote` processa títulos da mesma natureza com saldo confirmado. `POST /api/v1/financeiro/liquidar_fatura` exige conta e meio explícitos. `POST /api/v1/financeiro/liquidar` aceita `principal` e os encargos da baixa direta. O payload histórico com `valor` efetivo, desconto de antecipação e confirmação de receita recorrente com divergência continua disponível para os fluxos existentes.
- `011-titulos-financeiros.sql` permite previsões opcionais, estende as baixas, adiciona posição financeira e preferências de alerta. O preenchimento histórico calcula o principal como valor efetivo mais desconto e recupera o meio do documento pela regra vigente à época. O razão e os identificadores são preservados.
- `012-liquidacao-automatica-recorrencias.sql` introduz a configuração por vigência e a data de elegibilidade por documento.
- `013-comprovantes-fatura.sql` guarda observações e referência de comprovante do pagamento de fatura.

## Compatibilidade e extensões

- Compras à Vista conserva sua rotina de correção e cancelamento. A listagem de contas mostra seu resultado, e o estorno dessa compra começa na tela de origem.
- A rota legada `pagar_fatura` atende integrações que não enviavam meio. As telas atualizadas usam `liquidar_fatura`. Pagamentos históricos de fatura podem exibir meio em branco porque o fluxo anterior não o registrava.
- O campo de comprovante guarda uma referência textual. Uma próxima etapa pode acrescentar armazenamento privado, autorização por família, checagem do tipo real do arquivo, limite de tamanho e URLs temporárias para consulta. O projeto atual não tem infraestrutura de envio e armazenamento de anexos.

## Auditoria das referências temporais

| Consulta | Referência verificada no código |
| --- | --- |
| Contas a pagar e a receber | A grade usava a competência da parcela ou do ciclo da fatura e o indicador de caixa dependia dos títulos dessa grade. Agora a grade usa vencimento, e a realização usa sua própria consulta. |
| Faturas, Meus Cartões e lançamento manual | A referência usa o vencimento da fatura. O fechamento e a chave do ciclo controlam alocação de compras e gravações. |
| Central Financeira | A agenda padrão usa vencimento e identifica pendências anteriores separadamente nos indicadores. A consulta opcional por competência permanece disponível. A realização agora soma baixas e estornos nas respectivas datas efetivas. |
| Fluxo projetado e Monetta Decision | O saldo residual entra pelo vencimento ou data estimada da obrigação. A projeção aloca os atrasos segundo o horizonte e a premissa de regularização. O simulador usa o mesmo conjunto de obrigações da Central. |
| Fluxo realizado, extrato e histórico | O realizado usa `movimentacoes_conta.data_efetiva`. O histórico usa a data dos eventos e preserva baixas e estornos vinculados. |
| Dashboard | O saldo vem do extrato. Vencimentos e projeção usam a agenda financeira. O resumo de faturas mostra o mês de referência e os resumos econômicos de recorrências identificam a competência. |
| Listagens e relatórios econômicos | Despesas, Receitas e Orçamento Mensal usam competência. O calendário financeiro identifica competência do lançamento ou referência da fatura na agenda, enquanto a série projetada usa a data de caixa. |
| Exportações | O CSV usa as linhas selecionadas, da página ou de toda a grade filtrada. A coluna de referência de fatura preserva sua ordem cronológica e exporta o rótulo de mês e ano. |

## Arquivos da correção do filtro mensal

- Backend. `backend/competencia.js`, `backend/titulos.js` e `backend/central-financeira.js`.
- Interface. `frontend/Titulos.jsx`, `frontend/CentralFinanceira.jsx`, `frontend/Financeiro.jsx`, `frontend/competencia.js` e `frontend/ui/MonettaCompetenciaFilter.jsx`. Os arquivos `3TonDataGrid.tsx` e `types.ts` da grid compartilhada permitem ao resumo usar as linhas relacionadas já filtradas pelas tags e pelas colunas.
- Testes. `backend/test/competencia.test.js`, `backend/test/titulos.test.js`, `backend/test/titulos-interface.test.js` e `backend/test/faturas-consolidadas.test.js`.
- Documentação. `AGENTS.md`, `REGRAS_NEGOCIO.md`, `FATURAS_CARTOES.md`, `COMPETENCIA.md`, `CONTAS_A_PAGAR_E_RECEBER.md`, `CENTRAL_FINANCEIRA.md`, `PADROES_UI_UX.md` e `TESTES_FINANCEIROS.md`.

## Arquivos da entrega

- Criados no backend. `titulos.js`, migrations `011` a `013`, `test/titulos.test.js` e `test/titulos-interface.test.js`.
- Criados no frontend. `Titulos.jsx` e `ProjecaoFinanceira.jsx`.
- Alterados no backend. `cadastros.js`, `documentos.js`, `faturas.js`, `financeiro.js`, `projecoes.js`, `recorrencias.js`, `valores.js` e `test/interface.test.js`.
- Alterados no frontend. `CamposFinanceiros.jsx`, `Cartoes.jsx`, `Dashboard.jsx`, `Financeiro.jsx`, `navigation.js`, `src.jsx`, `recorrencia/CamposReceita.jsx`, `recorrencia/Formulario.jsx` e `ui/Status.jsx`.
- Documentação atualizada. `ARQUITETURA.md`, `DESPESAS_RECORRENTES.md`, `MODELO_DADOS.md`, `PADROES_UI_UX.md`, `PLANO_IMPLEMENTACAO.md`, `README.md`, `RECEITAS_RECORRENTES.md`, `REGRAS_NEGOCIO.md` e `TESTES_FINANCEIROS.md`.
