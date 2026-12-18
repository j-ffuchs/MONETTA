import { type ReactNode } from 'react'

interface GridMenuItemBase {
  id: string
  label: string
  icon?: ReactNode
  shortcut?: string
  disabled?: boolean
  disabledReason?: string
  checked?: boolean
  divider?: boolean
  section?: string
}

export interface GridMenuActionItem extends GridMenuItemBase {
  onSelect: () => void
  children?: never
}

/** Um único nível: as opções internas são sempre ações, sem novos submenus. */
export interface GridMenuSubmenuItem extends GridMenuItemBase {
  children: readonly GridMenuActionItem[]
  onSelect?: never
}

export type GridMenuItem = GridMenuActionItem | GridMenuSubmenuItem
