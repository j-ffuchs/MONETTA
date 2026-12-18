import React, {useId,useRef} from 'react';
import {Close} from '@mui/icons-material';
import {Alert, Box, Dialog, DialogContent, DialogTitle, IconButton, Stack, Typography, useMediaQuery} from '@mui/material';

import {MonettaActionBar} from './MonettaActionBar.jsx';
import {MonettaConfirmDialog} from './MonettaConfirmDialog.jsx';
import {DiscardChangesDialog,useMonettaDirtyState} from './useMonettaDirtyState.jsx';

export {MonettaConfirmDialog as ConfirmDialog};

export function Page({title, actions, children, spacing=4}) {
  return <Stack spacing={spacing} sx={{flex:1,minHeight:0,minWidth:0,'@media (max-height: 620px)':{minHeight:'min-content'}}}>
    <Stack direction={{xs:'column',sm:'row'}} gap={3} alignItems={{sm:'center'}} flexWrap="wrap">
      <Typography variant="h1">{title}</Typography>
      {actions && <Stack direction="row" gap={2} flexWrap="wrap" sx={{minWidth:0,maxWidth:'100%',ml:{sm:'auto'}}}>{actions}</Stack>}
    </Stack>
    {children}
  </Stack>;
}
export function FormRow({children,columns=2}) {
  return <Box sx={{display:'grid',gap:3,minWidth:0,gridTemplateColumns:{
    xs:'minmax(0,1fr)',sm:'repeat('+columns+',minmax(0,1fr))'
  },'& > *':{minWidth:0}}}>{children}</Box>;
}
export function Feedback({error, notice, clear}) {
  return <>{error && <Alert severity="error">{error}</Alert>}{notice && <Alert severity="success" onClose={clear}>{notice}</Alert>}</>;
}
export function DeleteDialog({record,description,...props}){
  return <MonettaConfirmDialog {...props} title="Excluir definitivamente?" label="Excluir definitivamente" destructive>
    <Stack gap={2}>
      <Typography fontWeight={700}>{record}</Typography>
      <Typography>{description} A exclusão é definitiva.</Typography>
    </Stack>
  </MonettaConfirmDialog>;
}
export function RecordDialog({title, onClose, busy=false, dirty=false, maxWidth='sm', showClose=false,
  actions, info, shortcuts=false, children}) {
  const compact=useMediaQuery(theme=>theme.breakpoints.down('sm'));
  const titleId=useId(),formId=useId(),paper=useRef(null);
  const {requestClose,discard,continueEditing,discardChanges}=useMonettaDirtyState({dirty,busy,onClose});
  const footer=typeof actions==='function'?actions(formId,requestClose):actions??[{action:'close',onClick:requestClose}];
  function keyDown(event){
    if(!shortcuts||event.defaultPrevented||event.nativeEvent.isComposing||!paper.current?.contains(event.target)||
        !event.ctrlKey||event.altKey||event.metaKey||event.key.toLowerCase()!=='s')return;
    const form=document.getElementById(formId);
    const target=event.shiftKey?'new':'save';
    const button=paper.current.querySelector('[data-save-shortcut="'+target+'"]');
    if(!form||!button)return;
    event.preventDefault();
    if(!busy&&!discard&&!event.repeat&&!button.disabled)form.requestSubmit(button);
  }
  return <>
    <Dialog open fullWidth maxWidth={maxWidth} fullScreen={compact} scroll="paper" onClose={requestClose}
      onKeyDown={keyDown} aria-labelledby={titleId} slotProps={{paper:{ref:paper}}}>
      <DialogTitle id={titleId} sx={showClose?{pr:14}:undefined}>{title}</DialogTitle>
      {showClose&&<IconButton aria-label="Fechar" disabled={busy} onClick={requestClose}
        sx={{position:'absolute',top:2,right:3}}><Close/></IconButton>}
      <DialogContent><Box inert={busy||undefined}>{typeof children==='function'?children(requestClose,formId):children}</Box></DialogContent>
      <MonettaActionBar actions={footer} info={info} busy={busy}/>
    </Dialog>
    {discard&&<DiscardChangesDialog onCancel={continueEditing} onConfirm={discardChanges}/>}
  </>;
}
