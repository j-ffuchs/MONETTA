# Receitas Recorrentes

Use **Movimentações → Receitas Recorrentes** para criar uma série. Selecione uma categoria de receita, a natureza do recurso, a conta de destino e um meio de recebimento direto. A fonte pagadora é opcional e usa o cadastro **Pessoas e estabelecimentos**. Uma categoria ativa de receita cadastrada na fonte é sugerida e pode ser substituída. Séries associadas à mesma fonte podem ser consultadas juntas pelo filtro e pela exportação CSV.

Informe o **Mês/ano final** diretamente, preencha **Nº de prestações** para calculá-lo pela periodicidade ou marque **Sem previsão de término**. O mês inicial conta como a primeira prestação.

## Valor e calendário

- **Fixo** gera o valor por ocorrência. **Estimado** registra a previsão e permite ajustá-la ao confirmar o valor efetivo. **Dia útil** multiplica o valor unitário pela quantidade de dias considerados na competência.
- O cálculo por dia útil parte de segunda a sexta. Cada série pode descontar feriados e dias não trabalhados independentemente. Em **Calendário de dias úteis**, cadastre feriados nacionais, estaduais e municipais e dias não trabalhados da família. A UF e o município configurados para a série determinam a aplicação das datas regionais. Quando duas datas coincidem, um mesmo dia entra uma vez no desconto.
- Uma ocorrência por dia útil admite ajuste individual da contagem. Zero dias mantém a ocorrência consultável com a situação **Sem crédito**. A memória de cálculo guarda a competência, dias no mês, finais de semana, os feriados e folgas descontados, a quantidade automática e manual quando houver, o valor unitário e a previsão.
- O calendário usa datas civis cadastradas pela própria família. As previsões dependem da cobertura cadastrada. Mudanças no calendário entram nas novas ocorrências. Para atualizar previsões existentes, use **Recalcular com o calendário atual** na alteração da série ou da ocorrência.
- A data prevista pode usar dia fixo, último dia do mês, primeiro, enésimo ou último dia útil. Para dia fixo, meses curtos usam o último dia disponível e, em seguida, aplicam o ajuste escolhido: manter, antecipar ou postergar. Nas regras de dia útil, o calendário de recebimentos pode considerar sábado. O sábado continua fora do cálculo automático do valor por dia útil. Feriados e folgas cadastrados influenciam as regras de data que usam o calendário.
- A configuração permite receber no mês anterior à competência, no mesmo mês ou no mês seguinte. Por exemplo, o quinto dia útil de fevereiro pode receber o salário de janeiro. O fluxo de caixa usa fevereiro nesse caso.

## Geração e vigências

O motor compartilhado em `backend/recorrencias.js` aplica periodicidade mensal, bimestral, trimestral, semestral e anual, competência inicial inclusiva, prévia, vigências, ciclo de vida, auditoria e reprocessamento. As despesas continuam usando as regras de pagamento e fatura. As receitas usam `backend/receitas-recorrentes.js` para validação de conta, cálculo de datas e valores e calendário familiar.

Séries com término geram todo o período de até 600 competências. Séries sem término usam `RECORRENCIAS_JANELA_MESES`, de 1 a 120, com padrão de 12 competências a partir da mais recente entre a inicial e a atual. A prévia confirma quantidade, primeiro e último recebimento, conta, fonte, valor-base, total do período gerado e projeção da janela. O servidor também expande a janela ao iniciar e a cada hora. A geração recupera competências elegíveis após uma interrupção da API. Uma série tem uma ocorrência por competência. Para adiantamento e pagamento complementar no mesmo mês, cadastre duas séries da mesma fonte.

