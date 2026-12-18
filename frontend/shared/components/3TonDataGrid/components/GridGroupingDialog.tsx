import { MonettaActionBar } from '../../../../ui/MonettaActionBar.jsx'
import React from 'react'
import { useId, useState } from 'react'
import { Alert, Box, Checkbox, Dialog, DialogContent, DialogTitle, FormControlLabel, Stack, TextField, Typography } from '@mui/material'
import { normalizeText } from '../utils/filtering'

export interface GridGroupingColumn { id: string; header: string }
interface GridGroupingDialogProps {
  columns: readonly GridGroupingColumn[]
  groupBy: readonly string[]
  unavailableReason: string | null
  blocked: boolean
  pending: boolean
  progress?: { loaded: number; total: number }
  errorMessage: string | null
  onToggle: (columnId: string) => void
  onClear: () => void
  onExpandAll: () => void
  onCollapseAll: () => void
  onCancelLoading: () => void
  onRetry: () => void
  onClose: () => void
}

/** Configuração compartilhada; não busca dados nem executa ações da tela. */
export function GridGroupingDialog(props: GridGroupingDialogProps) {
  const id = useId()
  const [filter, setFilter] = useState('')
  const term = normalizeText(filter.trim())
  const columns = props.columns.filter((column) => normalizeText(column.header).includes(term))
  const unavailable = props.unavailableReason !== null
  const canExpand = !unavailable && !props.blocked && !props.pending && !props.errorMessage && props.groupBy.length > 0
  return <Dialog open fullWidth maxWidth="sm" aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
    onClose={(_event, reason) => { if (reason !== 'escapeKeyDown') props.onClose() }}
    onKeyDown={(event) => {
      if (event.key === 'F1' || event.nativeEvent.isComposing) return
      if (event.key === 'F5') { event.preventDefault(); event.stopPropagation(); return }
      if (event.key !== 'Escape' || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      event.preventDefault(); event.stopPropagation()
      if (!event.repeat) props.onClose()
    }}>
    <DialogTitle id={`${id}-title`}>Agrupar colunas</DialogTitle>
    <DialogContent dividers>
      <Stack spacing={1.5}>
        <Typography id={`${id}-description`} variant="body2" color="text.secondary">
          Marque as colunas para agrupar os registros. A última escolhida será o primeiro nível.
        </Typography>
        {props.unavailableReason && <Alert severity="info">{props.unavailableReason}</Alert>}
        {props.pending && <Alert severity="info">{props.progress
          ? `Carregando todo o resultado para agrupar: ${props.progress.loaded} de ${props.progress.total}.`
          : 'Carregando todo o resultado para agrupar…'}</Alert>}
        {props.errorMessage && <Alert severity="warning">{props.errorMessage}</Alert>}
        {props.blocked && !props.pending && !props.errorMessage && !unavailable
          && <Alert severity="info">Aguarde a consulta ou operação em andamento antes de alterar o agrupamento.</Alert>}
        <TextField label="Filtrar colunas" size="small" autoFocus fullWidth value={filter}
          onChange={(event) => { setFilter(event.target.value) }} />
        <Box sx={{ display: 'flex', flexDirection: 'column' }}>
          {columns.map((column) => {
            const level = props.groupBy.indexOf(column.id)
            return <FormControlLabel key={column.id}
              control={<Checkbox size="small" checked={level >= 0}
                disabled={unavailable || props.blocked || props.pending || props.errorMessage !== null && level < 0}
                slotProps={{ input: { 'aria-label': column.header } }} onChange={() => { props.onToggle(column.id) }} />}
              label={<Typography component="span" variant="body2">{column.header}
                {level >= 0 && <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 1 }}>{level + 1}º nível</Typography>}
              </Typography>} />
          })}
          {columns.length === 0 && <Typography variant="body2" color="text.secondary">Nenhuma coluna encontrada.</Typography>}
        </Box>
      </Stack>
    </DialogContent>
    <MonettaActionBar actions={[
      { action: 'custom', label: 'Limpar Agrupamento', disabled: props.blocked || props.groupBy.length === 0, onClick: props.onClear },
      { action: 'custom', label: 'Expandir todos', disabled: !canExpand, onClick: props.onExpandAll },
      { action: 'custom', label: 'Recolher todos', disabled: !canExpand, onClick: props.onCollapseAll },
      props.pending && { action: 'custom', label: 'Cancelar carregamento', onClick: props.onCancelLoading },
      !props.pending && Boolean(props.errorMessage) && !unavailable && { action: 'custom', label: 'Tentar novamente', disabled: props.blocked, onClick: props.onRetry },
      { action: 'close', onClick: props.onClose },
    ]} />
  </Dialog>
}

