import React from 'react'
import { Add, ContentCopy, DeleteOutline, EditOutlined, History, PaidOutlined, Refresh, Undo, VisibilityOutlined } from '@mui/icons-material'
import { type GridController } from './useGridController'
import { type GridMenuActionItem } from '../components/gridMenuTypes'
import { type GridRowAction, type GridListAction } from '../types'
import { matchesShortcut } from '../utils/keyboard'

const icons = {
  add: <Add fontSize="small" />,
  edit: <EditOutlined fontSize="small" />,
  delete: <DeleteOutline fontSize="small" />,
  duplicate: <ContentCopy fontSize="small" />,
  view: <VisibilityOutlined fontSize="small" />,
  history: <History fontSize="small" />,
  pay: <PaidOutlined fontSize="small" />,
  receive: <PaidOutlined fontSize="small" />,
  reverse: <Undo fontSize="small" />,
  refresh: <Refresh fontSize="small" />,
}
const primaryKeys: Readonly<Partial<Record<string, string>>> = { Insert: 'add', Delete: 'delete', F2: 'edit', F5: 'refresh' }

export interface RecordMenuAction extends GridMenuActionItem {
  disabledReason?: string
  toolbar?: boolean
}

export function useGridRecordActions<TRow extends object>(
  ctrl: GridController<TRow>,
  isExporting: () => boolean,
) {
  const { props, perms } = ctrl
  const config = props.recordActions
  // Ações individuais operam somente sobre uma seleção explícita da página.
  const selected = ctrl.selectedIds.size === 1
    ? ctrl.displayItems.find(item => item.kind === 'row' && ctrl.selectedIds.has(item.rowId))
    : undefined
  const selectedRow = selected?.kind === 'row' ? selected.row : null

  function list(row: TRow | null, menu = false): RecordMenuAction[] {
    if (!config) return []
    const definitions = row ? ctrl.visibleActions(row) : []
    const blocked = ctrl.busy || ctrl.editing.status.active || isExporting()
    const busyReason = ctrl.editing.status.active ? 'Conclua a edição da célula.' : 'Aguarde a operação em andamento.'
    const item = (id: string, label: string, shortcut: string | undefined, run: () => void | Promise<void>,
      reason?: string, definition?: GridRowAction<TRow> | GridListAction): RecordMenuAction => {
      const disabledReason = blocked ? busyReason : props.loading ? 'Aguarde o carregamento dos registros.'
        : props.error && id !== 'refresh' && id !== 'add' ? 'Recarregue a lista para continuar.' : reason
      return {
        id, label, shortcut, disabledReason, disabled: Boolean(disabledReason),
        icon: definition?.icon ?? icons[id as keyof typeof icons],
        divider: definition && 'dividerBefore' in definition ? definition.dividerBefore : undefined, toolbar: definition?.toolbar,
        onSelect: () => {
          if (disabledReason || ctrl.isActionPending() || ctrl.editing.getCurrentState() || isExporting()) return
          void ctrl.runAction(run, 'screen')
        },
      }
    }
    const result: RecordMenuAction[] = []
    if (ctrl.canAdd && props.onAdd) {
      result.push(item('add', config.addLabel ?? 'Incluir', 'Insert', props.onAdd, config.addDisabledReason))
    }
    for (const id of ['edit', 'delete'] as const) {
      const operation = config[id]
      if (!operation || (id === 'edit' ? !perms.canEdit : !perms.canDelete)) continue
      const definition = definitions.find(action => action.id === id)
      if (menu && !definition) continue
      const reason = !row ? ctrl.selectedIds.size > 1 ? 'Selecione somente um registro.' : 'Selecione um registro.'
        : !definition || !ctrl.isActionEnabled(definition, row)
          ? definition?.disabledReason ?? (typeof operation === 'function' ? operation(row)
            : id === 'edit' ? 'A alteração está indisponível para este registro.' : 'A exclusão está indisponível para este registro.')
          : undefined
      result.push(item(id, (menu ? definition?.label : undefined) ?? (id === 'edit' ? 'Alterar' : 'Excluir'), id === 'edit' ? 'Enter' : 'Delete',
        () => row && definition ? definition.onExecute(row) : undefined, reason, definition))
    }
    if (row) for (const definition of definitions) {
      if (['edit', 'delete', 'add', 'refresh'].includes(definition.id)) continue
      const shortcut = definition.id === config.defaultAction && !config.edit ? 'Enter' : definition.shortcut
      result.push(item(definition.id, definition.getLabel?.(row) ?? definition.label, shortcut,
        () => definition.onExecute(row),
        ctrl.isActionEnabled(definition, row) ? undefined : definition.disabledReason ?? 'Ação indisponível.', definition))
    }
    const listActions = typeof props.listActions === 'function' ? props.listActions(ctrl.sortedRows) : props.listActions
    if (!menu) for (const definition of listActions ?? []) {
      result.push(item(definition.id, definition.label, definition.shortcut, definition.onExecute,
        definition.disabledReason, definition))
    }
    if (props.onRefresh) {
      result.push(item('refresh', 'Atualizar', config.shortcuts?.refresh === false ? undefined : 'F5', props.onRefresh))
    }
    return result
  }

  function activate(row: TRow | null, doubleClick = false) {
    const actions = row ? list(row) : []
    const id = doubleClick && config?.defaultAction ? config.defaultAction
      : config?.edit ? 'edit' : config?.defaultAction
    const action = config?.preferEdit
      ? actions.find(option => option.id === 'edit' && !option.disabled)
        ?? actions.find(option => option.id === config.defaultAction && !option.disabled)
      : actions.find(option => option.id === id)
    if (!action || action.disabled) return false
    action.onSelect()
    return true
  }

  function shortcut(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!config || event.repeat || event.defaultPrevented || ctrl.isActionPending()) return false
    if (matchesShortcut(event, 'Enter')) return activate(selectedRow)
    const actions = list(selectedRow)
    const operation = primaryKeys[event.key]
    const action = operation ? actions.find(option => option.id === operation &&
      (event.key === 'F2' ? config.shortcuts?.f2 && matchesShortcut(event, 'F2')
        : option.shortcut && matchesShortcut(event, option.shortcut)))
      : actions.find(option => option.shortcut && matchesShortcut(event, option.shortcut))
    if (!action || action.disabled) return false
    action.onSelect()
    return true
  }

  return { list, selectedRow, activate, shortcut }
}
