import React from 'react'
import { List, ListItemButton, ListItemText, Paper } from '@mui/material'
import { type TagSearchColumn } from './types'

interface ColumnPickListProps {
  columns: readonly TagSearchColumn[]
  activeIndex: number
  listId: string
  onSelect: (column: TagSearchColumn) => void
}

/** Lista de colunas aberta ao digitar `=` na pesquisa. */
export function ColumnPickList({ columns, activeIndex, listId, onSelect }: ColumnPickListProps) {
  return (
    <Paper
      elevation={4}
      sx={{
        position: 'absolute',
        left: 0,
        right: 0,
        top: '100%',
        zIndex: 10,
        maxHeight: 280,
        overflow: 'auto',
        mt: 0.5,
      }}
    >
      <List id={listId} dense disablePadding role="listbox" aria-label="Colunas">
        {columns.length === 0 ? (
          <ListItemText sx={{ px: 2, py: 1 }} primary="Nenhuma coluna encontrada" />
        ) : (
          columns.map((column, index) => (
            <ListItemButton
              key={column.id}
              id={`${listId}-${column.id}`}
              role="option"
              selected={index === activeIndex}
              aria-selected={index === activeIndex}
              onMouseDown={(e) => {
                e.preventDefault()
              }}
              onClick={() => {
                onSelect(column)
              }}
            >
              <ListItemText primary={column.label} />
            </ListItemButton>
          ))
        )}
      </List>
    </Paper>
  )
}
