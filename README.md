# Monetta · Gestão financeira familiar

## Execução local da Fase 1

Requer Node.js 24, npm e PostgreSQL. Na raiz do projeto, use `npm ci`. Para uma instalação nova, copie .env.example para .env, preencha os parâmetros de conexão e escolha ADMIN_PASSWORD com ao menos 12 caracteres. O usuário do PostgreSQL precisa poder criar o banco durante o provisionamento. No ambiente atual, a configuração já está preenchida.

Execute `npm run setup` para criar a base Monetta, aplicar migrations e inicializar a família e seu administrador. Reexecutar o comando preserva os dados e a senha existente. Inicie a API com `npm run api` e, em outro terminal, execute `npm run dev`. Abra http://localhost:5174 e entre como ADMIN com a senha inicial do .env. Após a troca obrigatória, utilize sua nova senha. Para compilar a interface, execute `npm run build`.

A área Membros permite criar usuários e modificar o perfil ou a situação de acesso dentro da família. Em Preferências é possível alterar senha, persistir o tema e selecionar outra família quando houver vínculo ativo. O seed provisiona a primeira família. A criação autônoma de famílias adicionais depende da política de administração futura.

## Validação

Execute `npm test` na raiz para testar a API sobre Monetta_test. Para incluir o teste de interface, configure CHROME_PATH com o caminho completo do executável do Chrome ou Edge antes do comando. Os testes criam famílias próprias na base de testes. O teste de navegador verifica login, troca inicial de senha, cores dos dois temas, persistência após recarga, menu móvel e logout.

## Relatório histórico da Fase 0

**01/12/2026 · Proposta para aprovação.** O Monetta acompanhará três fatos com datas e efeitos próprios: consumo, obrigação e caixa. A compra no cartão é o caso que orienta o desenho. Uma compra de R$ 300,00 gera consumo e dívida na compra. O pagamento reduz banco e dívida uma única vez. O extrato responde quanto saiu da conta. O relatório por categoria responde quanto foi consumido.

## Ambiente verificado

No diretório C:\JFF\MONETTA havia um documento de análise local. A referência funcional e visual foi inspecionada em C:\JFF\Despesas por leitura dos fontes e manifestos. Node v24.12.0, npm 11.6.2 e serviço postgresql-x64-18 em execução. O teste de prontidão em localhost:5432 aceitou conexões. Uma consulta autenticada à base de manutenção postgres confirmou o usuário postgres, servidor 18.7 e ausência do nome exato Monetta em pg_database. A verificação foi somente de leitura. A criação de "Monetta", migrations, seed ADMIN e execução da aplicação pertencem à Fase 1.

O documento de análise local contém credencial em texto claro. Antes do primeiro commit, excluir esse arquivo do conjunto versionável, manter a credencial operacional em .env ignorado e substituir a senha se o arquivo já tiver sido compartilhado. Nenhum valor de credencial consta deste relatório.

## Documentos de aprovação

1. [Arquitetura e análise do DESPESAS](ARQUITETURA.md) identifica o que reaproveitar e onde mudar a implementação.
2. [Modelo relacional e diagrama](MODELO_DADOS.md) identifica fontes de verdade, vínculos familiares e constraints.
3. [Regras financeiras](REGRAS_NEGOCIO.md) descreve o caminho da compra à liquidação, as projeções e o Monetta Decision.
4. [Decisões, riscos e questões abertas](DECISOES_TECNICAS.md) distingue propostas técnicas de políticas que dependem do proprietário.
5. [Plano por fases](PLANO_IMPLEMENTACAO.md) define dependências e critérios de saída.
6. [Testes financeiros](TESTES_FINANCEIROS.md) especifica exemplos verificáveis para as próximas fases.

A aprovação solicitada agora abrange a arquitetura, a modelagem inicial e o início da fundação. As políticas de orçamento, crédito e projeção podem ser decididas antes das respectivas fases.

## Fase 2 · Cadastros
Use o submenu Cadastros para abrir uma das nove páginas. Administradores e usuários financeiros incluem, editam e inativam registros. O perfil Consulta acessa os detalhes. Para abrir uma conta, escolha o tipo e titular, confirme a disponibilidade e informe o saldo e a data de abertura. Nova contraparte abre o formulário rápido. A lista combina pesquisa por tags, filtro de situação e ordenação. A paginação começa com 20 itens e oferece 50 ou 100. O navegador guarda a preferência por usuário e por grid.

## Fase 3 · Movimentações

Em Movimentações, abra Receitas ou Despesas e use o botão de inclusão correspondente. Use Adicionar rateio para dividir o valor e Cadastrar contraparte para incluir o credor ou pagador no mesmo formulário. Selecione Pagar agora ou Receber agora e informe conta, meio e data para liquidar imediatamente. Para lançamentos pendentes, conta e meio são previsões opcionais. Informe vencimento e quantidade de parcelas.

Ver documento mostra a origem, os rateios e o cronograma. Histórico de baixas permite consultar e estornar um pagamento ou recebimento. O cancelamento de um título exige ausência de liquidações vigentes. Transferências podem ser agendadas e efetivadas manualmente. Em Conciliação bancária, escolha a conta e a data de corte, marque os movimentos conferidos e informe o saldo do banco. A diferença fica registrada. Um ajuste exige valor com sinal e justificativa.

