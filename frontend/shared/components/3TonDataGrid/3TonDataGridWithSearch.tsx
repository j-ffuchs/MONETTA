import React from 'react'
import { Box, Stack } from '@mui/material'
import { useLayoutEffect, useRef, useState } from 'react'
import {
  TagSearchPanel,
  type TagFilter,
  type TagSearchPanelHandle,
  type TagSearchPanelProps,
} from '../TagSearchPanel'
import { ThreeTonDataGrid } from './3TonDataGrid'
import { type ThreeTonDataGridProps } from './types'

export interface ThreeTonDataGridWithSearchProps<TRow extends object>
  extends ThreeTonDataGridProps<TRow> {
  search: TagSearchPanelProps
  /** Oculta somente o painel, preservando seus critérios e preferências. */
  searchVisible?: boolean
  /** Solicita abrir o painel ao pesquisar pela grid. A tela controla searchVisible. */
  onSearchVisibilityChange?: (visible: boolean) => void
}

/**
 * Composição oficial: `TagSearchPanel` + `ThreeTonDataGrid`.
 * As tags filtram, dentro do grid, o texto exibido em qualquer coluna.
 * Ctrl+F no grid foca o campo de pesquisa. `search.onChange` continua disponível para a tela.
 */
export function ThreeTonDataGridWithSearch<TRow extends object>({
  search,
  searchVisible = true,
  onSearchVisibilityChange,
  ...gridProps
}: ThreeTonDataGridWithSearchProps<TRow>) {
  const searchRef = useRef<TagSearchPanelHandle | null>(null)
  const [tags, setTags] = useState<readonly TagFilter[]>([])
  const pendingFocus = useRef<{ initialText?: string; columnId?: string | null }[]>([])
  const previousSearchVisible = useRef(searchVisible)
  useLayoutEffect(() => {
    const opened = searchVisible && !previousSearchVisible.current
    previousSearchVisible.current = searchVisible
    if (!searchVisible) return
    const requests = pendingFocus.current
    pendingFocus.current = []
    if (opened && requests.length === 0) searchRef.current?.focus()
    for (const { initialText, columnId } of requests) {
      searchRef.current?.focus(initialText, columnId)
    }
  }, [searchVisible])
  return (
    <Stack spacing={searchVisible ? 1 : 0} sx={{ minWidth: 0, ...(gridProps.fillHeight ? { flex: 1, minHeight: 0 } : {}) }}>
      <Box sx={{ display: searchVisible ? 'flex' : 'none', minWidth: 0 }}>
        <TagSearchPanel
          ref={searchRef}
          {...search}
          columns={(gridProps.searchColumns ?? gridProps.columns).filter((column) => column.searchable !== false)
            .map((column) => ({ id: column.id, label: column.header }))}
          hasColumnFilters={search.hasColumnFilters ?? Boolean(gridProps.queryState?.filters.length)}
          onSubmitEmptyColumn={search.onSubmitEmptyColumn ?? (gridProps.dataMode === 'server' && gridProps.confirmUnfilteredLoad !== false
            && !gridProps.columns.some((column) => column.requiredFilter) ? gridProps.onRefresh : undefined)}
          onChange={(next) => {
            setTags(next.filter((tag) => tag.tipo !== '*'))
            search.onChange?.(next)
          }}
        />
      </Box>
      <ThreeTonDataGrid
        {...gridProps}
        searchTags={tags}
        onClearSearch={() => {
          setTags([])
          searchRef.current?.restore([])
          search.onChange?.([])
        }}
        onSearchTagsRestore={(next) => {
          setTags(next)
          searchRef.current?.restore(next)
          search.onChange?.(next)
          gridProps.onSearchTagsRestore?.(next)
        }}
        onSearchFocusRequest={(initialText, columnId) => {
          if (searchVisible) {
            searchRef.current?.focus(initialText, columnId)
          } else {
            pendingFocus.current.push({ initialText, columnId })
            onSearchVisibilityChange?.(true)
          }
          gridProps.onSearchFocusRequest?.(initialText, columnId)
        }}
      />
    </Stack>
  )
}