No cadastro, a alteração por competência cria uma vigência. Pelo lançamento, escolha apenas este, este e os próximos ou apenas os próximos. A alteração individual vira uma exceção. A edição em conjunto preserva recebimentos, baixas parciais, cancelamentos, histórico de baixa e exceções individuais, salvo substituição expressa de exceções elegíveis. Vigências posteriores continuam efetivas em suas próprias datas. É possível substituir o valor-base ou aplicar um percentual sobre o valor-base em vigor na competência efetiva. A prévia apresenta o impacto por competência e os totais. A auditoria registra ator, horário, operação, vigência, valores antes e depois, campos, lançamentos afetados e motivo.

Use **Alterar período** no menu da série para ajustar a competência inicial, a final ou marcar **Sem previsão de término**. A prévia mostra lançamentos a gerar, reabrir, cancelar e preservar. Ao encurtar o período, pendências elegíveis fora dele são canceladas. Recebimentos, baixas parciais e cancelamentos individuais são preservados. Ajustes individuais pendentes só são cancelados se a opção correspondente for marcada. A alteração preserva a periodicidade e as vigências já cadastradas. Se o início for antecipado para antes da primeira vigência, o trecho novo usa a regra inicial com a nova competência como referência.

Suspensão registra um intervalo de competências. A reativação pode gerar o que faltou e restabelecer os lançamentos suprimidos pelo motor. Cancelamentos feitos diretamente em Receitas permanecem cancelados. Encerrar e cancelar registram a primeira competência sem geração. A opção de cancelar os lançamentos pendentes aplica a mudança financeira aos elegíveis. Duplicar abre um cadastro independente a partir da regra disponível.

## Recebimento, benefício e caixa

Os lançamentos aparecem em **Receitas** com origem **Recorrente**. Use **Visualizar recorrência de origem** para ir ao cadastro ou **Visualizar lançamentos gerados** para consultar previsão, recebimentos, conta, diferença, situação e memória de cálculo. Uma previsão pendente só afeta projeções. Ao confirmar o recebimento, a baixa registra valor, data efetiva e a conta escolhida entre as compatíveis. É possível manter uma baixa parcial ou encerrar a previsão com valor diferente. A operação preserva o valor e a data previstos. Um estorno reabre o residual aplicável.

**Contas a receber** também consulta as ocorrências e oferece baixa total ou parcial. A opção **Registrar o recebimento automaticamente no vencimento** precisa ser ativada na vigência. Ela usa a conta e o meio configurados e respeita a natureza financeira ou de benefício. Após estorno, a baixa precisa ser refeita manualmente.

Para VA, VR ou benefício flexível, crie um **Tipo de conta** com a opção **Conta de benefício de utilização restrita** e use esse tipo na abertura da conta. A classificação acompanha o histórico da conta. Um auxílio pago em dinheiro usa a natureza Financeira. **Compras à Vista**, **Despesas**, **Extrato financeiro** e o cadastro de contas usam os controles habituais para consultar e gastar o saldo de benefícios. Contas de benefício têm compra à vista e movimentação direta. Faturas de crédito e transferências entre recursos livres e restritos são bloqueadas.

No dashboard e no extrato, saldo livre soma as contas financeiras que não são de benefício. Saldo em benefícios soma as contas restritas. O saldo consolidado segue a opção **Incluir no saldo consolidado** de cada conta. A projeção combina o residual das parcelas, faturas e transferências agendadas por data prevista. É possível consultar o saldo projetado de uma conta com a opção **Incluir nas projeções** ativa. Os totais de recebimentos realizados usam a data efetiva. O resultado financeiro recorrente subtrai das receitas financeiras previstas as despesas recorrentes que usam dinheiro livre, incluindo as cobranças recorrentes no cartão pelo vencimento da fatura. O painel apresenta em separado o resultado e o uso mensal de benefícios.

## Dados, permissões e operação

