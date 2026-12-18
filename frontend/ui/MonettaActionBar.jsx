import React from 'react';
import {Box, Stack} from '@mui/material';
import {MonettaButton} from './MonettaButton.jsx';

const exits = new Set(['close', 'back', 'cancel']);

/** @typedef {import('./MonettaButton.jsx').ActionButtonProps & { hidden?: boolean }} BarAction */
/** @param {{actions: (BarAction | false | null | undefined)[], info?: React.ReactNode, busy?: boolean, sticky?: boolean, allowExitWhileBusy?: boolean}} props */
export function MonettaActionBar({actions, info, busy=false, sticky=false, allowExitWhileBusy=false}) {
  const visible = actions.filter(action => action && !action.hidden);
  const ordered = [...visible.filter(action => !exits.has(action.action)), ...visible.filter(action => exits.has(action.action))];
  const blocked = busy || ordered.some(action => action.loading);
  if (!ordered.length && !info) return null;

  return <Stack component="footer" direction={{xs:'column',sm:'row'}} alignItems={{sm:'center'}}
    data-monetta-action-bar="" sx={{
      ...sticky && {position:'sticky',bottom:0,zIndex:1},
      bgcolor:'background.paper', borderTop:1, borderColor:'divider', flexShrink:0, px:3, py:2, gap:3,
    }}>
    {info && <Box sx={{flex:1,minWidth:0}}>{info}</Box>}
    <Stack direction="row" flexWrap="wrap" justifyContent="flex-end" gap={2} sx={{ml:'auto',maxWidth:'100%'}}>
      {ordered.map(action => {
        const {hidden,...button}=action;
        return !hidden&&<MonettaButton key={button.id ?? button.label ?? button.action} {...button}
          disabled={button.disabled || (blocked&&!(allowExitWhileBusy&&exits.has(button.action)))}/>;
      })}
    </Stack>
  </Stack>;
}

