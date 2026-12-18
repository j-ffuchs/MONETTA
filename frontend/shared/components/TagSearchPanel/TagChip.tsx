import React from 'react'
import { Chip } from '@mui/material'
import { alpha } from '@mui/material/styles'
import { type MouseEvent } from 'react'
import { type TagButtonStyle, type TagItem } from './types'

interface TagChipProps {
  tag: TagItem
  buttonStyle: TagButtonStyle
  disabled?: boolean
  onRemove: (id: string) => void
  onToggleAtivo: (id: string) => void
}

export function TagChip({tag, buttonStyle, disabled = false, onRemove, onToggleAtivo}: TagChipProps) {
  const handleClick = (e: MouseEvent) => {
    e.preventDefault()
    if (disabled) return
    onRemove(tag.id)
  }

  const handleContextMenu = (e: MouseEvent) => {
    e.preventDefault()
    if (disabled) return
    onToggleAtivo(tag.id)
  }

  return (
    <Chip
      size="small"
      label={tag.label}
      disabled={disabled}
      onClick={handleClick}
      onContextMenu={handleContextMenu}
      onDelete={
        disabled
          ? undefined
          : () => {
              onRemove(tag.id)
            }
      }
      aria-label={
        tag.ativo
          ? `Tag ativa ${tag.label}. Clique para remover, botão direito para desativar.`
          : `Tag inativa ${tag.label}. Clique para remover, botão direito para ativar.`
      }
      sx={(theme) => {
        const dark = theme.palette.mode === 'dark'
        const customColor = buttonStyle === 'randomColor' && tag.color ? tag.color : undefined
        const accent = customColor ?? theme.palette.primary.main
        const foreground = !tag.ativo ? theme.palette.text.secondary
          : customColor && !dark ? theme.palette.getContrastText(customColor) : theme.palette.text.primary
        const background = !tag.ativo ? theme.palette.action.hover
          : customColor && !dark ? customColor : alpha(accent, dark ? 0.18 : 0.09)
        return {
          maxWidth: 220,
          textDecoration: tag.ativo ? 'none' : 'line-through',
          bgcolor: background,
          color: foreground,
          fontWeight: tag.ativo ? 600 : 500,
          border: 1,
          borderColor: tag.ativo ? alpha(accent, dark ? 0.75 : 0.5) : theme.palette.divider,
          borderLeftWidth: 3,
          '&.MuiChip-clickable:hover, &.MuiChip-clickable.Mui-focusVisible': {
            bgcolor: tag.ativo ? customColor && !dark ? customColor : alpha(accent, dark ? 0.28 : 0.16) : theme.palette.action.selected,
            color: foreground,
          },
          '&.Mui-focusVisible': { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 2 },
          '& .MuiChip-deleteIcon': { color: foreground, opacity: 0.8, '&:hover': { color: foreground, opacity: 1 } },
          '& .MuiChip-label': {
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          },
        }
      }}
    />
  )
}
