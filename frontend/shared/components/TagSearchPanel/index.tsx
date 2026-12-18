import React from 'react'
import {
  Box,
  Chip,
  IconButton,
  InputBase,
  Paper,
  Stack,
} from '@mui/material'
import { Clear, HelpOutlined, Search } from '@mui/icons-material'
import { ConfirmUnfilteredLoadDialog } from './ConfirmUnfilteredLoadDialog'
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { ColumnPickList } from './ColumnPickList'
import { HelpModal } from './HelpModal'
import { SuggestionDropdown } from './SuggestionDropdown'
import { TagChip } from './TagChip'
import {
  type TagButtonStyle,
  type TagFilter,
  type TagItem,
  type TagSearchColumn,
  type TagSearchPanelHandle,
  type TagSearchPanelProps,
} from './types'
import {
  corPastelParaLabel,
  criarTagId,
  getListaTags,
  processarExpressaoParaTags,
  processarTextoParaTags,
  tagsFromInitialLabels,
  termoParaTagParts,
} from './utils/parser'

type Snapshot = TagItem[]

export const TagSearchPanel = forwardRef<TagSearchPanelHandle, TagSearchPanelProps>(
  function TagSearchPanel(
    {
      autoFocus = false,
      singleExpression = false,
      placeholder = 'Digite termos para pesquisar. Pressione Enter para adicionar filtros...',
      suggestions = [],
      limits,
      columns = [],
      defaultColumnId,
      buttonStyle = 'onOff',
      initialTags,
      onChange,
      onSubmitEmptyColumn,
      onSubmitEmptySearch,
      hasColumnFilters = false,
      disabled = false,
      'aria-label': ariaLabel = 'Pesquisa com tags',
    },
    ref,
  ) {
  const inputId = useId()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const autoFocused = useRef(false)
  useEffect(() => {
    if (autoFocus && !disabled && !autoFocused.current) {
      inputRef.current?.focus()
      autoFocused.current = true
    }
  }, [autoFocus, disabled])
  const textRef = useRef('')
  const [text, setText] = useState('')
  const [inputError, setInputError] = useState('')
  const [tags, setTags] = useState<TagItem[]>(() =>
    tagsFromInitialLabels(initialTags ?? []),
  )
  const [undoStack, setUndoStack] = useState<Snapshot[]>([])
  const [helpOpen, setHelpOpen] = useState(false)
  const [emptyConfirmation, setEmptyConfirmation] = useState<{ open: boolean; scope: 'column' | 'search' }>({
    open: false, scope: 'column',
  })
  const closeEmptyConfirmation = () => {
    setEmptyConfirmation((current) => current.open ? { ...current, open: false } : current)
  }
  const [suggestOpen, setSuggestOpen] = useState(false)
  const [columnPick, setColumnPick] = useState<TagSearchColumn | null>(null)
  const [defaultSuppressed, setDefaultSuppressed] = useState(false)
  const [previousDefault, setPreviousDefault] = useState(defaultColumnId)
  if (previousDefault !== defaultColumnId) {
    setPreviousDefault(defaultColumnId)
    setColumnPick(null)
    setDefaultSuppressed(false)
  }
  const defaultColumn = columns.find((column) => column.id === defaultColumnId)
  const effectiveColumn = columnPick ?? (defaultSuppressed ? undefined : defaultColumn)
  const hideDefaultColumnChip = columnPick === null && text === '' && defaultColumn !== undefined
    && tags.some((tag) => tag.ativo && tag.columnId === defaultColumn.id)
  const [activeColumn, setActiveColumn] = useState(0)
  const style: TagButtonStyle = buttonStyle
  const pickingColumn = columnPick === null && columns.length > 0 && text.startsWith('=')
  const columnQuery = pickingColumn ? text.slice(1).trim() : ''
  const columnMatches = useMemo(() => {
    if (!pickingColumn) return []
    const query = columnQuery
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
    if (query === '') return columns
    return columns.filter((column) =>
      column.label
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .includes(query),
    )
  }, [pickingColumn, columnQuery, columns])
  const highlighted = columnMatches.length === 0 ? 0 : Math.min(activeColumn, columnMatches.length - 1)

  useEffect(() => {
    textRef.current = text
  }, [text])

  const emitChange = useCallback(
    (next: TagItem[]) => {
      onChange?.(getListaTags(next))
    },
    [onChange],
  )

  const pushUndo = useCallback((current: TagItem[]) => {
    setUndoStack((s) => [...s.slice(-49), current.map((t) => ({ ...t }))])
  }, [])

  const applyTags = useCallback(
    (next: TagItem[], recordUndo = true) => {
      if (recordUndo) pushUndo(tags)
      setInputError('')
      setTags(next)
      emitChange(next)
    },
    [emitChange, pushUndo, tags],
  )

  function withinLimits(next: TagItem[]) {
    if (!limits) return true
    if (next.length > limits.count) {
      setInputError(`Use até ${limits.count} etiquetas nesta consulta.`)
      return false
    }
    if (next.some((tag) => tag.valor.length > limits.length)) {
      setInputError(`Use até ${limits.length} caracteres por termo.`)
      return false
    }
    return true
  }

  const filteredSuggestions = useMemo(() => {
    const q = text.trim().toLowerCase()
    if (q.length === 0) return []
    return suggestions
      .filter((s) => s.toLowerCase().startsWith(q))
      .slice(0, 20)
  }, [suggestions, text])

  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setSuggestOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocMouseDown)
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown)
    }
  }, [])

  const chooseColumn = (column: TagSearchColumn) => {
    setColumnPick(column)
    setDefaultSuppressed(false)
    textRef.current = ''
    setText('')
    setSuggestOpen(false)
    setActiveColumn(0)
    inputRef.current?.focus()
  }

  const commitColumnValue = (column: TagSearchColumn): TagFilter[] => {
    const trimmed = text.trim()
    if (trimmed === '') return getListaTags(tags)
    const parts = termoParaTagParts(trimmed)
    if (!parts.valor) return getListaTags(tags)
    const label = `${column.label}: ${parts.label}`
    const key = `${column.id}:${label}`.toUpperCase()
    if (tags.some((tag) => `${tag.columnId ?? ''}:${tag.label}`.toUpperCase() === key)) {
      setColumnPick(null)
      setDefaultSuppressed(false)
      textRef.current = ''
      setText('')
      return getListaTags(tags)
    }
    const next = [
      ...tags,
      {
        id: criarTagId(),
        label,
        valor: parts.valor,
        tipo: parts.tipo,
        operador: parts.operador,
        columnId: column.id,
        ativo: true,
        color: corPastelParaLabel(label),
      },
    ]
    if (!withinLimits(next)) return getListaTags(tags)
    applyTags(next)
    setColumnPick(null)
    setDefaultSuppressed(false)
    textRef.current = ''
    setText('')
    setSuggestOpen(false)
    return getListaTags(next)
  }

  const processEnter = (): TagFilter[] | null => {
    const trimmed = text.trim()
    if (trimmed === '/?') {
      setHelpOpen(true)
      setText('')
      textRef.current = ''
      setSuggestOpen(false)
      return null
    }
    if (trimmed === '*') {
      pushUndo(tags)
      setTags([])
      setText('')
      textRef.current = ''
      setSuggestOpen(false)
      const filters: TagFilter[] = [{ valor: '*', tipo: '*', operador: '=' }]
      onChange?.(filters)
      return filters
    }
    if (trimmed === '') return getListaTags(tags)
    const novas = (singleExpression ? processarExpressaoParaTags(text, tags) : processarTextoParaTags(text, tags))
      .filter((tag) => tag.valor)
    if (novas.length === 0) {
      setText('')
      textRef.current = ''
      setSuggestOpen(false)
      return getListaTags(tags)
    }
    const next = [...tags, ...novas]
    if (!withinLimits(next)) return getListaTags(tags)
    applyTags(next)
    setText('')
    textRef.current = ''
    setSuggestOpen(false)
    return getListaTags(next)
  }

  const commit = (): TagFilter[] | null => {
    if (disabled || pickingColumn) return null
    if (effectiveColumn && (columnPick !== null || !['*', '/?'].includes(text.trim()))) {
      return commitColumnValue(effectiveColumn)
    }
    const filters = processEnter()
    setDefaultSuppressed(false)
    return filters
  }

  // O comando externo precisa enxergar o rascunho/coluna do render atual,
  // usando exatamente o parser e as regras do Enter, sem ler o DOM na feature.
  useImperativeHandle(ref, () => ({
    commit,
    restore(filters) {
      closeEmptyConfirmation()
      setTags(filters.map((filter) => {
        const term = `${filter.operador === '=' ? '' : filter.operador}${filter.valor}`
        const column = columns.find((c) => c.id === filter.columnId)
        return { ...filter, id: criarTagId(), label: column ? `${column.label}: ${term}` : term, ativo: true }
      }))
      setUndoStack([])
      setText('')
      textRef.current = ''
      setColumnPick(null)
      setDefaultSuppressed(false)
    },
    focus(extra?: string, columnId?: string | null) {
      const column = columnId === undefined ? undefined : columns.find((c) => c.id === columnId)
      if (columnId === null) {
        setColumnPick(null)
        setDefaultSuppressed(true)
        setSuggestOpen(false)
        setActiveColumn(0)
      } else if (column) {
        setColumnPick(column)
        setDefaultSuppressed(false)
        setSuggestOpen(false)
        setActiveColumn(0)
      }
      if (extra) {
        const next = `${textRef.current}${extra}`
        textRef.current = next
        setText(next)
        setSuggestOpen(!column && !next.startsWith('=') && next.trim().length > 0 && suggestions.length > 0)
      }
      requestAnimationFrame(() => {
        const el = inputRef.current
        if (!el) return
        el.focus()
        const pos = el.value.length
        el.setSelectionRange(pos, pos)
      })
    },
  }))

  const submitEmptyColumn = () => {
    closeEmptyConfirmation()
    if (disabled || !onSubmitEmptyColumn) return
    setColumnPick(null)
    setDefaultSuppressed(false)
    setSuggestOpen(false)
    textRef.current = ''
    setText('')
    onSubmitEmptyColumn(getListaTags(tags))
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return

    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') {
      // O campo já está focado: não abra a busca do navegador nem deixe um
      // atalho da grid/host reposicionar o cursor ou selecionar o texto.
      e.preventDefault()
      e.stopPropagation()
      return
    }

    if (pickingColumn) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const last = columnMatches.length - 1
        if (last < 0) return
        setActiveColumn((current) => {
          const bounded = Math.min(current, last)
          if (e.key === 'ArrowDown') return bounded >= last ? 0 : bounded + 1
          return bounded <= 0 ? last : bounded - 1
        })
        return
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        if (columnMatches.length === 0) return
        chooseColumn(columnMatches[Math.min(highlighted, columnMatches.length - 1)])
        return
      }
    }

    if (e.key === 'z' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      if (undoStack.length === 0) return
      const prev = undoStack[undoStack.length - 1]
      setUndoStack((stack) => stack.slice(0, -1))
      setTags(prev)
      emitChange(prev)
      return
    }

    if (e.key === 'Backspace' && text === '' && columnPick) {
      e.preventDefault()
      setColumnPick(null)
      setDefaultSuppressed(defaultColumn !== undefined)
      return
    }

    if (e.key === 'Backspace' && text === '' && tags.length > 0) {
      e.preventDefault()
      applyTags(tags.slice(0, -1))
      return
    }

    if (e.key === 'Enter') {
      e.preventDefault()
      if (onSubmitEmptyColumn && columnPick !== null && text.trim() === '') {
        e.stopPropagation()
        if (e.repeat || e.nativeEvent.isComposing || emptyConfirmation.open) return
        if (hasColumnFilters || getListaTags(tags).some((tag) => tag.columnId !== undefined)) submitEmptyColumn()
        else setEmptyConfirmation({ open: true, scope: 'column' })
        return
      }
      if (onSubmitEmptySearch && columnPick === null && text.trim() === ''
        && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey
        && !hasColumnFilters && getListaTags(tags).length === 0) {
        e.stopPropagation()
        if (!e.repeat && !e.nativeEvent.isComposing && !emptyConfirmation.open) {
          setEmptyConfirmation({ open: true, scope: 'search' })
        }
        return
      }
      if (effectiveColumn && (columnPick !== null || !['*', '/?'].includes(text.trim()))) {
        commit()
        return
      }
      if (suggestOpen && filteredSuggestions.length === 1) {
        setText(filteredSuggestions[0])
        setSuggestOpen(false)
        return
      }
      commit()
    }
  }

  const handleEscape = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled || e.key !== 'Escape' || e.defaultPrevented || e.nativeEvent.isComposing || e.repeat) return
    if (!pickingColumn && !columnPick && !(suggestOpen && filteredSuggestions.length > 0)) return
    // A lista também pode receber foco por Tab. Consuma o Esc da barra antes
    // que uma pesquisa/diálogo pai interprete a tecla como cancelamento.
    e.preventDefault()
    e.stopPropagation()
    // O onFocus pode reabrir sugestões; feche-as depois de devolver o foco.
    inputRef.current?.focus()
    setSuggestOpen(false)
    if (pickingColumn || columnPick) {
      setColumnPick(null)
      setDefaultSuppressed(defaultColumn !== undefined)
      textRef.current = ''
      setText('')
    }
  }

  return (
    <Box
      ref={containerRef}
      onKeyDown={handleEscape}
      sx={{
        position: 'relative',
        width: '100%',
        maxWidth: '100%',
        minWidth: 0,
      }}
    >
      <Paper
        variant="outlined"
        sx={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 0.75,
          px: 1,
          py: 0.75,
          maxWidth: '100%',
          minWidth: 0,
          bgcolor: 'background.paper',
        }}
      >
        <Search
          aria-hidden="true"
          fontSize="small"
          sx={{ color: disabled ? 'action.disabled' : 'text.secondary', flexShrink: 0 }}
        />

        {tags.length > 1 && (
          <IconButton
            size="small"
            aria-label="Limpar todas as tags"
            disabled={disabled}
            onClick={() => {
              applyTags([])
            }}
          >
            <Clear fontSize="small" />
          </IconButton>
        )}

        <Stack
          direction="row"
          spacing={0.5}
          useFlexGap
          sx={{ flexWrap: 'wrap', maxWidth: '100%', minWidth: 0 }}
        >
          {tags.map((tag) => (
            <TagChip
              key={tag.id}
              tag={tag}
              buttonStyle={style}
              disabled={disabled}
              onRemove={(id) => {
                applyTags(tags.filter((t) => t.id !== id))
              }}
              onToggleAtivo={(id) => {
                applyTags(
                  tags.map((t) =>
                    t.id === id ? { ...t, ativo: !t.ativo } : t,
                  ),
                )
              }}
            />
          ))}
        </Stack>

        {effectiveColumn && !pickingColumn && !hideDefaultColumnChip && (
          <Chip
            size="small"
            color="primary"
            variant="outlined"
            label={columnPick ? effectiveColumn.label : `${effectiveColumn.label} · padrão`}
            disabled={disabled}
            onDelete={
              disabled
                ? undefined
                : () => {
                    setColumnPick(null)
                    setDefaultSuppressed(defaultColumn !== undefined)
                    inputRef.current?.focus()
                  }
            }
          />
        )}
        <InputBase
          id={inputId}
          autoFocus={autoFocus}
          inputRef={inputRef}
          value={text}
          disabled={disabled}
          placeholder={effectiveColumn ? `Valor para ${effectiveColumn.label}` : placeholder}
          inputProps={{
            role: 'combobox',
            'aria-label': ariaLabel,
            'aria-autocomplete': 'list',
            'aria-expanded': pickingColumn || (suggestOpen && filteredSuggestions.length > 0),
            'aria-controls': pickingColumn ? `${inputId}-columns` : suggestOpen && filteredSuggestions.length ? `${inputId}-suggestions` : undefined,
            'aria-activedescendant': pickingColumn && columnMatches[highlighted]
              ? `${inputId}-columns-${columnMatches[highlighted].id}` : undefined,
            'aria-invalid': Boolean(inputError),
            'aria-describedby': inputError ? `${inputId}-error` : undefined,
          }}
          onChange={(e) => {
            const v = e.target.value
            setInputError('')
            textRef.current = v
            setText(v)
            setActiveColumn(0)
            setSuggestOpen(!v.startsWith('=') && v.trim().length > 0 && suggestions.length > 0)
          }}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (!text.startsWith('=') && text.trim() && filteredSuggestions.length > 0) {
              setSuggestOpen(true)
            }
          }}
          sx={{
            flex: 1,
            minWidth: 120,
            fontSize: '0.875rem',
          }}
        />

        <IconButton
          size="small"
          aria-label="Ajuda da pesquisa com tags"
          disabled={disabled}
          onClick={() => {
            setHelpOpen(true)
          }}
        >
          <HelpOutlined fontSize="small" />
        </IconButton>
      </Paper>
      {inputError && <Box id={`${inputId}-error`} role="alert" sx={{ color: 'error.main', fontSize: '0.75rem', px: 1 }}>
        {inputError}
      </Box>}

      {pickingColumn && (
        <ColumnPickList
          columns={columnMatches}
          activeIndex={highlighted}
          listId={`${inputId}-columns`}
          onSelect={chooseColumn}
        />
      )}

      <SuggestionDropdown
        listId={`${inputId}-suggestions`}
        open={suggestOpen && !disabled && !pickingColumn}
        suggestions={filteredSuggestions}
        onSelect={(value) => {
          setText(value)
          setSuggestOpen(false)
          inputRef.current?.focus()
        }}
      />

      <HelpModal
        singleExpression={singleExpression}
        open={helpOpen}
        columnFilter={columns.length > 0}
        onClose={() => {
          setHelpOpen(false)
        }}
      />
      {(onSubmitEmptyColumn || onSubmitEmptySearch) && (
        <ConfirmUnfilteredLoadDialog
          open={emptyConfirmation.open && !disabled}
          scope={emptyConfirmation.scope}
          onConfirm={() => {
            if (emptyConfirmation.scope === 'column') submitEmptyColumn()
            else {
              closeEmptyConfirmation()
              if (!onSubmitEmptySearch || hasColumnFilters || getListaTags(tags).length > 0) return
              textRef.current = ''
              setText('')
              onSubmitEmptySearch()
            }
          }}
          onCancel={closeEmptyConfirmation}
        />
      )}
    </Box>
  )
},
)

export type { TagFilter, TagSearchPanelHandle, TagSearchPanelProps } from './types'
export {
  tagsToQueryParam,
  parseTagsQueryParam,
  isTagFilterClear,
} from './utils/serializeTags'
export {
  detectarOperador,
  detectarTipoValor,
  processarTextoParaTags,
  getListaTags,
} from './utils/parser'
