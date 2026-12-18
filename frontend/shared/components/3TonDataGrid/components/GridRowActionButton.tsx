import React, { createContext, useContext } from 'react'
import { MoreVert } from '@mui/icons-material'
import { IconButton, Tooltip } from '@mui/material'
import { type GridRowId } from '../types'

export const GridRowMenu = createContext<{
  rowId?: GridRowId
  open(id: GridRowId, anchor: HTMLElement): void
} | null>(null)

export function GridRowActionButton({ id, label }: { id: GridRowId; label: string }) {
  const menu = useContext(GridRowMenu)
  return <Tooltip title="Ações do registro">
    <IconButton size="small" aria-label={`Ações de ${label}`} aria-haspopup="menu" aria-expanded={menu?.rowId === id}
      onClick={event => { event.stopPropagation(); menu?.open(id, event.currentTarget) }}>
      <MoreVert fontSize="small" />
    </IconButton>
  </Tooltip>
}
