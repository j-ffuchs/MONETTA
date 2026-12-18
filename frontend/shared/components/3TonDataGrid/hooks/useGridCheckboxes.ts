import { useCallback, useMemo, useRef, useState } from 'react'
import { type GridCheckboxProps } from '../components/GridCheckbox'
import { apresentarErro } from '../gridError'
import { type GridBulkCheckScope, type GridCheckChange, type GridColumnCheckbox, type GridRowId } from '../types'
import { applyCheckboxSelection, getCheckboxState, isRowCheckable } from '../utils/checkboxSelection'
import { type GridController } from './useGridController'

const selectionId = Symbol('selection')
const scopeText = {
  page: 'registros desta página',
  filtered: 'registros filtrados',
  all: 'registros do conjunto autorizado',
}

export interface GridCheckboxRows<TRow> {
  disabled: boolean
  canCheck: (columnId: string, checkbox: GridColumnCheckbox<TRow>, row: TRow) => boolean
  changeRow: (columnId: string, checkbox: GridColumnCheckbox<TRow>, row: TRow, id: GridRowId, checked: boolean) => void
}

export function useGridCheckboxes<TRow extends object>(ctrl: GridController<TRow>, blocked: boolean) {
  const [pending, setPending] = useState<{ columnId: string; command: GridCheckChange<TRow> } | null>(null)
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  const { props, notify } = ctrl
  const { getRowId, canEditCell } = props
  const canEdit = ctrl.perms.canEdit
  const allRows = props.allCheckboxRows ?? (!ctrl.isServer ? props.rows : undefined)
  const disabled = blocked || busy || pending !== null
  const canCheck = useCallback<GridCheckboxRows<TRow>['canCheck']>((columnId, checkbox, row) =>
    isRowCheckable(checkbox, row) && (checkbox.kind === 'selection'
      || (canEdit && canEditCell?.(row, columnId) !== false)), [canEdit, canEditCell])
  const headers = new Map<string | symbol, GridCheckboxProps>()
  const counters: string[] = []
  let current: { change: GridCheckChange<TRow>; checkbox: GridColumnCheckbox<TRow>; label: string } | undefined

  const execute = useCallback(async (checkbox: GridColumnCheckbox<TRow>, change: GridCheckChange<TRow>) => {
    if (blocked || running.current) return
    running.current = true
    try {
      const result = checkbox.onChange(change)
      if (result) {
        setBusy(true)
        await result
      }
    } catch (error) {
      notify(apresentarErro(error, 'Não foi possível atualizar a marcação.').mensagem, 'error')
    } finally {
      running.current = false
      setBusy(false)
    }
  }, [blocked, notify])

  const rowChecks = useMemo<GridCheckboxRows<TRow>>(() => ({
    disabled, canCheck,
    changeRow(columnId, checkbox, row, id, checked) {
      if (!disabled && canCheck(columnId, checkbox, row)) {
        void execute(checkbox, { columnId, checked, scope: 'row', rows: [row], rowIds: [id], count: 1 })
      }
    },
  }), [disabled, canCheck, execute])

  function addHeader(key: string | symbol, label: string, checkbox: GridColumnCheckbox<TRow>) {
    if (checkbox.header === false || (checkbox.kind === 'edit' && !checkbox.header)) return
    const requested = checkbox.header?.scope ?? 'filtered'
    const scope: GridBulkCheckScope = requested === 'all' && props.allCheckboxRows ? 'all'
      : requested === 'page' || !ctrl.allRowsLoaded ? 'page' : 'filtered'
    const rows = scope === 'all' ? allRows! : scope === 'page' ? ctrl.pageRows : ctrl.sortedRows
    const columnId = typeof key === 'string' ? key : '_selection'
    const rules = { isChecked: checkbox.isChecked, isRowCheckable: (row: TRow) => canCheck(columnId, checkbox, row) }
    const state = getCheckboxState(rows, rules, getRowId)
    const createChange = () => {
      const affected = rows.filter(row => canCheck(columnId, checkbox, row)
        && checkbox.isChecked(row, getRowId(row)) === state.checked)
      return {
        columnId, checked: !state.checked, scope, rows: affected,
        rowIds: affected.map(getRowId), count: affected.length,
      }
    }
    if (pending?.columnId === key) current = { change: createChange(), checkbox, label }
    const action = `${state.checked ? 'Desmarcar' : 'Marcar'} todos os ${scopeText[scope]}`
    const tooltip = state.count === 0 ? `Nenhum registro disponível para marcação (${scopeText[scope]})` : action
    headers.set(key, {
      checked: state.checked, indeterminate: state.indeterminate,
      disabled: disabled || state.count === 0,
      label: `${label} · ${tooltip}`, tooltip,
      onChange: () => {
        if (disabled || !state.count || running.current) return
        const change = createChange()
        if (typeof key === 'string' && checkbox.kind === 'edit' && checkbox.header && checkbox.header.confirmBulkChange) {
          setPending({ columnId, command: change })
        } else void execute(checkbox, change)
      },
    })
    if (checkbox.header?.showCounter && !props.loading && !props.error) {
      const total = allRows && allRows !== rows ? getCheckboxState(allRows, rules, getRowId).marked : state.marked
      counters.push(`${label} · ${state.marked} de ${state.count} registros marcados (${scopeText[scope]})${total > state.marked
        ? ` · ${total} marcados no conjunto disponível` : ''}`)
    }
  }

  for (const { column } of ctrl.visibleColumns) {
    const checkbox = column.def.checkbox
    if (checkbox) addHeader(column.id, checkbox.label || column.header || column.id, checkbox)
  }
  if (ctrl.selectionMode === 'multiple') {
    addHeader(selectionId, 'Seleção', {
      kind: 'selection', header: props.selectionHeaderCheckbox,
      isChecked: (_row, id) => ctrl.selectedIds.has(id),
      isRowCheckable: props.isRowSelectable,
      onChange: (change) => {
        ctrl.commitSelection(applyCheckboxSelection(ctrl.selectedIds, change))
        props.onSelectionBulkCheckChange?.(change)
      },
    })
  }

  const currentRows = current && new Map(current.change.rows.map(row => [getRowId(row), row]))
  const valid = pending && current && currentRows && !blocked
    && current.change.checked === pending.command.checked && current.change.scope === pending.command.scope
    && currentRows.size === pending.command.count
    && pending.command.rows.every((row, index) => currentRows.get(pending.command.rowIds[index]) === row)
    && current.checkbox.kind === 'edit' && current.checkbox.header && current.checkbox.header.confirmBulkChange
  return {
    headers, selectionHeader: headers.get(selectionId), counters, rowChecks,
    confirmation: pending ? {
      description: valid && current
        ? `${pending.command.checked ? 'Marcar' : 'Desmarcar'} “${current.label}” em ${pending.command.count} registro(s)?`
        : 'A consulta ou a elegibilidade mudou. Feche esta confirmação e revise a marcação.',
      valid: Boolean(valid),
      cancel: () => setPending(null),
      confirm: () => {
        if (!valid || !current) return
        setPending(null)
        void execute(current.checkbox, current.change)
      },
    } : null,
  }
}
