import React from 'react';
import {Add, ArrowBack, CancelOutlined, Check, Close, DeleteOutline, Download, EditOutlined,
  FileDownloadOutlined, PaidOutlined, PrintOutlined, Redo, SaveOutlined, SwapHoriz, Undo, VisibilityOutlined, WarningAmber} from '@mui/icons-material';
import {Button, Tooltip} from '@mui/material';

const presets = {
  close: ['Fechar', Close, 'neutral'],
  back: ['Voltar', ArrowBack, 'neutral'],
  cancel: ['Cancelar', CancelOutlined, 'neutral'],
  save: ['Salvar', SaveOutlined, 'primary', 'Salvando…'],
  saveAndNew: ['Salvar e incluir outro', Add, 'primary', 'Salvando…', 'outlined'],
  add: ['Incluir', Add, 'primary'],
  edit: ['Alterar', EditOutlined, 'primary'],
  delete: ['Excluir', DeleteOutline, 'error', 'Excluindo registro…'],
  confirm: ['Confirmar', Check, 'success', 'Confirmando…'],
  pay: ['Confirmar pagamento', PaidOutlined, 'success', 'Registrando pagamento…'],
  receive: ['Confirmar recebimento', PaidOutlined, 'success', 'Registrando recebimento…'],
  transfer: ['Confirmar transferência', SwapHoriz, 'primary', 'Realizando transferência…'],
  attention: ['Confirmar', WarningAmber, 'warning'],
  reverse: ['Estornar', Undo, 'warning', 'Estornando movimentação…'],
  cancelOperation: ['Cancelar lançamento', CancelOutlined, 'error', 'Cancelando lançamento…'],
  print: ['Imprimir', PrintOutlined, 'primary', null, 'outlined'],
  export: ['Exportar', FileDownloadOutlined, 'primary', null, 'outlined'],
  download: ['Baixar', Download, 'primary', null, 'outlined'],
  view: ['Consultar', VisibilityOutlined, 'primary', 'Carregando…', 'outlined'],
  next: ['Continuar', Redo, 'primary'],
  custom: ['', null, 'primary', null, 'outlined'],
};

/** @typedef {keyof typeof presets} Action */
/** @typedef {Omit<import('@mui/material').ButtonProps, 'action'> & { action?: Action, label?: string, loadingLabel?: string, tooltip?: string, disabledReason?: string }} ActionButtonProps */

/** @param {ActionButtonProps} props */
export function MonettaButton({action='custom', label, children, loading=false, loadingLabel, tooltip, disabledReason,
  disabled=false, color, variant, startIcon, ...props}) {
  const [defaultLabel, Icon, tone, progress, style] = presets[action];
  const text = children ?? label ?? defaultLabel;
  const hint = (disabled && disabledReason) || tooltip;
  const button = <Button {...props} type={props.type ?? 'button'} disabled={disabled}
    data-monetta-button=''
    loading={loading} loadingPosition="start" aria-busy={loading || undefined}
    variant={variant ?? style ?? 'contained'} color={color ?? (tone === 'neutral' ? 'inherit' : tone)}
    data-monetta-exit={tone === 'neutral' || undefined}
    startIcon={startIcon ?? (Icon && <Icon/>)}>
    {loading ? loadingLabel ?? progress ?? 'Processando…' : text}
  </Button>;
  return hint ? <Tooltip title={hint}><span tabIndex={disabled && disabledReason ? 0 : undefined}
    aria-label={disabled && disabledReason ? disabledReason : undefined}>{button}</span></Tooltip> : button;
}



