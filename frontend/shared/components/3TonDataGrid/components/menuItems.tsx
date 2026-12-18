import React from 'react'
import {
  Add,
  ArrowDownward,
  ArrowUpward,
  ContentCopy,
  Delete,
  DensityMedium,
  DensitySmall,
  Edit,
  FileDownload,
  FilterAlt,
  FilterAltOff,
  FitScreen,
  HelpOutlined,
  PushPin,
  Refresh,
  RestartAlt,
  Save,
  Search,
  SettingsOutlined,
  SwapHoriz,
  Functions,
  UnfoldLess,
  UnfoldMore,
  ViewColumn,
  VisibilityOff,
  Workspaces,
} from '@mui/icons-material'
import { type GridController } from '../hooks/useGridController'
import { type GridFilterMode, type GridTotalsScope } from '../types'
import { type ResolvedColumn } from '../utils/columns'
import { type GridMenuActionItem, type GridMenuItem } from './GridMenu'

export interface MenuApi<TRow> {
  copyCell: (row: TRow, column: ResolvedColumn<TRow>) => void
  copyRows: (rows: readonly TRow[], includeHeaders: boolean, label: string) => void
  openColumns: () => void
  openGrouping: () => void
  openExport: () => void
  openHelp: () => void
  openSummaries: (columnId?: string) => void
  openFilter: (columnId: string, mode: 'filter' | 'locate') => void
  focusSearch: () => void
  requestClearPreferences: () => void
}

const FILTER_MODE_LABELS: Readonly<Record<GridFilterMode, string>> = {
  disabled: 'Desativado',
  locate: 'Localizar (posiciona)',
  'filter-loaded': 'Filtrar linhas carregadas',
  server: 'Filtrar no servidor',
}

const TOTALS_LABELS: Readonly<Record<GridTotalsScope, string>> = {
  filtered: 'Totais: linhas filtradas',
  page: 'Totais: página atual',
  selected: 'Totais: selecionadas',
}

function actionItems<TRow extends object>(ctrl: GridController<TRow>, row: TRow | null): GridMenuItem[] {
  const { props, perms } = ctrl
  const items: GridMenuItem[] = []
  if (props.contextActions !== undefined) {
    for (const action of props.contextActions) {
      const hidden = typeof action.hidden === 'function' ? action.hidden(row) : action.hidden
      if (hidden) continue
      const disabled = ctrl.busy || (typeof action.disabled === 'function' ? action.disabled(row) : action.disabled)
      items.push({
        id: 'context-action-' + action.id,
        label: action.getLabel?.(row) ?? action.label,
        icon: action.icon,
        shortcut: action.shortcut,
        divider: action.dividerBefore,
        checked: action.checked,
        disabled,
        onSelect: () => {
          if (disabled) return
          void ctrl.runAction(() => action.onExecute(row), 'screen')
        },
      })
    }
    if (items.length > 0) items[0] = { ...items[0], section: 'Ações' }
    return items
  }
  const onRefresh = props.onRefresh
  const onAdd = props.onAdd
  const onEdit = props.onEdit
  if (onRefresh) items.push({ id: 'refresh', label: 'Atualizar', icon: <Refresh fontSize="small" />, shortcut: 'F5', onSelect: onRefresh })
  if (ctrl.canAdd && onAdd) items.push({ id: 'add', label: 'Incluir', icon: <Add fontSize="small" />, shortcut: 'Insert', onSelect: onAdd })
  if (row && onEdit && perms.canEdit) {
    items.push({
      id: 'edit',
      label: 'Alterar',
      icon: <Edit fontSize="small" />,
      shortcut: props.onRowActivate ? undefined : 'Enter',
      onSelect: () => {
        onEdit(row)
      },
    })
  }
  if (row && ctrl.canDelete) {
    items.push({
      id: 'delete',
      label: 'Excluir',
      icon: <Delete fontSize="small" />,
      shortcut: 'Delete',
      onSelect: () => {
        ctrl.requestDelete(row)
      },
    })
  }
  if (row) {
    for (const action of ctrl.visibleActions(row)) {
      items.push({
        id: `action-${action.id}`,
        label: action.getLabel?.(row) ?? action.label,
        icon: action.icon,
        shortcut: action.shortcut,
        divider: action.dividerBefore,
        disabled: !ctrl.isActionEnabled(action, row) || ctrl.busy,
        onSelect: () => {
          void ctrl.runAction(() => action.onExecute(row), 'screen')
        },
      })
    }
  }
  if (items.length > 0) items[0] = { ...items[0], section: 'Ações' }
  return items
}

