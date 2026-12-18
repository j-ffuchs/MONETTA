# Instruções de desenvolvimento do Monetta

## Regras financeiras

- Aplique [REGRAS_NEGOCIO.md](REGRAS_NEGOCIO.md) e [FATURAS_CARTOES.md](FATURAS_CARTOES.md). O mês de referência da fatura deriva do vencimento registrado. O fechamento determina o ciclo e o vínculo de compras e parcelas. Use competência para consumo econômico, vencimento para obrigações e data efetiva para caixa realizado.
- Use o vencimento como recorte mensal padrão em [Contas a pagar e Contas a receber](CONTAS_A_PAGAR_E_RECEBER.md), para todas as origens. Combine o filtro de competência quando informado e calcule os indicadores de caixa pela data efetiva.
- Preserve registros e vínculos durante mudanças de regra ou apresentação. Alterações de produção exigem autorização expressa e [validação de integridade](HOMOLOGACAO_REFERENCIA_FATURAS.md).

## Interface e navegação

- Consulte [PADROES_UI_UX.md](PADROES_UI_UX.md) antes de criar ou alterar qualquer interface.
- Use o SCOUNTAS em `C:\JFF\SCOUNTAS` como referência oficial de UI/UX e navegabilidade. Acesse seus arquivos apenas para leitura e mantenha os dois projetos independentes.
- Respeite a hierarquia de grupos e submenus. Dê a cada funcionalidade principal página, rota e submenu próprios. Registre o destino futuro de módulos ainda indisponíveis na documentação.
- Use [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) para implementar botões, rodapés, descarte e processamento com os componentes compartilhados. Posicione a saída por último no DOM e à direita. Documente exceções justificadas.
- Reutilize o layout, o grid, os filtros, os indicadores e os diálogos compartilhados. Use `ColorPicker` em todo campo de cor e `ColorSwatch` nas listas.
- Use `MonettaLookup` em todo campo novo de seleção de chave estrangeira, em formulários e filtros. Documente exceções justificadas. Disponibilize a inclusão rápida quando a entidade e as permissões permitirem e siga o [padrão de lookup](LOOKUP.md) para declarar a elegibilidade e integrar o cadastro.
- Em novas telas e manutenções, concentre os filtros de negócio no diálogo compartilhado `FilterDialog`, conforme Contas a Pagar e Contas a Receber. Use o botão **Filtros** na barra da grid sempre que possível e dispense linhas permanentes de filtros específicos. Mantenha o `TagSearchPanel` e os controles nativos do `3TonDataGrid` acessíveis na interface.
- Use `3TonDataGrid` com `TagSearchPanel` em toda nova grid de registros, inclusive em relatórios e modais. Integre os dois por `MonettaGrid`, dê à grid um identificador estável e declare os campos pesquisáveis. Documente exceções e centralize melhorias nos componentes compartilhados.
- Use filtros de negócio em conjunto com o painel de tags. Se houver paginação no servidor, aplique as tags ao conjunto autorizado no backend antes da paginação.
- Valide os temas claro e escuro, a largura móvel, a navegação direta, as permissões e os estados de carregamento e erro.
- Preserve os contratos da API, as regras financeiras e as validações quando a mudança for visual.
- Atualize a documentação quando introduzir ou alterar um padrão. Execute `npm run lint`, `npm run build` e os testes aplicáveis.


- Use [MonettaCompetenciaFilter](COMPETENCIA.md) em telas com recorte por competência. Integre o período aos filtros avançados e aplique-o no backend quando possível.
