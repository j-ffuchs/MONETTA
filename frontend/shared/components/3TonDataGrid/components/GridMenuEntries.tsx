import React from 'react'
import { Check, ChevronRight } from '@mui/icons-material'
import { Divider, ListItemIcon, ListItemText, ListSubheader, MenuItem, Typography } from '@mui/material'
import { type KeyboardEvent, type ReactNode } from 'react'
import { type GridMenuActionItem, type GridMenuItem, type GridMenuSubmenuItem } from './gridMenuTypes'

interface MenuEntriesOptions {
  items: readonly GridMenuItem[]
  submenuId: string
  activeSubmenuId?: string
  registerItem?: (id: string, element: HTMLElement | null) => void
  onSubmenu: (item: GridMenuSubmenuItem, anchor: HTMLElement, focusFirst: boolean) => void
  onAction: (item: GridMenuActionItem) => void
  onLeafHover?: () => void
}

/** Retorna filhos diretos para conservar o gerenciamento de foco do MenuList. */
export function renderGridMenuEntries({ items, submenuId, activeSubmenuId, registerItem,
  onSubmenu, onAction, onLeafHover }: MenuEntriesOptions): ReactNode[] {
  const result: ReactNode[] = []
  items.forEach((item, index) => {
    if (item.divider && index > 0) result.push(<Divider key={`${item.id}-divider`} component="li" role="separator" />)
    if (item.section) result.push(
      <ListSubheader key={`${item.id}-section`} component="li" role="presentation"
        sx={{ lineHeight: '28px', fontSize: '0.75rem', bgcolor: 'background.paper' }}>
        {item.section}
      </ListSubheader>,
    )
    const submenu = item.children !== undefined
    const openSubmenu = (element: HTMLElement, focusFirst: boolean) => {
      if (item.children !== undefined && !item.disabled) onSubmenu(item, element, focusFirst)
    }
    const onKeyDown = (event: KeyboardEvent<HTMLLIElement>) => {
      if (!submenu || event.nativeEvent.isComposing) return
      if (event.key === 'ArrowRight' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        event.stopPropagation()
        // Espaço abre no keyup: assim a liberação não ativa a primeira opção.
        if (event.key !== ' ' && !event.repeat) openSubmenu(event.currentTarget, true)
      }
    }
    result.push(
      <MenuItem key={`${item.id}-item`} dense disabled={item.disabled}
        aria-label={item.label} aria-description={item.disabledReason}
        aria-keyshortcuts={item.shortcut?.replaceAll('Ctrl+', 'Control+')}
        ref={registerItem ? (element) => { registerItem(item.id, element) } : undefined}
        role={submenu || item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
        aria-checked={submenu ? undefined : item.checked}
        aria-haspopup={submenu ? 'menu' : undefined}
        aria-expanded={submenu ? activeSubmenuId === item.id : undefined}
        aria-controls={submenu && activeSubmenuId === item.id ? submenuId : undefined}
        onKeyDown={onKeyDown}
        onKeyUp={(event) => {
          if (!submenu || event.key !== ' ' || event.nativeEvent.isComposing) return
          event.preventDefault()
          event.stopPropagation()
          openSubmenu(event.currentTarget, true)
        }}
        onMouseEnter={(event) => {
          if (submenu) openSubmenu(event.currentTarget, false)
          else onLeafHover?.()
        }}
        onClick={(event) => {
          if (item.disabled) return
          if (item.children !== undefined) openSubmenu(event.currentTarget, true)
          else onAction(item)
        }}
        sx={{ whiteSpace: 'normal' }}>
        <ListItemIcon sx={{ minWidth: 30 }}>{item.checked ? <Check fontSize="small" /> : item.icon}</ListItemIcon>
        <ListItemText primary={item.label} secondary={item.disabledReason} sx={{ minWidth: 0 }} />
        {item.shortcut && <Typography variant="caption" color="text.secondary" sx={{ ml: 3, whiteSpace: 'nowrap' }}>{item.shortcut}</Typography>}
        {submenu && <ChevronRight fontSize="small" sx={{ ml: 2 }} />}
      </MenuItem>,
    )
  })
  return result
}
