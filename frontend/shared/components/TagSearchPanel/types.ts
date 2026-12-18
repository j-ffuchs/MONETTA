/** Operadores de comparação suportados pelo TagSearchPanel. */
export type TagOperador = '=' | '>' | '<' | '>=' | '<=' | '<>'

/** Tipos de valor detectados pelo parser (Delphi c3TagSearchPanel). */
export type TagTipoValor = 'M' | 'A' | 'D' | 'I' | 'F' | 'S' | '*'

/** Filtro estruturado emitido pelo painel (apenas tags ativas). */
export interface TagFilter {
  valor: string
  tipo: TagTipoValor
  operador: TagOperador
  /** Quando informado, o filtro vale só para esta coluna. */
  columnId?: string
}

/** Tag interna do painel (inclui estado ativo e rótulo exibido). */
export interface TagItem {
  id: string
  /** Texto original do termo (ex.: ">1500.00" ou "FULANO"). */
  label: string
  valor: string
  tipo: TagTipoValor
  operador: TagOperador
  /** Coluna escolhida com `=` na pesquisa. */
  columnId?: string
  ativo: boolean
  /** Cor pastel opcional (modo randomColor). */
  color?: string
}

export type TagButtonStyle = 'onOff' | 'randomColor'

/** Controle imperativo do campo de pesquisa. */
export interface TagSearchPanelHandle {
  /** Foca e acrescenta `text`. Coluna string dirige o termo; null força geral só nesta entrada;
   * undefined preserva o alvo. Não altera tags confirmadas nem a preferência permanente. */
  focus: (text?: string, columnId?: string | null) => void
  /** Restaura os critérios confirmados sem emitir uma edição do usuário. */
  restore: (filters: readonly TagFilter[]) => void
  /** Confirma o rascunho e retorna os filtros ativos. null bloqueia a busca (desabilitado, ajuda ou escolha de coluna pendente). */
  commit: () => TagFilter[] | null
}

/** Coluna oferecida ao digitar `=` na pesquisa. */
export interface TagSearchColumn {
  id: string
  label: string
}

export interface TagSearchPanelProps {
  /** Confirma a expressão inteira como uma etiqueta na busca geral. */
  singleExpression?: boolean
  /** Alvo dos próximos termos. Não modifica tags confirmadas nem o alvo temporário da entrada. */
  defaultColumnId?: string
  /** Foca o campo ao montar o painel, sem executar a pesquisa. */
  autoFocus?: boolean
  placeholder?: string
  suggestions?: string[]
  limits?: { count: number; length: number }
  /** Se informado, `=` abre a lista destas colunas para filtrar só uma delas. */
  columns?: readonly TagSearchColumn[]
  buttonStyle?: TagButtonStyle
  initialTags?: string[]
  onChange?: (filters: TagFilter[]) => void
  /** Reconsulta ao pressionar Enter com uma coluna escolhida e texto vazio. */
  onSubmitEmptyColumn?: (filters: TagFilter[]) => void
  /** Confirma e executa o Enter vazio na busca geral quando não há critérios ativos. */
  onSubmitEmptySearch?: () => void
  /** Há critérios de coluna mantidos pela tela fora deste painel. */
  hasColumnFilters?: boolean
  /** Reservado para contagem por tag (não implementado na v1). */
  onTagCountUpdate?: (counts: Record<string, number>) => void
  disabled?: boolean
  'aria-label'?: string
}
