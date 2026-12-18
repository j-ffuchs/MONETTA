# Homologação da referência mensal de faturas

## Diagnóstico e arquitetura

O filtro anterior consultava `faturas_cartao.competencia`, o primeiro dia do mês de fechamento. Essa coluna também participa da chave única `(cartao_id, competencia)` e identifica o ciclo que o calendário seleciona pelo processamento da compra e pela regra do dia do corte. As parcelas futuras avançam em ciclos mensais e usam a chave estrangeira `(grupo_id, fatura_id)`, apoiada pelo índice parcial `parcelas_fatura`. Os eventos usam a mesma referência à fatura e o índice `eventos_por_fatura`. O serviço de compras e recorrências consulta o calendário, que prefere as datas armazenadas e só calcula datas para ciclos ausentes. O controle de limite e as operações de composição continuam identificando ciclos por essa chave.

A posição da fatura já guarda o vencimento como `date` obrigatório e posterior ou igual ao fechamento. A solução projeta `mes_referencia` a partir desse vencimento, sem migration ou atualização de dados. A API recebe limites de datas civis parametrizados. A consulta por ID preserva o escopo da família. Em lançamento ou previsão, o serviço resolve o mês de vencimento para o ciclo e revalida a operação sob o bloqueio transacional existente. A confirmação mantém o cálculo do complemento sobre a composição e o ID do ciclo. A compra entra no consumo econômico, o complemento cobre a parte ainda ausente e a baixa da fatura movimenta o caixa.

A Central usa a posição de títulos e consolida um registro por ciclo. Na agenda padrão, seleciona as obrigações pelo vencimento e oferece consulta separada dos atrasos anteriores. `projecoes.js`, `planejamento.js` e a projeção da Central já usam vencimento para o saldo projetado e o incremento de previsões. O histórico realizado usa as datas efetivas dos movimentos. Os relatórios de consumo seguem a competência dos documentos e as visões econômicas do complemento e dos ajustes.

| Área | Arquivos |
| --- | --- |
| Calendário, consultas, lançamento e baixas | `backend/ciclos.js`, `backend/competencia.js`, `backend/faturas.js`, `backend/faturas-consolidadas.js` |
| Central, títulos e parcelas de compras | `backend/central-financeira.js`, `backend/titulos.js`, `backend/documentos.js` |
| Gestão, consulta e formulário | `frontend/FaturasCartoes.jsx`, `frontend/Cartoes.jsx`, `frontend/Financeiro.jsx`, `frontend/ResumoFaturas.jsx`, `frontend/ui/MonettaCompetenciaFilter.jsx` |
| Agenda da Central | `frontend/CentralFinanceira.jsx` |
| Regressão e auditoria | `backend/test/faturas-consolidadas.test.js`, `backend/test/titulos-interface.test.js`, `backend/test/interface.test.js`, `backend/auditoria-referencia-faturas.sql` |
| Regras e operação | `AGENTS.md`, `REGRAS_NEGOCIO.md`, `FATURAS_CARTOES.md`, `COMPETENCIA.md`, `CENTRAL_FINANCEIRA.md` |

## Fechamento do Banco do Brasil em 27/02/2027

Com dia 25, o calendário calcula 25/02/2027. O ajuste de fim de mês só reduz dias acima da duração do mês. A geração usa aritmética UTC sobre datas civis e grava datas PostgreSQL, sem deslocamento por fuso ou regra de fim de semana. Um ciclo materializado conserva suas datas se o cadastro do cartão mudar. Há caminhos de ajuste explícito em `ciclo_cartao` e `salvar_fatura`, sujeitos às validações do ciclo. Esses caminhos explicam como 27/02 pode ter sido gravado, mas o código-fonte por si só não identifica o evento que originou o dado real.

Na cópia isolada, localize a fatura pela família, cartão e vencimento. Use **Histórico** da fatura ou consulte a auditoria pelos eventos `ciclo_cartao` e `salvar_fatura`, com o ID do ciclo. Cruze o instante de materialização e a auditoria do cadastro de cartões pelo ID do cartão para verificar o valor de fechamento vigente. Se a evidência histórica não estiver disponível, registre a origem como indeterminada. A homologação preserva 27/02/2027 e 08/03/2027.

## Proteção, implantação e retorno

