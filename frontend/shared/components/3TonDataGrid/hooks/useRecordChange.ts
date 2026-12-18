import { useLayoutEffect, useRef, type RefObject } from 'react'
import { type GridController } from './useGridController'
import { type GridRecordChange, type GridRowId } from '../types'

export function useRecordChange<TRow extends object>(
  ctrl: GridController<TRow>,
  container: RefObject<HTMLDivElement | null>,
  workspace: RefObject<HTMLDivElement | null>,
  blocked: boolean,
) {
  const lastChange = useRef<GridRecordChange | undefined>(undefined)
  const lastVisible = useRef<GridRowId[]>([])
  const pending = useRef<{ change: GridRecordChange; neighbors: GridRowId[]; scope: string; revealed?: GridRowId } | null>(null)
  const { props } = ctrl
  // Uma exclusão pode esvaziar a última página e fazer a paginação recuar.
  const scope = JSON.stringify([props.gridId, props.preferences?.key, props.pageResetKey,
    props.recordChange?.type === 'delete' ? null : ctrl.query.page, ctrl.query.pageSize,
    ctrl.query.sorting, ctrl.query.filters, ctrl.searchTags, ctrl.localFilters, ctrl.view.groupBy])

  useLayoutEffect(() => {
    const ids = ctrl.displayItems.flatMap(item => item.kind === 'row' ? [item.rowId] : [])
    const change = props.recordChange
    if (change !== lastChange.current) {
      lastChange.current = change
      if (change) {
        const index = lastVisible.current.findIndex(id => id === change.rowId)
        pending.current = { change, scope, neighbors: index < 0 ? [] : [
          ...lastVisible.current.slice(index + 1), ...lastVisible.current.slice(0, index).reverse(),
        ] }
      } else pending.current = null
    }
    if (!props.loading && !props.error) lastVisible.current = ids
    const request = pending.current
    if (!request) return
    if (request.scope !== scope || props.error) { pending.current = null; return }
    if (props.loading || blocked) return
    // Aguarda os efeitos de recarga das telas e a restauração de foco do diálogo.
    const frame = requestAnimationFrame(() => {
      if (pending.current !== request) return
      const { type, rowId } = request.change
      const element = container.current
      const active = document.activeElement
      const canFocus = element && !element.closest('[aria-hidden="true"], [inert]')
        && (active === document.body || workspace.current?.contains(active))
      const match = props.recordActions?.matchesInsert ?? ((row: TRow, id: GridRowId) => props.getRowId(row) === id)
      const added = type === 'insert' && rowId !== undefined && ctrl.displayItems.find(item => item.kind === 'row'
        && match(item.row, rowId))
      if (ctrl.grouping && type === 'insert' && rowId !== undefined && !added && request.revealed === undefined) {
        const row = ctrl.sortedRows.find(candidate => match(candidate, rowId))
        if (row && ctrl.revealRow(props.getRowId(row))) {
          request.revealed = props.getRowId(row)
          return
        }
      }
      pending.current = null
      if (ctrl.selectionMode !== 'none') {
        const target = type === 'delete' && (rowId === undefined || !ids.includes(rowId))
          ? request.neighbors.find(id => ids.includes(id)) ?? ids.at(-1)
          : added && added.kind === 'row' ? added.rowId : undefined
        if (type === 'delete' || target !== undefined) {
          const next = ctrl.selectionMode === 'multiple' ? new Set(ctrl.selectedIds) : new Set<GridRowId>()
          if (type === 'delete' && rowId !== undefined) next.delete(rowId)
          if (target !== undefined && (type === 'insert' || next.size === 0)) next.add(target)
          ctrl.commitSelection(next)
          const index = ctrl.displayItems.findIndex(item => item.kind === 'row' && item.rowId === target)
          if (index >= 0) ctrl.setFocus(index)
        }
      }
      if (canFocus) ctrl.focusGrid()
    })
    return () => cancelAnimationFrame(frame)
  })
}
