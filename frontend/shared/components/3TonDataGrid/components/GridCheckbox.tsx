import React from 'react'
import { Box, Checkbox, Tooltip } from '@mui/material'

export interface GridCheckboxProps {
  checked: boolean
  indeterminate?: boolean
  disabled?: boolean
  label: string
  tooltip?: string
  onChange: (checked: boolean) => void
  tabIndex?: number
}

export function GridCheckbox({ checked, indeterminate, disabled, label, tooltip, onChange, tabIndex }: GridCheckboxProps) {
  const checkbox = (
    <Checkbox
      size="small"
      checked={checked}
      indeterminate={indeterminate}
      disabled={disabled}
      tabIndex={tabIndex}
      onChange={(event) => onChange(event.target.checked)}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if ([' ', 'Enter', 'Insert', 'Delete'].includes(event.key)) event.stopPropagation()
      }}
      onDragStart={(event) => { event.preventDefault(); event.stopPropagation() }}
      slotProps={{ input: {
        'aria-label': label,
        'aria-checked': indeterminate ? 'mixed' : checked,
        ref: (element: HTMLInputElement | null) => { if (element) element.indeterminate = Boolean(indeterminate) },
      } }}
      sx={{ p: 0.25, '&.Mui-focusVisible, &:focus-within': { outline: '2px solid', outlineColor: 'primary.main' } }}
    />
  )
  return tooltip ? (
    <Tooltip title={tooltip} describeChild>
      <Box component="span" sx={{ display: 'inline-flex', flexShrink: 0 }}>{checkbox}</Box>
    </Tooltip>
  ) : checkbox
}
