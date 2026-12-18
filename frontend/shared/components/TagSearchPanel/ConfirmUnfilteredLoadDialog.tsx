import React from 'react'
import { ConfirmDialog } from '../3TonDataGrid/ConfirmGridDialog'

interface ConfirmUnfilteredLoadDialogProps {
  open: boolean
  scope?: 'column' | 'search'
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmUnfilteredLoadDialog({ scope = 'column', ...props }: ConfirmUnfilteredLoadDialogProps) {
  return (
    <ConfirmDialog
      {...props}
      title={scope === 'search' ? 'Carregar sem filtros?' : 'Carregar sem filtro de coluna?'}
      description="A consulta pode retornar um volume grande de registros."
      confirmLabel="Sim"
      cancelLabel="Não"
      onConfirm={() => { if (props.open) props.onConfirm() }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && (event.repeat || event.nativeEvent.isComposing)) event.preventDefault()
        if (event.key === 'Enter' || event.key === 'Escape') event.stopPropagation()
      }}
    />
  )
}