## Contas a pagar e a receber

Abra as páginas em **Movimentações** para consultar títulos, registrar baixas integrais, parciais e em lote, estornar e acessar o documento de origem. O Dashboard consolida os saldos realizados e projetados e oferece alertas com acesso ao título. Consulte [Contas a pagar e a receber](CONTAS_A_PAGAR_E_RECEBER.md) para regras, rotas e migrations.

## Fase 4 · Cartões e faturas

Em **Movimentações → Faturas de Cartões**, registre o valor total da fatura, acompanhe a composição, faça previsões futuras e liquide a obrigação. Consulte [Faturas de Cartões](FATURAS_CARTOES.md) para o lançamento consolidado e híbrido, as conciliações e a integração com o fluxo de caixa.

Em Cartões de crédito → Meus cartões, selecione um cartão cadastrado, abra Nova compra e confira o valor e o vencimento de cada parcela na prévia antes de confirmar. A mesma opção de crédito está disponível em Nova despesa. Para atribuir outro primeiro ciclo, informe o mês de fechamento e o motivo. A tela inicial também oferece Consultar fatura.

Em Faturas, use o menu de ações da linha para abrir Conferir itens e compare compras, estornos, créditos e encargos com o extrato do emissor. Ao fechar, informe o total conferido. Pagar fatura aceita baixa parcial, total ou antecipada na conta selecionada. O lançamento da compra consome limite e a baixa movimenta o banco. Para corrigir um pagamento, use Estornar pagamento no histórico do ciclo. A reabertura exige perfil Administrador e justificativa.

Configurar ciclo registra fechamento e vencimento excepcionais. Adicionar item permite cadastrar encargos, créditos e estornos vinculados à parcela original. Para migrar obrigações anteriores ao Monetta, escolha Abertura, informe o saldo total e a quantidade de parcelas restantes. Transferir crédito transporta saldo credor a um ciclo posterior. Refinanciar saldo distribui o principal residual e os encargos contratuais pelos ciclos escolhidos. Ajustar limite utilizado registra diferenças informadas pelo emissor.

## Manutenção de registros

Em Despesas e Receitas, abra o menu da linha e escolha **Alterar** quando o documento estiver elegível. Compras no cartão aparecem uma vez na lista de Despesas. **Visualizar parcelas** mostra vencimentos, valores, situação e faturas. A edição de condições financeiras apresenta a prévia atualizada para conferência.

Administradores podem usar **Excluir definitivamente** em cadastros, documentos pendentes e transferências agendadas, conforme as dependências e regras financeiras. O diálogo identifica o registro e os efeitos da remoção. Consulte [Regras financeiras](REGRAS_NEGOCIO.md#manutenção-de-documentos-financeiros).

Antes de iniciar uma API atualizada, execute `npm run setup` na base de destino para aplicar as migrations pendentes e reinicie a API.

## Despesas Recorrentes

Em **Movimentações → Despesas Recorrentes**, use **Nova despesa recorrente**, preencha o período e confira a prévia. Os lançamentos ficam disponíveis em Despesas e, quando pagos por cartão, nas respectivas faturas. Use as ações do cadastro para consultar o histórico, suspender, retomar, encerrar, cancelar ou prorrogar a série. A janela de geração de séries sem término é configurável com `RECORRENCIAS_JANELA_MESES`.

A estrutura de dados, as regras de vigência e a operação da rotina estão em [Despesas Recorrentes](DESPESAS_RECORRENTES.md).

## Padrões de interface

O SCOUNTAS é a referência oficial de UI/UX. O mapa de rotas, os componentes compartilhados e os critérios para novas telas estão em [PADROES_UI_UX.md](PADROES_UI_UX.md). Após instalar as dependências com npm ci, o frontend pode ser validado com npm run lint, npm run build e npm test. Para o teste da interface, configure CHROME_PATH conforme a seção Validação. Ao servir a compilação, direcione rotas do frontend para index.html e preserve o encaminhamento de /api.

## Receitas Recorrentes

Em **Movimentações → Receitas Recorrentes**, crie e revise previsões financeiras ou de benefícios. Use **Calendário de dias úteis** para cadastrar feriados e folgas. Confirme os recebimentos em **Receitas** e consulte a projeção por conta no dashboard. Os detalhes de configuração e regras estão em [Receitas Recorrentes](RECEITAS_RECORRENTES.md).

## Fase 5 · Planejamento

O [guia de planejamento](PLANEJAMENTO.md) descreve o fluxo diário, a agenda financeira, os cenários, as reservas virtuais, o orçamento mensal e as notificações internas. Abra o Assistente de planejamento na visão geral para iniciar a configuração. A migration 014 é aplicada por `npm run setup`.

As previsões recorrentes, o consumo por competência, a classificação gerencial de faturas e o uso nos cenários do Decision estão no guia de [Previsões financeiras](PREVISOES_FINANCEIRAS.md).

## Fase 6 · Inteligência financeira

Consulte [Inteligência financeira](INTELIGENCIA.md) para configurar metas, registrar dívidas, manter desejos e comparar compras com o Monetta Decision.