function copyItems<TRow extends object>(
  ctrl: GridController<TRow>,
  api: MenuApi<TRow>,
  row: TRow | null,
  column: ResolvedColumn<TRow> | null,
): GridMenuActionItem[] {
  if (!ctrl.perms.canCopy) return []
  const allRows = ctrl.allRowsLoaded ? ctrl.sortedRows : ctrl.pageRows
  const allLabel = !ctrl.allRowsLoaded
    ? `Copiar página atual (${allRows.length})`
    : `Copiar todas as linhas filtradas (${allRows.length})`
  return [
    {
      id: 'copy-cell',
      section: 'Copiar',
      divider: true,
      label: 'Copiar célula',
      icon: <ContentCopy fontSize="small" />,
      shortcut: 'Ctrl+C',
      disabled: !row || !column || !column.copyable,
      onSelect: () => {
        if (row && column) api.copyCell(row, column)
      },
    },
    {
      id: 'copy-row',
      label: 'Copiar linha',
      disabled: !row,
      onSelect: () => {
        if (row) api.copyRows([row], false, 'Linha copiada.')
      },
    },
    {
      id: 'copy-selected',
      label: `Copiar selecionadas (${ctrl.selectedRows.length})`,
      shortcut: 'Ctrl+Shift+C',
      disabled: ctrl.selectedRows.length === 0,
      onSelect: () => {
        api.copyRows(ctrl.selectedRows, false, `${ctrl.selectedRows.length} linha(s) copiada(s).`)
      },
    },
    {
      id: 'copy-all',
      label: allLabel,
      disabled: allRows.length === 0,
      onSelect: () => {
        api.copyRows(allRows, true, `${allRows.length} linha(s) copiada(s) com cabeçalho.`)
      },
    },
  ]
}

function columnItems<TRow extends object>(
  ctrl: GridController<TRow>,
  api: MenuApi<TRow>,
  column: ResolvedColumn<TRow>,
  withSection: boolean,
): GridMenuActionItem[] {
  const filtered = ctrl.filteredColumnIds.has(column.id)
  const items: GridMenuActionItem[] = []
  if (ctrl.columnFiltersEnabled && !ctrl.props.onSearchFocusRequest) {
    items.push(
      {
        id: 'col-filter',
        label: `Filtrar "${column.header}"…`,
        icon: <FilterAlt fontSize="small" />,
        disabled: !column.filterable,
        onSelect: () => {
          api.openFilter(column.id, 'filter')
        },
      },
      {
        id: 'col-locate',
        label: 'Localizar nesta coluna…',
        icon: <Search fontSize="small" />,
        disabled: !column.filterable,
        onSelect: () => {
          api.openFilter(column.id, 'locate')
        },
      },
    )
  }
  if (ctrl.columnFiltersEnabled && (!ctrl.props.onSearchFocusRequest || filtered)) {
    items.push(
      {
        id: 'col-clear-filter',
        label: 'Limpar filtro desta coluna',
        icon: <FilterAltOff fontSize="small" />,
        disabled: !filtered,
        onSelect: () => {
          ctrl.clearFilter(column.id)
        },
      },
    )
  }
  if (ctrl.props.onSearchFocusRequest) {
    items.push({
      id: 'col-search',
      label: 'Pesquisar no grid',
      icon: <Search fontSize="small" />,
      shortcut: 'Ctrl+F',
      onSelect: api.focusSearch,
    })
  }
  if (column.def.aggregatable !== false) {
    items.push({
      id: 'col-summary',
      label: 'Sumário desta coluna…',
      icon: <Functions fontSize="small" />,
      onSelect: () => { api.openSummaries(column.id) },
    })
  }
  items.push({
    id: 'col-fit',
    label: 'Ajustar esta coluna',
    icon: <FitScreen fontSize="small" />,
    onSelect: () => {
      ctrl.autoFitColumn(column.id)
    },
  })
  if (withSection) {
    const first = items[0]
    items[0] = { ...first, section: `Coluna: ${column.header}`, divider: true }
  }
  return items
}

