import React, { type KeyboardEventHandler } from 'react'
import { ConfirmDialog as MonettaConfirmDialog } from '../../../ui/Page.jsx'

interface Props {
  open: boolean
  title: string
  description: string
  confirmLabel: string
  confirmDisabled?: boolean
  cancelLabel?: string
  loading?: boolean
  onConfirm: () => void
  onCancel: () => void
  onKeyDown?: KeyboardEventHandler
}

export function ConfirmDialog({ description, confirmLabel, loading, ...props }: Props) {
  return <MonettaConfirmDialog {...props} label={confirmLabel} busy={loading}>{description}</MonettaConfirmDialog>
}
