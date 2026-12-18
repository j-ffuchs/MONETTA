import React from 'react'
import {
  Add,
  Cancel,
  CloudDone,
  CloudOff,
  DensityMedium,
  DensitySmall,
  FileDownload,
  FilterAltOff,
  FitScreen,
  HelpOutlined,
  MoreHoriz,
  MoreVert,
  Refresh,
  ViewColumn,
  WrapText,
  Workspaces,
} from '@mui/icons-material'
import { Box, Button, Chip, IconButton, Stack, Tooltip, Typography } from '@mui/material'
import { type ReactNode } from 'react'
import { type GridSaveStatus } from '../hooks/useGridPreferences'
import { type GridDensity } from '../types'
import { MonettaButton } from '../../../../ui/MonettaButton'
import { type RecordMenuAction } from '../hooks/useGridRecordActions'

export interface ToolbarFilterChip {
  key: string
  label: string
  onDelete?: () => void
}

interface GridToolbarProps {
  slot?: ReactNode
  slotBeforeRefresh?: boolean
  records?: readonly RecordMenuAction[]
  hasRecordOptions?: boolean
  recordOptionsOpen?: boolean
  onRecordOptions?: (anchor: HTMLElement) => void
  recordBusy?: boolean
  editWithF2?: boolean
  onAdd?: () => void
  onOpenActions?: (anchor: HTMLElement) => void
  actionsMenuOpen?: boolean
  onRefresh?: () => void
  disabled: boolean
  filterChips: readonly ToolbarFilterChip[]
  onClearFilters: () => void
  onFitColumns: () => void
  onOpenColumns: (anchor: HTMLElement) => void
  onOpenGrouping: () => void
  groupingActive: boolean
  density: GridDensity
  onToggleDensity: () => void
  wrapCells: boolean
  onToggleWrap: () => void
  onOpenExport?: () => void
  onOpenHelp: () => void
  onOpenMore: (anchor: HTMLElement) => void
  moreOpen: boolean
  saveStatus: GridSaveStatus | null
}

const SAVE_TEXT: Readonly<Record<GridSaveStatus, string>> = {
  idle: '',
  saving: 'Salvando visão…',
  saved: 'Visão salva',
  error: 'Falha ao salvar visão',
}

