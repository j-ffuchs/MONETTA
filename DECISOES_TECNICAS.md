# Decisões para aprovação

**Fundação proposta.** Manter React, Material UI, Emotion, Express, Sequelize e sessões persistidas. Usar driver pg, migrations versionadas e seeds com chaves estáveis. Separar migração da inicialização normal. Propor Vite para substituir react-scripts, sujeito ao teste de build e compatibilidade com MUI na Fase 1. O projeto terá dependências, portas configuráveis, cookies e bancos próprios.

**Valores e concorrência.** Converter strings decimais validadas em centavos BigInt no domínio. Serializar novamente como decimal. Em transação, registrar idempotência, bloquear recursos afetados, revalidar saldo da obrigação e gravar fatos e auditoria juntos. Versão otimista em edição de cadastro e fechamento de ciclo. Retentar deadlock com a mesma chave e limite de tentativas.

**Questões de política a validar**

- Administração será por família. Confirmar quem autoriza a criação de uma nova família e se o mesmo usuário poderá alternar grupos já na primeira entrega.
- Propor competência integral da compra para orçamento. Caso se deseje competência de parcelas, identificar metodologia no orçamento e nos comparativos. Definir tratamento de devoluções após o encerramento mensal.
- Propor fechamento no dia para o ciclo seguinte e exceção manual por competência. Confirmar deslocamento por feriado, tratamento de crédito excedente e quando o emissor recompõe limite em refinanciamento.
- Confirmar se a instituição aceita pagamento superior ao saldo. Proposta inicial limita a baixa ao residual, com crédito avulso identificado separadamente.
- Para vencidos, propor projeção de regularização no primeiro dia projetado com identificação explícita. Confirmar política para itens sem nova data e renda incerta.
- Confirmar patrimônio de investimentos e moeda estrangeira. Proposta inicial BRL com saldos informados e ajustes auditáveis. Uma conta internacional exigirá política cambial antes de consolidar outra moeda.
- Definir se a reserva mínima é por conta ou familiar, prioridade entre reservas, metas e provisões e critério para renda insuficientemente documentada. Exibir alertas sobre recursos disputados.

**Riscos e melhorias.** Usar índices e paginação por grupo/data para evitar extratos lentos. Medir consultas de projeção em até 24 meses antes de materializar agregados. Aplicar testes de escopo também em filtros e exportações. Separar privilégio de criação do banco do acesso da API. Usar digest de sessão, TLS e cookie Secure em produção. Verificar origem de requisições mutáveis e expirar sessões ao inativar usuário. Filtrar segredos da auditoria. Manter referências entre compra, parcela, fatura, baixa e extrato navegáveis para explicar divergências. Em importação futura identificar arquivo, conta e transação externa para conciliar com lançamentos existentes.

**Continuidade.** Planejar pg_dump em formato custom, armazenamento criptografado com acesso restrito e restauração com pg_restore em base isolada. Registrar versão, data de corte, contagens e reconciliação dos saldos após restauração. Definir retenção, intervalo e prazo de recuperação com o proprietário antes de produção.

## Decisões aplicadas na Fase 1
A instalação local usa npm workspaces, React com MUI e Vite, Express e Sequelize com queries parametrizadas. A sessão dura oito horas e a troca de senha revoga as sessões anteriores. O seed provisiona a família inicial. A gestão de membros exige a permissão gerir_membros do grupo selecionado. A inativação vale para o vínculo familiar. O tema pertence ao usuário.

## Fase 2
Códigos bancários iniciais permanecem nulos até verificação. Inativação e número de versão preservam histórico e detectam edição concorrente. As chaves de seed são estáveis após renomear registros. O cadastro de conta cria uma abertura inclusive quando o valor é zero. Uma chave de requisição permite repetir a abertura com os mesmos dados sem duplicação. Uma alteração posterior de saldo será uma movimentação da Fase 3.

## Fase 3

