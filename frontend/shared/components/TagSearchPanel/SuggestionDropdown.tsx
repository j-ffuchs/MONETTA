import React from 'react'
import {
  List,
  ListItemButton,
  ListItemText,
  Paper,
} from '@mui/material'

interface SuggestionDropdownProps {
  open: boolean
  suggestions: string[]
  onSelect: (value: string) => void
  listId?: string
}

const MAX_VISIBLE = 20

export function SuggestionDropdown({
  open,
  suggestions,
  onSelect,
  listId = 'tag-search-suggestions',
}: SuggestionDropdownProps) {
  if (!open || suggestions.length === 0) return null

  const items = suggestions.slice(0, MAX_VISIBLE)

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
        maxWidth: '100%',
        minWidth: 0,
      }}
    >
      <List id={listId} dense disablePadding role="listbox">
        {items.map((s) => (
          <ListItemButton
            key={s}
            role="option"
            onMouseDown={(e) => {
              e.preventDefault()
            }}
            onClick={() => {
              onSelect(s)
            }}
          >
            <ListItemText primary={s} />
          </ListItemButton>
        ))}
      </List>
    </Paper>
  )
}