export function GridToolbar(props: GridToolbarProps) {
  const { saveStatus } = props
  const records = props.records
  const refresh = records?.find(action => action.id === 'refresh')
  const refreshClick = refresh?.onSelect ?? props.onRefresh
  const refreshShortcut = records ? refresh?.shortcut : 'F5'
  const refreshHint = refresh?.disabledReason ?? (refreshShortcut ? `Atualizar (${refreshShortcut})` : 'Atualizar')
  const primary = records?.filter(action => ['add', 'edit', 'delete'].includes(action.id))
  const direct = records?.filter(action => action.toolbar && !['add', 'edit', 'delete', 'refresh'].includes(action.id))
  const recordButton = (action: RecordMenuAction) => {
    const preset = action.id === 'add' || action.id === 'edit' || action.id === 'delete' ? action.id : 'custom'
    const shortcut = action.id === 'edit' && props.editWithF2 ? 'Enter F2' : action.shortcut
    return <MonettaButton key={action.id} action={preset} size="small" label={action.label}
      disabled={action.disabled} disabledReason={action.disabledReason} startIcon={action.icon}
      variant={action.id === 'add' ? 'contained' : 'outlined'} onClick={action.onSelect}
      aria-keyshortcuts={shortcut?.replaceAll('Ctrl+', 'Control+')}
      tooltip={shortcut ? `${action.label} (${shortcut.replace('Enter F2', 'Enter ou F2')})` : action.label}
      sx={{ maxWidth: '100%', whiteSpace: 'normal' }} />
  }
  return (
    <Box
      role="toolbar"
      aria-label="Ferramentas do grid"
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 1,
        px: 2,
        py: 2,
        minHeight: 40,
        borderBottom: 1,
        borderColor: 'divider',
        minWidth: 0,
      }}
    >
      {props.slotBeforeRefresh && props.slot}
      {refreshClick && <Tooltip title={refreshHint} describeChild>
        <Box component="span" sx={{ display: 'inline-flex' }} tabIndex={refresh?.disabledReason ? 0 : undefined}
          aria-label={refresh?.disabledReason}>
          <IconButton size="small" aria-label="Atualizar lista" aria-keyshortcuts={refreshShortcut}
            onClick={refreshClick} disabled={refresh?.disabled ?? props.disabled}>
            <Refresh fontSize="small" />
          </IconButton>
        </Box>
      </Tooltip>}
      {records && !props.slotBeforeRefresh && props.slot}
      {!records && (props.onOpenActions ? (
        <Tooltip title="Ações da lista">
          <IconButton
            size="small"
            aria-label="Ações da lista"
            aria-haspopup="menu"
            aria-expanded={props.actionsMenuOpen ?? false}
            disabled={props.disabled}
            onClick={(e) => { props.onOpenActions?.(e.currentTarget) }}
          >
            <MoreVert fontSize="small" />
          </IconButton>
        </Tooltip>
      ) : props.onAdd && (
        <Button size="small" variant="contained" startIcon={<Add />} onClick={props.onAdd} disabled={props.disabled}>
          Incluir
        </Button>
      ))}
      {!records && !props.slotBeforeRefresh && props.slot}
      {props.filterChips.length > 0 && <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', gap: 0.5, minWidth: 0 }}>
        {props.filterChips.map((chip) => (
          <Chip
            key={chip.key}
            size="small"
            color="primary"
            variant="outlined"
            label={chip.label}
            onDelete={chip.onDelete}
            deleteIcon={<Cancel aria-label={`Remover filtro ${chip.label}`} aria-hidden={false} />}
          />
        ))}
        {(records ? props.filterChips.some(chip => chip.onDelete) : props.filterChips.length > 1) && (
          <Button size="small" startIcon={<FilterAltOff />} onClick={props.onClearFilters}>
            Limpar filtros
          </Button>
        )}
      </Stack>}
      {primary?.map(recordButton)}
      {Boolean(direct?.length) && <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1,
        '@container monetta-grid (max-width: 880px)': { display: 'none' } }}>
        {direct?.map(recordButton)}
      </Box>}
      {props.hasRecordOptions && <Tooltip title="Mais ações">
        <IconButton size="small" aria-label="Mais ações" aria-haspopup="menu" aria-expanded={props.recordOptionsOpen}
          onClick={event => props.onRecordOptions?.(event.currentTarget)}>
          <MoreHoriz fontSize="small" />
        </IconButton>
      </Tooltip>}
      {props.recordBusy && <Typography role="status" variant="caption">Processando…</Typography>}
      {saveStatus && saveStatus !== 'idle' && (
        <Typography
          variant="caption"
          role="status"
          color={saveStatus === 'error' ? 'error' : 'text.secondary'}
          sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
        >
          {saveStatus === 'error' ? <CloudOff sx={{ fontSize: 14 }} /> : <CloudDone sx={{ fontSize: 14 }} />}
          {SAVE_TEXT[saveStatus]}
        </Typography>
      )}
      <Stack direction="row" alignItems="center" gap={1} sx={{ ml: 'auto', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
        {!records && <Tooltip title="Quebra de linha nas células">
          <IconButton
            size="small"
            aria-label="Quebra de linha"
            aria-pressed={props.wrapCells}
            color={props.wrapCells ? 'primary' : 'default'}
            onClick={props.onToggleWrap}
          >
            <WrapText fontSize="small" />
          </IconButton>
        </Tooltip>}
        {props.onOpenExport && (
          <Tooltip title="Exportar">
            <IconButton size="small" aria-label="Exportar" onClick={props.onOpenExport}>
              <FileDownload fontSize="small" />
            </IconButton>
          </Tooltip>
        )}
        {!records && <Tooltip title="Ajuda do grid">
          <IconButton size="small" aria-label="Ajuda do grid" onClick={props.onOpenHelp}>
            <HelpOutlined fontSize="small" />
          </IconButton>
        </Tooltip>}
        <Stack role="group" aria-label="Layout do grid" direction="row" alignItems="center" gap={1}>
          <Tooltip title="Ajustar todas as colunas">
            <IconButton size="small" aria-label="Ajustar todas as colunas" onClick={props.onFitColumns}>
              <FitScreen fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title="Mostrar/ocultar colunas">
            <IconButton size="small" aria-label="Mostrar/ocultar colunas"
              onClick={event => props.onOpenColumns(event.currentTarget)}>
              <ViewColumn fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title="Agrupar colunas…">
            <IconButton size="small" aria-label="Agrupar colunas…" aria-haspopup="dialog"
              color={props.groupingActive ? 'primary' : 'default'} onClick={props.onOpenGrouping}>
              <Workspaces fontSize="small" />
            </IconButton>
          </Tooltip>
          <Tooltip title={props.density === 'compact' ? 'Densidade confortável' : 'Densidade compacta'}>
            <IconButton size="small" aria-label="Alternar densidade" aria-pressed={props.density === 'compact'}
              onClick={props.onToggleDensity}>
              {props.density === 'compact' ? <DensityMedium fontSize="small" /> : <DensitySmall fontSize="small" />}
            </IconButton>
          </Tooltip>
          <Tooltip title="Mais opções do grid">
            <IconButton size="small" aria-label="Mais opções do grid" aria-haspopup="menu" aria-expanded={props.moreOpen}
              onClick={event => props.onOpenMore(event.currentTarget)}>
              <MoreVert fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
      </Stack>
    </Box>
  )
}