function gridItems<TRow extends object>(ctrl: GridController<TRow>, api: MenuApi<TRow>): GridMenuActionItem[] {
  const items: GridMenuActionItem[] = [
    {
      id: 'grid-fit-all',
      section: 'Grid',
      divider: true,
      label: 'Ajustar todas as colunas',
      icon: <FitScreen fontSize="small" />,
      onSelect: ctrl.autoFitAll,
    },
    {
      id: 'grid-columns',
      label: 'Mostrar/ocultar colunas…',
      icon: <ViewColumn fontSize="small" />,
      onSelect: api.openColumns,
    },
    {
      id: 'grid-density',
      label: ctrl.view.density === 'compact' ? 'Densidade confortável' : 'Densidade compacta',
      icon: ctrl.view.density === 'compact' ? <DensityMedium fontSize="small" /> : <DensitySmall fontSize="small" />,
      onSelect: ctrl.toggleDensity,
    },
    {
      id: 'grid-group-columns',
      label: 'Agrupar colunas…',
      icon: <Workspaces fontSize="small" />,
      onSelect: api.openGrouping,
    },
    {
      id: 'grid-wrap',
      label: 'Quebra de linha (autoaltura)',
      checked: ctrl.view.wrapCells,
      onSelect: () => {
        ctrl.dispatch({ type: 'wrap', wrapCells: !ctrl.view.wrapCells })
      },
    },
  ]
  if (ctrl.columnFiltersEnabled && (!ctrl.props.onSearchFocusRequest || ctrl.activeFilters.length > 0)) {
    items.push({
      id: 'grid-clear-filters',
      label: 'Limpar todos os filtros',
      icon: <FilterAltOff fontSize="small" />,
      disabled: ctrl.activeFilters.length === 0,
      onSelect: ctrl.clearAllFilters,
    })
  }
  if (ctrl.grouping) {
    items.push(
      {
        id: 'grid-expand-all',
        label: 'Expandir todos',
        icon: <UnfoldMore fontSize="small" />,
        onSelect: () => {
          ctrl.setAllGroupsExpanded(true)
        },
      },
      {
        id: 'grid-collapse-all',
        label: 'Recolher todos',
        icon: <UnfoldLess fontSize="small" />,
        onSelect: () => {
          ctrl.setAllGroupsExpanded(false)
        },
      },
    )
  }
  items.push({ id: 'grid-summaries', label: 'Configurar sumários…', icon: <Functions fontSize="small" />, onSelect: () => { api.openSummaries() } })
  if (ctrl.perms.canExport) {
    items.push({ id: 'grid-export', label: 'Exportar…', icon: <FileDownload fontSize="small" />, onSelect: api.openExport })
  }
  items.push({ id: 'grid-help', label: 'Ajuda do grid', icon: <HelpOutlined fontSize="small" />, onSelect: api.openHelp })
  if (ctrl.columnFiltersEnabled && !ctrl.props.onSearchFocusRequest) {
    ctrl.allowedFilterModes.forEach((mode, i) => {
      items.push({
        id: `filter-mode-${mode}`,
        section: i === 0 ? 'Filtro rápido ao digitar' : undefined,
        divider: i === 0,
        label: FILTER_MODE_LABELS[mode],
        checked: ctrl.view.filterMode === mode,
        onSelect: () => {
          ctrl.setFilterMode(mode)
        },
      })
    })
  }
  const layout: GridMenuActionItem[] = [
    {
      id: 'layout-reset',
      section: 'Layout',
      divider: true,
      label: 'Restaurar layout padrão',
      icon: <RestartAlt fontSize="small" />,
      onSelect: ctrl.restoreDefaultLayout,
    },
  ]
  if (ctrl.props.preferences && !ctrl.prefs.autoSave) {
    layout.push({ id: 'layout-save', label: 'Salvar visão atual', icon: <Save fontSize="small" />, onSelect: ctrl.prefs.saveNow })
  }
  if (ctrl.props.preferences) {
    layout.push({
      id: 'layout-clear',
      label: 'Limpar preferências pessoais…',
      onSelect: api.requestClearPreferences,
    })
  }
  return [...items, ...layout]
}

export function buildContextMenuItems<TRow extends object>(
  ctrl: GridController<TRow>,
  api: MenuApi<TRow>,
  row: TRow | null,
  column: ResolvedColumn<TRow> | null,
  records?: readonly GridMenuActionItem[],
): GridMenuItem[] {
  const actions = records ? records.map((item, index) => index ? item : { ...item, section: 'Ações' }) : actionItems(ctrl, row)
  const tools: GridMenuActionItem[] = [
    ...copyItems(ctrl, api, row, column),
    ...(column ? columnItems(ctrl, api, column, true) : []),
    ...buildMoreMenuItems(ctrl, api),
  ]
  // O catálogo configurado define a estrutura, mesmo com linha removida,
  // opções ocultas ou permissões alteradas enquanto o popup está aberto.
  const { contextActions, rowActions, getRowActions, onAdd, onEdit, onDelete } = ctrl.props
  const hasScreenActions = contextActions !== undefined
    ? contextActions.length > 0
    : (rowActions?.length ?? 0) > 0 || Boolean(getRowActions || onAdd || onEdit || onDelete || actions.length)
  if (!hasScreenActions) return [...actions, ...tools]
  return [...actions, {
    id: 'grid-options',
    label: 'Opções da grid',
    icon: <SettingsOutlined fontSize="small" />,
    divider: actions.length > 0,
    children: tools,
  }]
}

