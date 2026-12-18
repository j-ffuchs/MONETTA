import React from 'react'
import { Box, CircularProgress, Paper, Skeleton, Typography } from '@mui/material'

interface GridLoadingIndicatorProps {
  id: string
  compact: boolean
  message: string
}

export function GridLoadingIndicator({ id, compact, message }: GridLoadingIndicatorProps) {
  return (
    <Box
      sx={{
        position: 'absolute', inset: 0, zIndex: 4, pointerEvents: 'none',
        display: 'grid', p: compact ? 2.5 : 1.5, placeItems: compact ? 'end' : 'center',
      }}
    >
      <Paper
        id={id}
        role="status"
        variant="outlined"
        sx={{
          width: compact ? 'fit-content' : '100%', maxWidth: compact ? '100%' : 300, minWidth: 0,
          bgcolor: 'background.paper', borderColor: 'divider',
          borderRadius: compact ? 8 : 2, boxShadow: compact ? 2 : 4,
          px: compact ? 1.5 : 2, py: compact ? 0.75 : 1.75,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
          <CircularProgress
            aria-label="Carregando registros"
            disableShrink
            enableTrackSlot
            size={compact ? 16 : 22}
            thickness={4}
            sx={{
              flexShrink: 0,
              '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
            }}
          />
          <Typography variant={compact ? 'caption' : 'body2'} sx={{ fontWeight: 600 }}>
            {message}
          </Typography>
        </Box>
        {!compact && (
          <Box aria-hidden="true" sx={{
            mt: 1.5, pt: 1.25, borderTop: 1, borderColor: 'divider',
            display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) repeat(2, minmax(0, 1fr))', gap: 1,
          }}>
            {[0, 1, 2, 3, 4, 5].map((cell) => (
              <Skeleton key={cell} variant="rounded" animation={false} height={8} width={cell < 3 ? '100%' : '75%'} />
            ))}
          </Box>
        )}
      </Paper>
    </Box>
  )
}
