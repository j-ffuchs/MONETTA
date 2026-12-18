import React from 'react'
import { Alert, Button } from '@mui/material'
import { apresentarErro } from '../gridError'

export function AppError({ message, error, onRetry }: {
  title: string
  message: string
  error?: unknown
  onRetry?: () => void
}) {
  return (
    <Alert severity="error" action={onRetry && <Button color="inherit" onClick={onRetry}>Tentar novamente</Button>}>
      {apresentarErro(error, message).mensagem}
    </Alert>
  )
}
