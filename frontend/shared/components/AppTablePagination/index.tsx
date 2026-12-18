import React from 'react'
import { Box, TablePagination, type TablePaginationProps } from '@mui/material'
import { PageJump } from './PageJump'

export interface AppTablePaginationProps {
  /** Página 1-based (contrato das APIs do projeto). */
  page: number
  pageSize: number
  /** Total de registros (count do backend). */
  total: number
  /** Paginação do servidor com total ainda desconhecido. */
  paginaSemTotal?: { linhas: number; temProxima: boolean }
  rowsPerPageOptions: readonly number[]
  /** Callback com página 1-based. */
  onPageChange: (page: number) => void
  onPageSizeChange: (pageSize: number) => void
  labelRowsPerPage?: string
  labelDisplayedRows?: TablePaginationProps['labelDisplayedRows']
  disabled?: boolean
  /** Remove a borda superior (ex.: quando já há Paper envolvente). */
  hideTopBorder?: boolean
}

const defaultLabelDisplayedRows: NonNullable<TablePaginationProps['labelDisplayedRows']> = ({
  from,
  to,
  count,
}) => `${from}–${to} de ${count !== -1 ? count : `mais de ${to}`}`

/**
 * Paginação MUI compartilhada (API 1-based ↔ TablePagination 0-based).
 * Inclui botões de primeira e última página com ícones padrão do MUI
 * (FirstPage / LastPage) e acesso direto a uma página por número.
 */
export function AppTablePagination({
  page,
  pageSize,
  total,
  paginaSemTotal,
  rowsPerPageOptions,
  onPageChange,
  onPageSizeChange,
  labelRowsPerPage = 'Linhas por página:',
  labelDisplayedRows = defaultLabelDisplayedRows,
  disabled = false,
  hideTopBorder = false,
}: AppTablePaginationProps) {
  const zeroBasedPage = Math.max(0, page - 1)
  const safeCount = Math.max(0, total)

  return (
    <Box
      sx={{
        width: '100%',
        minWidth: 0,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'flex-end',
        borderTop: hideTopBorder ? 0 : 1,
        borderColor: 'divider',
      }}
    >
      <TablePagination
        component="div"
        count={paginaSemTotal ? -1 : safeCount}
        page={!paginaSemTotal && safeCount === 0 ? 0 : zeroBasedPage}
        rowsPerPage={pageSize}
        disabled={disabled}
        showFirstButton
        showLastButton={!paginaSemTotal}
        onPageChange={(_e, newPage) => {
          if (paginaSemTotal && newPage > zeroBasedPage && !paginaSemTotal.temProxima) return
          onPageChange(newPage + 1)
        }}
        onRowsPerPageChange={(e) => {
          onPageSizeChange(parseInt(e.target.value, 10))
        }}
        rowsPerPageOptions={[...rowsPerPageOptions]}
        labelRowsPerPage={labelRowsPerPage}
        labelDisplayedRows={paginaSemTotal ? () => `Página ${page} · ${paginaSemTotal.linhas} registro(s)` : labelDisplayedRows}
        getItemAriaLabel={(type) => {
          switch (type) {
            case 'first':
              return 'Ir para a primeira página'
            case 'last':
              return 'Ir para a última página'
            case 'next':
              return 'Ir para a próxima página'
            case 'previous':
              return 'Ir para a página anterior'
            default:
              return 'Ir para a página'
          }
        }}
        slotProps={{
          actions: {
            firstButton: {
              'aria-label': 'Ir para a primeira página',
              title: 'Primeira página',
            },
            lastButton: {
              'aria-label': 'Ir para a última página',
              title: 'Última página',
            },
            previousButton: {
              'aria-label': 'Ir para a página anterior',
              title: 'Página anterior',
            },
            nextButton: {
              'aria-label': 'Ir para a próxima página',
              title: 'Próxima página',
              ...(paginaSemTotal ? { disabled: disabled || !paginaSemTotal.temProxima } : {}),
            },
          },
        }}
        sx={{
          flex: '1 1 auto',
          maxWidth: '100%',
          minWidth: 0,
          '.MuiTablePagination-toolbar': {
            flexWrap: 'wrap',
            gap: 1,
            rowGap: { xs: 0, sm: 1 },
            minHeight: { xs: 36, sm: 52 },
            px: 2,
          },
          '.MuiTablePagination-spacer': { display: { xs: 'none', sm: 'block' } },
          '.MuiTablePagination-select': { mr: { xs: 1, sm: 4 } },
          '.MuiTablePagination-actions': {
            ml: { xs: 0, sm: 1 },
            '& .MuiIconButton-root': { p: { xs: 1.5, sm: 2 } },
          },
        }}
      />
      {!paginaSemTotal && safeCount > pageSize && <PageJump
        page={page}
        pageSize={pageSize}
        total={safeCount}
        disabled={disabled}
        onPageChange={onPageChange}
      />}
    </Box>
  )
}
