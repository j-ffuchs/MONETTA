# Arquitetura proposta

As telas de contas a pagar e a receber e a projeção consolidada consultam as parcelas diretas e as faturas pela mesma posição financeira. O documento, a baixa e o movimento no razão representam fatos com datas e efeitos próprios. A implementação, o histórico legado e a autorização estão descritos em [Contas a pagar e a receber](CONTAS_A_PAGAR_E_RECEBER.md).

A [Central Financeira](CENTRAL_FINANCEIRA.md) consolida as obrigações dessa posição, calcula previsões e executa comandos sobre os registros originais. Novos módulos geradores de obrigações devem avaliar a integração com a Central e indicar como um compromisso existente será reconhecido para evitar duplicidade.

O SCOUNTAS é a referência oficial de interface e navegação. Consulte [PADROES_UI_UX.md](PADROES_UI_UX.md) para os padrões vigentes. O diagnóstico a seguir registra a referência técnica inicial do DESPESAS.

## Diagnóstico inicial do DESPESAS

- **Interface.** frontend/src/index.js monta React 19 com Manrope, AppThemeProvider, ConfirmProvider e cliente HTTP. App.js organiza React Router, AppBar, Drawer permanente no desktop e temporário no celular. O sistema visual em uso é Material UI com Emotion, tema e overrides em theme/theme.js. Bootstrap, Normalize e Milligram aparecem no manifesto. Adotar os componentes MUI e a tipografia do layout.
- **Listas e entrada.** Os pares ExpenseList/ExpenseForm, PaymentList/PaymentForm e equivalentes organizam telas por recurso. PageShell estrutura a página, ResponsiveDataView alterna a apresentação, useTableSort guarda a ordenação e Pagination controla páginas. DateField, format, ConfirmDialog e ConfirmProvider oferecem padrões para datas, valores e confirmação. Reproduzir esses contratos em componentes locais. Usar paginação e ordenação do servidor para extratos extensos, com desempate por ID e total filtrado.
- **Experiência.** AppThemeProvider persiste despesas-color-mode no navegador. Monetta guardará a preferência por usuário no servidor, usando cache local durante o carregamento. Container flex com min-height: 0 e rolagem no corpo da grade mantém cabeçalho e filtros acessíveis. Manter rótulos textuais nos chips, foco ao abrir/fechar diálogo e estados de busca vazia, erro, sucesso e carregamento.
- **Comunicação.** api/http.js configura Axios com cookies e endereço localhost:5000 fixo. Propor cliente próprio com prefixo relativo /api/v1, proxy local e mesma origem em produção. AuthContext e RequireAuth protegem a navegação. A API decide a autorização em toda leitura, exportação e escrita.
- **Servidor.** backend/index.js monta Express 5, CORS com credenciais, parser de cookies e verificação de origem. CommonJS, rotas por recurso, models Sequelize 6 e serviços de sessão, senha, auditoria e acerto entre participantes. Nomes de componentes e models em PascalCase, serviços em camelCase, URLs por recurso. O backend usa SQLite e altera estrutura durante o startup, inclusive via PRAGMA. O acerto entre participantes resolve divisão de despesas de eventos, distinta da liquidação familiar.
- **Identidade.** authRoutes oferece cadastro, login, recuperação, troca de senha, consulta e revogação de sessões. User tem email único, hash e indicador de atividade. passwordService usa Argon2id. tokenService gera 32 bytes aleatórios e hash SHA-256. requireAuth consulta sessão e usuário ativo e estende a validade por atividade. Cookie HttpOnly/SameSite=Lax, limitação de tentativas e verificação de origem são referências. eventRoutes restringe por userId. O modelo User observado não contém perfil familiar.
- **Erros e testes.** Várias rotas devolvem mensagem genérica, mas paymentTypeRoutes expõe err.message e requireAuth converte falha interna em 401. Centralizar tradução de exceções, registrar código de correlação e devolver 503 para indisponibilidade. O backend possui testes Node de autenticação e situação de contribuição. O frontend usa Testing Library para formulários, ordenação e confirmações. Há dependências de cliente no manifesto backend. Instalar só as dependências usadas em cada pacote.

## Fluxo proposto

Monólito modular com frontend React e API Node/Express em processos próprios, banco e lockfiles exclusivos. Módulos de identidade, cadastros, documentos, tesouraria, cartões, planejamento e consultas. Cada rota valida formato, o middleware resolve sessão, associação ativa ao grupo e permissão, o controller traduz HTTP, o serviço valida regras e abre transação, o repository executa consultas parametrizadas no PostgreSQL. Os serviços recebem explicitamente grupo, ator e transação. Frontend envia valores decimais como strings e recebe totais calculados. Datas civis ISO na API, DD/MM/AAAA e BRL na interface, America/Sao_Paulo para delimitar o dia.

As grids usam a composição `MonettaGrid`, com `3TonDataGrid` e `TagSearchPanel` versionados no frontend do Monetta. As listas que recebem o conjunto completo filtram antes da paginação local. Nos cadastros, o mesmo contrato de etiquetas é traduzido em condições parametrizadas no PostgreSQL antes da paginação. O catálogo compartilhado define os campos elegíveis e o servidor aplica o escopo do grupo autenticado. Os modelos de consulta de documentos e recorrências incluem os campos pesquisáveis usados pela interface. Veja [Grids e pesquisa](PADROES_UI_UX.md#grids-e-pesquisa).

Administrador gerencia membros e parâmetros do próprio grupo. Financeiro lança e liquida. Consulta lê e exporta conforme permissão. Revogar associação produz efeito na requisição seguinte. Cadastro de novos membros pelo administrador. ADMIN inicial via seed com senha de ambiente e troca obrigatória antes das demais rotas. Separar usuário de aplicação do papel PostgreSQL usado pelo migrador.

O dashboard dá acesso direto a receita, despesa, transferência, fatura e simulação. Cada indicador transmite seus filtros e perspectiva à consulta de origem. Menu agrupa cadastros, movimentações, cartões, planejamento, gerencial e configurações. Entregar cada entrada com seu fluxo funcional na fase correspondente.

## Despesas recorrentes

O serviço de recorrências usa os comandos financeiros, a autorização por família e o calendário de faturas do monólito. Cadastro, versões e suspensões determinam quais documentos o serviço gera. Projeções consultam os documentos e as faturas já materializados. A rotina periódica usa o mesmo bloqueio das operações financeiras e processa cada série em uma transação. Consulte [Despesas Recorrentes](DESPESAS_RECORRENTES.md) para o modelo e as regras.

O motor de recorrências atende receitas e despesas com modelos de vigência paralelos e persistência de documentos específica para cada natureza. Liquidação, extrato e o residual usado na projeção permanecem no núcleo financeiro. O dashboard usa as parcelas materializadas e separa contas de uso livre e de benefícios. Consulte [Receitas Recorrentes](RECEITAS_RECORRENTES.md).

## Projeções financeiras compartilhadas

Novos cenários devem reutilizar a agenda de obrigações da Central Financeira para títulos, faturas e recorrências e a série diária do Planejamento para saldo, reservas e eventos hipotéticos. Preserve os filtros e os contratos dos módulos atuais. As premissas, versões de avaliação e regras de integridade estão em [Monetta Decision](MONETTA_DECISION.md).