A migration `010-receitas-recorrentes.sql` cria `receitas_recorrentes`, `receitas_recorrentes_vigencias`, `receitas_recorrentes_suspensoes` e `calendario_receitas`. Os documentos guardam a origem, competência única por série, configuração aplicada, memória e marcadores de exceção e supressão. Cada ocorrência gera um documento, uma parcela direta e um rateio. A coluna `encerra_previsao` nas baixas permite encerrar uma previsão por divergência sem sobrescrever o documento. O banco preserva o vínculo entre registros da mesma família. Os comandos usam idempotência, prévia revalidada e um bloqueio transacional por família. A rotina automática usa o mesmo bloqueio e grava falhas no cadastro e no histórico.

Consulta pode ler séries, ocorrências, indicadores, histórico e calendário. Financeiro e Administrador podem movimentar e manter o calendário. A exclusão definitiva de uma série exige Administrador e lançamentos elegíveis. A auditoria permanece disponível no banco após a remoção. Os comandos usam o prefixo `receita_recorrencia_` para distinguir as operações e os históricos.

A matriz e os comandos de teste estão em [Testes financeiros](TESTES_FINANCEIROS.md). Use `npm run setup` para aplicar a migration na base configurada da instalação.

## Evolução avaliada

- Décimo terceiro já pode ser representado por séries anuais independentes, com valores e datas próprios para cada parcela. Antecipações de férias e bonificações têm lançamento avulso ou estimado vinculado à mesma fonte. Um vínculo empregatício formal exigiria definir empregadores múltiplos, datas do vínculo e migração das fontes atuais.
- Alertas de atraso, término próximo, divergência e falha de geração aparecem no painel ou no cadastro. Antecedência configurável e notificações exigem preferências por usuário, fila e deduplicação de entregas.
- Evolução histórica da renda, simulação de alteração de renda e comprometimento por financiamento ou cartão são retomados no planejamento. Nesse recorte será necessário distinguir compromissos recorrentes, obrigações parceladas e pagamentos de fatura para evitar dupla contagem.

## Arquivos da entrega

- **Criados no backend** · [receitas-recorrentes.js](backend/receitas-recorrentes.js), [projecoes.js](backend/projecoes.js), [migration 010](backend/migrations/010-receitas-recorrentes.sql) e [testes de receitas](backend/test/receitas-recorrentes.test.js).
- **Criados na interface** · [CamposReceita.jsx](frontend/recorrencia/CamposReceita.jsx) e [Calendario.jsx](frontend/recorrencia/Calendario.jsx).
- **Alterados no backend e no modelo compartilhado** · [recorrencias.js](backend/recorrencias.js), [financeiro.js](backend/financeiro.js), [documentos.js](backend/documentos.js), [faturas.js](backend/faturas.js), [cadastros.js](backend/cadastros.js) e [cadastros.json](shared/cadastros.json).
- **Alterados na interface** · [Recorrencias.jsx](frontend/Recorrencias.jsx), [Formulario.jsx](frontend/recorrencia/Formulario.jsx), [Financeiro.jsx](frontend/Financeiro.jsx), [Dashboard.jsx](frontend/Dashboard.jsx), [Cadastros.jsx](frontend/Cadastros.jsx), [Cartoes.jsx](frontend/Cartoes.jsx), [useCategoriaCredor.js](frontend/useCategoriaCredor.js), [src.jsx](frontend/src.jsx) e [navigation.js](frontend/navigation.js). As grids da revisão usam atualmente [MonettaGrid](frontend/shared/components/3TonDataGrid/MonettaGrid.jsx) e [Status](frontend/ui/Status.jsx) com Page, Filters, RecordDialog, ConfirmDialog e os campos financeiros.
- **Testes e documentação atualizados** · [roteiro de interface](backend/test/interface.test.js), [README](README.md), [arquitetura](ARQUITETURA.md), [decisões técnicas](DECISOES_TECNICAS.md), [modelo de dados](MODELO_DADOS.md), [padrões de UI](PADROES_UI_UX.md), [plano](PLANO_IMPLEMENTACAO.md) e [testes financeiros](TESTES_FINANCEIROS.md).