export function buildMoreMenuItems<TRow extends object>(
  ctrl: GridController<TRow>,
  api: MenuApi<TRow>,
): GridMenuActionItem[] {
  const items = gridItems(ctrl, api)
  const hasTotals = ctrl.visibleColumns.some((v) => ctrl.getAggregate(v.column) !== 'none')
  if (hasTotals && ctrl.allRowsLoaded) {
    const scopes: GridTotalsScope[] = ['filtered', 'page', 'selected']
    scopes.forEach((scope, i) => {
      items.push({
        id: `totals-${scope}`,
        section: i === 0 ? 'Totais' : undefined,
        divider: i === 0,
        label: TOTALS_LABELS[scope],
        checked: ctrl.view.totalsScope === scope,
        onSelect: () => {
          ctrl.dispatch({ type: 'totals-scope', scope })
        },
      })
    })
  }
  if (ctrl.view.groupBy.length > 0) {
    items.push({
      id: 'group-clear',
      divider: true,
      label: 'Remover agrupamento',
      icon: <Workspaces fontSize="small" />,
      onSelect: () => {
        ctrl.dispatch({ type: 'group-by', groupBy: [] })
      },
    })
  }
  return items
}

export function buildColumnMenuItems<TRow extends object>(
  ctrl: GridController<TRow>,
  api: MenuApi<TRow>,
  column: ResolvedColumn<TRow>,
): GridMenuActionItem[] {
  const sort = ctrl.sorting.find((s) => s.columnId === column.id)
  const state = ctrl.columnStates.find((c) => c.id === column.id)
  const orderIndex = ctrl.orderedStates.findIndex((c) => c.id === column.id)
  const items: GridMenuActionItem[] = [
    {
      id: 'sort-asc',
      label: 'Ordenar crescente',
      icon: <ArrowUpward fontSize="small" />,
      disabled: !column.sortable,
      checked: sort?.direction === 'asc' ? true : undefined,
      onSelect: () => {
        ctrl.setSorting([{ columnId: column.id, direction: 'asc' }])
      },
    },
    {
      id: 'sort-desc',
      label: 'Ordenar decrescente',
      icon: <ArrowDownward fontSize="small" />,
      disabled: !column.sortable,
      checked: sort?.direction === 'desc' ? true : undefined,
      onSelect: () => {
        ctrl.setSorting([{ columnId: column.id, direction: 'desc' }])
      },
    },
    {
      id: 'sort-clear',
      label: 'Remover ordenação',
      disabled: !sort,
      onSelect: () => {
        ctrl.setSorting(ctrl.sorting.filter((s) => s.columnId !== column.id))
      },
    },
    ...columnItems(ctrl, api, column, false).map((item, i) => (i === 0 ? { ...item, divider: true } : item)),
  ]
  const canGroupColumn = ctrl.groupingEnabled && ctrl.groupingColumns.some((item) => item.id === column.id && item.groupable)
  if (canGroupColumn) {
    const grouped = ctrl.view.groupBy.includes(column.id)
    items.push({
      id: 'col-group',
      divider: true,
      label: grouped ? 'Remover agrupamento desta coluna' : 'Agrupar por esta coluna',
      icon: <Workspaces fontSize="small" />,
      onSelect: () => {
        if (grouped) ctrl.ungroupColumn(column.id)
        else ctrl.groupByColumn(column.id)
      },
    })
  }
  items.push(
    {
      id: 'col-pin',
      divider: !canGroupColumn,
      label: state?.pinned ? 'Desafixar coluna' : 'Fixar à esquerda',
      icon: <PushPin fontSize="small" />,
      onSelect: () => {
        ctrl.pinColumn(column.id, state?.pinned ? null : 'left')
      },
    },
    {
      id: 'col-move-left',
      label: 'Mover para a esquerda',
      icon: <SwapHoriz fontSize="small" />,
      disabled: !column.reorderable || orderIndex <= 0,
      onSelect: () => {
        ctrl.moveColumn(column.id, -1)
      },
    },
    {
      id: 'col-move-right',
      label: 'Mover para a direita',
      disabled: !column.reorderable || orderIndex >= ctrl.orderedStates.length - 1,
      onSelect: () => {
        ctrl.moveColumn(column.id, 1)
      },
    },
    {
      id: 'col-hide',
      label: 'Ocultar coluna',
      icon: <VisibilityOff fontSize="small" />,
      disabled: !column.hideable,
      onSelect: () => {
        ctrl.setColumnVisible(column.id, false)
      },
    },
  )
  return items
}
