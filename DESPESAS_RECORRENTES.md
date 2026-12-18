# Despesas Recorrentes

Em **Movimentações → Despesas Recorrentes**, cadastre cobranças mensais, bimestrais, trimestrais, semestrais ou anuais. Informe o **Mês/ano final** diretamente, preencha **Nº de prestações** para calculá-lo pela periodicidade ou marque **Sem previsão de término**. O mês inicial conta como a primeira prestação. O credor é opcional. Seu cadastro pode sugerir uma categoria de despesa, que pode ser trocada no formulário. A prévia apresenta quantidade de cobranças, datas de vencimento, valores e forma de pagamento.

## Competências, vencimentos e faturas

- A competência inicial conta como a primeira ocorrência. A competência final é inclusiva. Uma série com término pode abranger até 600 competências. A periodicidade continua seguindo seu calendário original após uma suspensão. Ao mudar a periodicidade, o novo calendário começa na competência da alteração.
- Para pagamento direto, o dia configurado determina a ocorrência e o vencimento. No cartão, ele determina o dia da cobrança e o Monetta usa o calendário de fechamento para vincular a parcela única à fatura. O vencimento é o da fatura. Em um mês curto, o dia configurado é limitado ao último dia do mês, inclusive em fevereiro bissexto.
- Cada cobrança tem documento, parcela, competência e situação financeira próprios. Consulte e dê baixa em **Despesas** para pagamentos diretos ou pague a fatura do cartão. As faturas incluem as cobranças futuras materializadas. O limite utilizado passa a considerar cada cobrança recorrente na data da ocorrência.
- A coluna **Origem** distingue os lançamentos. Use **Visualizar recorrência de origem** em Despesas ou **Visualizar lançamentos gerados** na série para percorrer os vínculos.
- Séries com término são geradas integralmente. Nas demais, a geração se estende até uma janela de 12 competências, contando a partir da mais recente entre a competência inicial e a atual. Configure de 1 a 120 meses com `RECORRENCIAS_JANELA_MESES`. A API executa a rotina ao iniciar e a cada hora. Ao voltar após uma interrupção da API, gera as competências elegíveis que ficaram faltando.

## Alterações e situações

- Ao alterar uma cobrança elegível em **Despesas**, escolha **Apenas este lançamento**, **Este lançamento e os próximos** ou **Apenas os próximos lançamentos**. A primeira opção marca a cobrança como exceção. As demais criam ou atualizam uma versão da regra. Uma vigência posterior já cadastrada continua valendo a partir de sua própria competência.
- Lançamentos pagos, parcialmente pagos, cancelados, com histórico de baixa ou com vínculo impeditivo na fatura são preservados. A prévia mostra o impacto em reais e a quantidade de documentos alterados, cancelados, incluídos e preservados. É possível substituir exceções individuais ainda elegíveis.
- Uma recorrência fica **Programada** antes da competência inicial e **Ativa** durante a vigência. A suspensão vale a partir do primeiro mês informado até o mês anterior à retomada. Para retomar a partir de mês anterior ao atual, marque a autorização específica.
- **Encerrar** e **Cancelar recorrência** registram a primeira competência sem geração. O encerramento também pode ocorrer pelo fim natural da vigência. Quando uma série sem término recebe uma data de interrupção além da janela, a prévia inclui as cobranças ainda necessárias até o mês anterior. Ao suspender, encerrar ou cancelar, use a opção de cancelamento dos lançamentos pendentes para retirar as cobranças elegíveis. **Prorrogar** estende uma vigência com término definido e sem interrupção registrada. **Duplicar** abre um novo formulário com os dados do cadastro como ponto de partida.
- O perfil **Consulta** pode ler a série, os lançamentos e o histórico. **Financeiro** e **Administrador** podem movimentar. Apenas **Administrador** pode excluir definitivamente, quando todos os lançamentos vinculados permitem exclusão financeira. A exclusão confirmada remove o cadastro e essas cobranças na mesma transação e conserva a auditoria.

## Dados e operação

A migration `009-despesas-recorrentes.sql` cria `despesas_recorrentes`, `despesas_recorrentes_vigencias` e `despesas_recorrentes_suspensoes`. `lancamentos_financeiros` registra a série, a competência única da cobrança, o dia original e os indicadores de exceção e supressão. As chaves estrangeiras compostas mantêm os vínculos na mesma família. As visões de faturas e parcelas consideram o valor residual após cancelamento.

`backend/recorrencias.js` valida e calcula o calendário, as prévias e as transições. `backend/financeiro.js` persiste documentos e parcelas pela estrutura financeira existente. As alterações usam o bloqueio transacional da família, chave idempotente dos comandos, assinatura recalculada da prévia, versão do cadastro e índice único por série e competência. Os valores de entrada e saída são decimais e as somas no serviço usam centavos inteiros. A auditoria registra responsável, instante, vigência, alterações, impacto e motivo quando informado.

O dashboard mostra totais de recorrências por competência, pagamentos, pendências, séries ativas, encerramentos próximos, categorias e a projeção de 12 meses. O comprometimento usa as receitas lançadas para a competência e é omitido quando o total previsto é zero. O fluxo líquido usa parcelas diretas, faturas residuais e transferências agendadas segundo a configuração das contas. A projeção inclui os saldos antigos em aberto no primeiro mês. Uma cobrança de cartão entra no fluxo pela fatura.

Falhas na geração automática aparecem no cadastro, no histórico e no dashboard. Repetições do mesmo erro são consolidadas até que a geração volte a funcionar. Vencimentos pendentes aparecem em Despesas e em Contas a pagar. A opção **Pagar automaticamente no vencimento** ativa a baixa para ocorrências diretas elegíveis. Cobranças no cartão seguem o ciclo da fatura. Os alertas de vencimento ficam no Dashboard. Consulte [Contas a pagar e a receber](CONTAS_A_PAGAR_E_RECEBER.md).

## Arquivos da entrega

- Criados no backend `backend/recorrencias.js`, `backend/migrations/009-despesas-recorrentes.sql` e `backend/test/recorrencias.test.js`.
- Criados no frontend `frontend/Recorrencias.jsx`, `frontend/recorrencia/Formulario.jsx` e `frontend/CamposFinanceiros.jsx`.
- Atualizados no backend `backend/server.js`, `backend/financeiro.js`, `backend/documentos.js`, `backend/ciclos.js`, `backend/faturas.js` e `backend/test/interface.test.js`.
- Atualizados no frontend `frontend/src.jsx`, `frontend/navigation.js`, `frontend/Dashboard.jsx`, `frontend/Financeiro.jsx`, `frontend/Cadastros.jsx` e `frontend/ui/Page.jsx`. A grid desta fase usa atualmente a composição [MonettaGrid](frontend/shared/components/3TonDataGrid/MonettaGrid.jsx).
- Atualizados na configuração e no projeto `.env.example`, `README.md`, `ARQUITETURA.md`, `PADROES_UI_UX.md`, `PLANO_IMPLEMENTACAO.md` e `TESTES_FINANCEIROS.md`.