1. Após autorização, confirme o ambiente pelo inventário do PostgreSQL e por `SELECT current_database(), current_user, inet_server_addr(), inet_server_port();`. Identifique a versão da aplicação atualmente em produção e preserve o pacote para retorno. Coordene uma janela sem movimentações concorrentes para comparar os registros com precisão.
2. Use serviços de conexão ou variáveis de ambiente e um arquivo de senhas protegido. Grave o backup e os relatórios em armazenamento restrito, fora do repositório. Use `pg_dump` em formato custom, cobrindo estrutura e dados. Valide a leitura do catálogo com `pg_restore --list` e restaure em um PostgreSQL isolado, de versão compatível, em base vazia verificada. Compare a auditoria do original com a cópia restaurada. Aplique o mesmo fuso e, para a comparação de saldo diário, execute no mesmo dia civil.

   ```text
   pg_dump --dbname=service=monetta_origem --format=custom --file=monetta.backup
   pg_restore --list monetta.backup
   pg_restore --exit-on-error --single-transaction --dbname=service=monetta_restauracao_isolada monetta.backup
   psql -X --dbname=service=monetta_restauracao_isolada -v ON_ERROR_STOP=1 -f backend/auditoria-referencia-faturas.sql -o auditoria-antes.txt
   ```

3. Na cópia isolada, publique juntos backend e frontend e confirme a fatura de março, os filtros, permissões, links diretos, o lançamento e o recorte do fluxo de caixa. Para testar comandos de escrita, use uma família de homologação separada e estabeleça outra linha de base antes da comparação final. Capture novamente as consultas de auditoria após as verificações de leitura. Compare as assinaturas por tipo, família e ID, os totais, as restrições e as listas de exceções. Redistribuição entre visões mensais é esperada. Alteração de assinatura ou novo caso de integridade exige investigação antes da implantação.
4. Aguarde autorização expressa para publicar em produção. Durante a janela acordada, capture a referência somente leitura, publique os dois pacotes, valide a fatura por ID, confira os filtros de fevereiro e março e compare o relatório posterior. Use a data registrada como referência e reporte exceções de vencimento para análise individual.
5. Se houver divergência, suspenda a publicação e retorne ao pacote anterior de backend e frontend em conjunto. O retorno da versão dispensa script de banco. Preserve movimentações que tenham ocorrido durante a janela. A restauração do backup é um procedimento de recuperação de incidente, condicionado à autorização e à análise de lançamentos posteriores.

## Pontos de acompanhamento

- Configurações e ajustes diferentes podem fazer dois ciclos do mesmo cartão vencerem no mesmo mês. A consulta exibe ambas as faturas e a edição por linha identifica o ciclo. A seleção manual apenas pelo mês retorna conflito nesses casos.
- O relatório SQL lista datas fora da faixa civil, divergências de ciclo, ciclos com a mesma referência, vínculos órfãos e chaves duplicadas. A prova da causa histórica e a comparação dos dados reais dependem da restauração isolada de uma cópia autorizada.
- A projeção financeira pode acumular atrasos anteriores porque eles continuam sendo obrigações reais. Os totalizadores mensais da agenda exibem esses atrasos fora do total do intervalo.

Uma melhoria futura é registrar na auditoria da primeira materialização a regra e a versão do cartão que produziram o calendário. Isso facilitaria investigar diferenças entre a configuração atual do cartão e as datas de um ciclo histórico.

## Evidências locais

No PostgreSQL local, a consulta de auditoria executou em `Monetta_test`. O ensaio usou o mesmo snapshot PostgreSQL para o relatório inicial e o `pg_dump`, validou o catálogo do arquivo e restaurou em outra base vazia. O relatório da restauração coincide integralmente com o inicial, incluindo assinaturas por registro, totais, saldos, constraints e exceções.

O teste de API reproduz a fatura do Banco do Brasil com fechamento em 27/02/2027 e vencimento em 08/03/2027, com três parcelas ligadas aos ciclos originais. A consulta confirmou o mês de março na gestão e na Central, preservou o conteúdo da fatura, da compra, das parcelas, dos eventos e dos movimentos e verificou o filtro de pagamentos antes e depois de estornar uma baixa parcial. O teste no Edge cobre os filtros de fevereiro e março, o lançamento manual, ligações diretas, consulta sem permissão de gravação, erro de listagem, largura móvel e temas claro e escuro.

As suítes direcionadas de faturas, títulos e Central Financeira passaram com 11 testes no Edge e no PostgreSQL local. ESLint, TypeScript e Vite passaram pela execução direta dos binários dos scripts do projeto, pois o ambiente não disponibiliza o comando `npm`.
Uma rodada adicional de API, competência e compatibilidade com o esquema legado registrou 21 testes aprovados e pulou o cenário de Edge, já executado na rodada de navegador.

A suíte ampla, iniciada antes do ajuste do seletor do teste geral de interface, foi encerrada enquanto processava recorrências globais da base de testes. O teste geral de interface foi repetido com o seletor atualizado e passou.
