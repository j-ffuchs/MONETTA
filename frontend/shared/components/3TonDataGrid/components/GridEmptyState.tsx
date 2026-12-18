import React from 'react'
import { SearchOff, ViewColumn } from '@mui/icons-material'
import { Box, Button, Typography } from '@mui/material'
import { AppError } from './GridError'

export type GridBodyState = 'error' | 'empty' | 'empty-filtered' | 'no-columns'

interface GridEmptyStateProps {
  state: GridBodyState
  emptyMessage: string
  filteredMessage: string
  errorMessage: string
  error?: unknown
  onRetry?: () => void
  onClearFilters: () => void
  onShowColumns: () => void
}

/** Estados do corpo do grid, com altura previsível para evitar saltos de layout. */
export function GridEmptyState({
  state,
  emptyMessage,
  filteredMessage,
  errorMessage,
  error,
  onRetry,
  onClearFilters,
  onShowColumns,
}: GridEmptyStateProps) {
  let content
  switch (state) {
    case 'error':
      content = (
        <AppError
          title="Não foi possível carregar os dados"
          message={errorMessage}
          error={error}
          onRetry={onRetry}
        />
      )
      break
    case 'no-columns':
      content = (
        <>
          <ViewColumn sx={{ fontSize: 40, color: 'text.disabled' }} />
          <Typography variant="body2" color="text.secondary">
            Nenhuma coluna visível.
          </Typography>
          <Button size="small" variant="outlined" onClick={onShowColumns}>
            Mostrar todas as colunas
          </Button>
        </>
      )
      break
    case 'empty-filtered':
      content = (
        <>
          <SearchOff sx={{ fontSize: 40, color: 'text.disabled' }} />
          <Typography variant="body2" color="text.secondary">
            {filteredMessage}
          </Typography>
          <Button size="small" variant="outlined" onClick={onClearFilters}>
            Limpar filtros
          </Button>
        </>
      )
      break
    case 'empty':
      content = (
        <Typography variant="body2" color="text.secondary">
          {emptyMessage}
        </Typography>
      )
      break
  }
  return (
    <Box
      sx={{
        position: 'sticky',
        left: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 1,
        minHeight: 200,
        width: '100%',
        p: 2,
      }}
    >
      {content}
    </Box>
  )
}
