import { type GridCheckChange, type GridColumnCheckbox, type GridRowId } from '../types'

type Eligibility<TRow> = Pick<GridColumnCheckbox<TRow>, 'isRowVisible' | 'isRowCheckable'>

export function isRowCheckable<TRow>(checkbox: Eligibility<TRow>, row: TRow) {
  return checkbox.isRowVisible?.(row) !== false && checkbox.isRowCheckable?.(row) !== false
}

export function getCheckboxState<TRow>(
  rows: readonly TRow[], checkbox: Eligibility<TRow> & Pick<GridColumnCheckbox<TRow>, 'isChecked'>,
  getRowId: (row: TRow) => GridRowId,
) {
  let marked = 0
  let count = 0
  for (const row of rows) {
    if (!isRowCheckable(checkbox, row)) continue
    count++
    if (checkbox.isChecked(row, getRowId(row))) marked++
  }
  return {
    checked: count > 0 && marked === count,
    indeterminate: marked > 0 && marked < count,
    count,
    marked,
  }
}

export function applyCheckboxSelection(
  previous: ReadonlySet<GridRowId>, { rowIds, checked }: Pick<GridCheckChange<unknown>, 'rowIds' | 'checked'>,
) {
  const next = new Set(previous)
  for (const id of rowIds) {
    if (checked) next.add(id)
    else next.delete(id)
  }
  return next
}

export function reconcileCheckboxSelection<TRow>(
  previous: ReadonlySet<GridRowId>, rows: readonly TRow[], getRowId: (row: TRow) => GridRowId,
  eligible: (row: TRow) => boolean, complete: boolean, priorRows: readonly TRow[] = [],
) {
  if (!previous.size) return previous
  const next = new Set<GridRowId>(complete ? [] : previous)
  if (!complete) {
    for (const row of priorRows) next.delete(getRowId(row))
  }
  for (const row of rows) {
    const id = getRowId(row)
    if (!previous.has(id)) continue
    if (eligible(row)) next.add(id)
    else next.delete(id)
  }
  return next.size === previous.size ? previous : next
}
