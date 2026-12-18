import React,{useId} from 'react';
import {CheckCircleOutline, ErrorOutline, WarningAmber} from '@mui/icons-material';
import {Alert, Dialog, DialogContent, DialogTitle, Stack} from '@mui/material';
import {MonettaActionBar} from './MonettaActionBar.jsx';
import {useMonettaActionState} from './useMonettaActionState.js';

import {useEditorProtection} from './editorProtection.js';

const tones={
  confirmation: {action:'confirm', icon:CheckCircleOutline, color:'success.main'},
  attention: {action:'attention', icon:WarningAmber, color:'warning.main'},
  danger: {action:'delete', icon:ErrorOutline, color:'error.main'},
};

export function MonettaConfirmDialog({title, children, message=null, info=null, onCancel, onConfirm, label='Confirmar',
  cancelLabel='Cancelar', busy=false, error='', destructive=false, open=true, action=undefined, confirmDisabled=false,
  variant=destructive?'danger':'confirmation', onKeyDown=/** @type {import('react').KeyboardEventHandler | undefined} */ (undefined)}){
  const {busy:running,begin,end}=useMonettaActionState();
  const titleId=useId(), descriptionId=useId();
  const [failure,setFailure]=React.useState('');
  const blocked=busy||running;
  useEditorProtection({busy:open&&blocked});
  const {icon:Icon,action:defaultAction,color}=tones[variant];
  async function confirm(){
    if(blocked||confirmDisabled||!begin())return;
    setFailure('');
    try{await onConfirm();}catch(ex){setFailure(ex.message);}finally{end();}
  }
  return <Dialog open={open} onClose={blocked?undefined:onCancel} onKeyDown={onKeyDown}
    aria-labelledby={titleId} aria-describedby={descriptionId} fullWidth maxWidth="xs">
    <DialogTitle id={titleId}><Stack direction="row" gap={2} alignItems="center">
      <Icon sx={{color}}/>{title}
    </Stack></DialogTitle>
    <DialogContent id={descriptionId}>{message}{children}{info}
      {(error||failure)&&<Alert severity="error" sx={{mt:2}}>{error||failure}</Alert>}
    </DialogContent>
    <MonettaActionBar busy={blocked} actions={[
      {action:action??defaultAction,label,onClick:confirm,loading:blocked,disabled:confirmDisabled},
      {action:'cancel',label:cancelLabel,onClick:onCancel,autoFocus:true},
    ]}/>
  </Dialog>;
}


