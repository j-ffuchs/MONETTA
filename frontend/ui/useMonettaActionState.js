import {useRef,useState} from 'react';

export function useMonettaActionState(){
  const lock=useRef(false);
  const [busy,setBusy]=useState(false);
  function begin(){
    if(lock.current)return false;
    lock.current=true;
    setBusy(true);
    return true;
  }
  function end(){
    lock.current=false;
    setBusy(false);
  }
  return {busy,begin,end};
}
