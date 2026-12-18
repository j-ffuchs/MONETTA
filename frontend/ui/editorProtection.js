import {createContext,useContext,useEffect,useLayoutEffect,useRef} from 'react';

export const NavigationGuard=createContext(null);

export function useEditorProtection({dirty=false,busy=false}){
  const registry=useContext(NavigationGuard)?.registry;
  const id=useRef(Symbol('editor')).current;
  useLayoutEffect(()=>{
    if(!registry||(!dirty&&!busy))return;
    registry.set(id,{dirty,busy});
    return ()=>{registry.delete(id);};
  },[registry,id,dirty,busy]);
  useEffect(()=>{
    if(!dirty&&!busy)return;
    function protectUnload(event){
      event.preventDefault();
      event.returnValue='';
    }
    window.addEventListener('beforeunload',protectUnload);
    return ()=>window.removeEventListener('beforeunload',protectUnload);
  },[dirty,busy]);
}
