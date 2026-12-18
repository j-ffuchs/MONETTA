import React from 'react'
import { Box } from '@mui/material'
import { DETAIL_COLUMN_WIDTH, SELECTION_COLUMN_WIDTH } from '../defaults'
import { type GridSort } from '../types'
import { type VisibleColumn } from '../hooks/useGridController'
import { GridHeaderCell, type HeaderCellHandlers } from './GridHeaderCell'
import { GridCheckbox, type GridCheckboxProps } from './GridCheckbox'
import { cellSx, headerBg, visuallyHidden } from './styles'

interface GridHeaderProps<TRow> {
  columns: readonly VisibleColumn<TRow>[]
  sorting: readonly GridSort[]
  filteredColumnIds: ReadonlySet<string>
  showSelection: boolean
  showDetail: boolean
  selectionCheckbox?: GridCheckboxProps
  checkboxes: ReadonlyMap<string | symbol, GridCheckboxProps>
  wrapHeader: boolean
  totalWidth: number
  handlers: HeaderCellHandlers
}

export function GridHeader<TRow>({
  columns,
  sorting,
  filteredColumnIds,
  showSelection,
  showDetail,
  selectionCheckbox,
  checkboxes,
  wrapHeader,
  totalWidth,
  handlers,
}: GridHeaderProps<TRow>) {
  const leadingSx = (left: number, width: number) =>
    ({
      ...cellSx,
      width,
      justifyContent: 'center',
      position: 'sticky',
      left,
      zIndex: 2,
      bgcolor: headerBg,
      px: 0,
    }) as const

  return (
    <Box role="rowgroup" className="tdg-header" sx={{ position: 'sticky', top: 0, zIndex: 3 }}>
      <Box
        role="row"
        aria-rowindex={1}
        sx={(theme) => ({
          display: 'flex',
          minWidth: totalWidth,
          minHeight: 36,
          bgcolor: headerBg(theme),
          borderBottom: `1px solid ${theme.palette.divider}`,
        })}
      >
        {showSelection && (
          <Box role="columnheader" sx={leadingSx(0, SELECTION_COLUMN_WIDTH)}>
            {selectionCheckbox
              ? <GridCheckbox {...selectionCheckbox} />
              : <Box component="span" sx={visuallyHidden}>Seleção</Box>}
          </Box>
        )}
        {showDetail && (
          <Box
            role="columnheader"
            sx={leadingSx(showSelection ? SELECTION_COLUMN_WIDTH : 0, DETAIL_COLUMN_WIDTH)}
          >
            <Box component="span" sx={visuallyHidden}>
              Detalhes
            </Box>
          </Box>
        )}
        {columns.map((vc) => {
          const sortIndex = sorting.findIndex((s) => s.columnId === vc.column.id)
          return (
            <GridHeaderCell
              key={vc.column.id}
              vc={vc}
              sortDirection={sortIndex >= 0 ? sorting[sortIndex].direction : null}
              sortPriority={sortIndex >= 0 && sorting.length > 1 ? sortIndex + 1 : null}
              filtered={filteredColumnIds.has(vc.column.id)}
              wrapHeader={wrapHeader || vc.column.def.wrapHeader === true}
              handlers={handlers}
              checkbox={checkboxes.get(vc.column.id)}
            />
          )
        })}
        <Box sx={{ flex: 1 }} aria-hidden />
      </Box>
    </Box>
  )
}
