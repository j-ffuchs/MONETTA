import React,{useContext,useEffect,useRef,useState} from 'react';
import {useBlocker} from 'react-router-dom';
import {MonettaConfirmDialog} from './MonettaConfirmDialog.jsx';

import {NavigationGuard,useEditorProtection} from './editorProtection.js';

export function DiscardChangesDialog({onCancel,onConfirm}){
  return <MonettaConfirmDialog title="Existem alterações não salvas" variant="attention"
    action="delete" label="Descartar alterações" cancelLabel="Continuar editando"
    onCancel={onCancel} onConfirm={onConfirm}>
    Você realizou alterações que ainda não foram salvas. Deseja sair sem salvar?
  </MonettaConfirmDialog>;
}

export function MonettaNavigationGuard({children}){
  const registry=useRef(new Map()).current;
  const [pending,setPending]=useState(null);
  const authorized=useRef(false);
  const has=field=>[...registry.values()].some(editor=>editor[field]);
  const blocker=useBlocker(({currentLocation,nextLocation})=>
    !authorized.current&&(has('dirty')||has('busy')) &&
    (currentLocation.pathname!==nextLocation.pathname||currentLocation.search!==nextLocation.search));
  const busy=has('busy');
  useEffect(()=>{
    if(blocker.state==='blocked'&&busy)blocker.reset();
  },[blocker,busy]);
  function request(run){
    if(has('busy'))return;
    if(has('dirty'))setPending(()=>run);
    else run();
  }
  return <NavigationGuard.Provider value={{registry,request}}>
    {children}
    {(blocker.state==='blocked'&&!busy||pending)&&<DiscardChangesDialog
      onCancel={()=>{if(blocker.state==='blocked')blocker.reset();setPending(null);}}
      onConfirm={async()=>{
        if(blocker.state==='blocked')blocker.proceed();
        if(pending){
          authorized.current=true;
          try{await pending();}finally{authorized.current=false;setPending(null);}
        }
      }}/>}
  </NavigationGuard.Provider>;
}

export function useMonettaNavigation(){
  return useContext(NavigationGuard).request;
}

export function useMonettaDirtyState({dirty=false,busy=false,onClose}){
  const [discard,setDiscard]=useState(false);
  useEditorProtection({dirty,busy});
  return {
    requestClose(){
      if(busy)return;
      if(dirty)setDiscard(true);
      else onClose();
    },
    discard,
    continueEditing:()=>setDiscard(false),
    discardChanges:()=>{setDiscard(false);onClose();},
  };
}

