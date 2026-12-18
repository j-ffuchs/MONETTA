import React from 'react'
import { useId, useState } from 'react'
import { Box, Button, TextField, Typography } from '@mui/material'

interface PageJumpProps {
  page: number
  pageSize: number
  total: number
  disabled: boolean
  onPageChange: (page: number) => void
}

/** Rascunho local: digitar não deve disparar consultas nem submeter o formulário da tela. */
export function PageJump({ page, pageSize, total, disabled, onPageChange }: PageJumpProps) {
  const id = useId()
  const context = `${page}:${pageSize}:${total}`
  const [draft, setDraft] = useState({ context, value: String(page), invalid: false })
  if (draft.context !== context) {
    setDraft({ context, value: String(page), invalid: false })
  }

  const pageCount = pageSize > 0 ? Math.ceil(Math.max(0, total) / pageSize) : 0
  const unavailable = disabled || pageCount <= 1
  const navigate = () => {
    if (unavailable) return
    const value = draft.value.trim()
    const target = Number(value)
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(target) || target < 1 || target > pageCount) {
      setDraft({ context, value: draft.value, invalid: true })
      return
    }
    setDraft({ context, value: String(target), invalid: false })
    if (target !== page) onPageChange(target)
  }

  return (
    <Box role="group" aria-label="Navegação direta por página" sx={{ px: 1.5, py: 0.75 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Typography component="label" htmlFor={id} variant="caption" color="text.secondary">
          Página
        </Typography>
        <TextField
          id={id}
          value={draft.value}
          disabled={unavailable}
          error={draft.invalid}
          size="small"
          onChange={(event) => {
            setDraft({ context, value: event.target.value, invalid: false })
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              event.stopPropagation()
              navigate()
            } else if (event.key === 'Escape' && (draft.value !== String(page) || draft.invalid)) {
              event.preventDefault()
              event.stopPropagation()
              setDraft({ context, value: String(page), invalid: false })
            }
          }}
          slotProps={{
            htmlInput: {
              inputMode: 'numeric',
              'aria-label': 'Página de destino',
              'aria-describedby': `${id}-total${draft.invalid ? ` ${id}-erro` : ''}`,
            },
          }}
          sx={{ width: 76, '& input': { py: 0.75, px: 1, textAlign: 'center' } }}
        />
        <Typography
          id={`${id}-total`}
          variant="caption"
          color="text.secondary"
          sx={{ whiteSpace: 'nowrap' }}
        >
          de {pageCount}
        </Typography>
        <Button
          type="button"
          variant="outlined"
          disabled={unavailable}
          onClick={navigate}
          aria-label="Ir para a página informada"
        >
          Ir
        </Button>
      </Box>
      {draft.invalid && (
        <Typography
          id={`${id}-erro`}
          role="alert"
          variant="caption"
          color="error.main"
          component="p"
          sx={{ mt: 0.5 }}
        >
          Informe uma página de 1 a {pageCount}.
        </Typography>
      )}
    </Box>
  )
}