A API serializa comandos financeiros por grupo usando lock transacional e valida a chave idempotente antes de contabilizar. O valor é NUMERIC no PostgreSQL e BigInt em centavos durante operações Node. O limite inicial é de 600 parcelas. A distribuição preserva o dia-âncora, com o resto na última parcela. O desconto de antecipação reduz o residual e somente o valor efetivamente pago entra no razão. As duas pernas de uma transferência compartilham operação. O pagamento exige data efetiva desde a abertura até hoje. A conciliação registra uma fotografia do saldo calculado no corte e não altera o saldo. O extrato de todas as contas inclui ambas as pernas de transferências internas. Operações com faturas serão introduzidas na Fase 4.

## Fase 4

A competência identifica o mês do fechamento. A data de processamento prevalece quando informada. Dias inexistentes são limitados ao último dia do mês. Quando o dia nominal de vencimento é menor ou igual ao dia de fechamento, o vencimento padrão ocorre no mês seguinte. A fatura materializada conserva sua regra e suas datas. Uma exceção explícita pode atualizar um ciclo aberto e seus vencimentos. O fechamento exige conferência do total e conserva o valor conferido para consulta após pagamentos e reclassificações.

A compra usa o documento de despesa e seus rateios, com a obrigação vinculada à fatura. A baixa ocorre exclusivamente na fatura. O limite utilizado considera saldos de todos os ciclos e ajustes explícitos do emissor, com piso zero. A compra acima do disponível é recusada. A distribuição do saldo coberto pelas parcelas é calculada por vencimento e identificador, com créditos e pagamentos aplicados uma única vez por fatura. O estorno referencia a parcela original, inclusive quando o crédito é lançado em outro ciclo. Um saldo credor pode ser transportado mediante confirmação. Refinanciamento move o principal entre ciclos e registra os encargos separadamente.

## Melhorias futuras para manutenção financeira

- **Consulta de auditoria administrativa.** As exclusões ficam no banco, e a consulta operacional exige acesso técnico. Uma página de auditoria com filtros por entidade, usuário, data e família permitiria localizar alterações e exclusões. Complexidade média. Afeta Configurações e usa a trilha existente.
- **Navegação da compra para a fatura.** Os detalhes identificam o ciclo e a fatura, e a conferência do emissor fica em outra página. Links para abrir a fatura no cartão e na competência corretos reduziriam etapas na conferência e reutilizariam o identificador existente. Complexidade baixa. Afeta os detalhes do documento e a seleção em Faturas.
- **Correção de baixas conciliadas e períodos encerrados.** A manutenção do documento bloqueia histórico de baixa. Uma política explícita para desfazer conciliação, corrigir em período aberto e reabrir documentos ampliaria as opções de correção com trilha de justificativas. Complexidade alta. Afeta extrato, conciliação, estornos e relatórios por período.

## Padronização da interface antes da Fase 5

O SCOUNTAS orienta a navegação e o sistema visual. O Monetta adota BrowserRouter, grupos expansíveis, tema central e uma adaptação local do 3TonDataGrid com colunas e ações parametrizadas. As páginas de cadastros usam a paginação da API. As consultas financeiras que já retornavam listas completas mantêm paginação na interface. O seletor de cores utiliza a paleta do Monetta e o controle nativo do navegador. A informação persiste no formato já aceito pela API. Os protocolos de sessão, endpoints, cálculos e a estrutura do banco continuam os da Fase 4.

## Motor compartilhado de receitas e despesas recorrentes

O serviço em `backend/recorrencias.js` compartilha calendário de competências, vigências, prévias, histórico e geração automática. Mantivemos as tabelas de despesas e adicionamos estruturas equivalentes para receitas. Isso preserva os vínculos de fatura e as integrações de despesas existentes. A natureza do benefício pertence ao tipo de conta. A divergência entre previsão e recebimento é registrada na baixa e o documento conserva a expectativa original. Consulte [Receitas Recorrentes](RECEITAS_RECORRENTES.md).
