import React,{createContext,lazy,Suspense,useCallback,useContext,useRef,useState} from 'react';
import {Alert,CircularProgress,Snackbar} from '@mui/material';
import {RecordDialog} from './Page.jsx';
import {lookupDefinition} from './lookupRegistry.js';

const Editor=lazy(()=>import('../CatalogEditor.jsx'));
const LookupContext=createContext(null);
const emptyChanges=new Map();

export const useLookupManager=()=>useContext(LookupContext);
export const useLookupChanges=entity=>useLookupManager()?.changes[entity]??emptyChanges;

export function LookupModalProvider({api,user,children}){
  const [stack,setStack]=useState([]),[changes,setChanges]=useState({}),[notice,notify]=useState(null);
  const active=useRef([]);
  const permitted=Boolean(user&&user.perfil!=='Consulta');
  const loadOptions=useCallback((entity,signal)=>{
    if(!lookupDefinition(entity))return Promise.reject(Error('Cadastro desconhecido.'));
    return api('cadastros/'+entity+'/opcoes','GET',undefined,{signal});
  },[api]);
  const applyStack=next=>{active.current=next;setStack(next);};
  function open(request){
    const definition=lookupDefinition(request.entity);
    if(!permitted||!definition?.[request.mode]||active.current.some(item=>item.entity===request.entity))return false;
    applyStack([...active.current,{...request,definition,key:crypto.randomUUID()}]);
    return true;
  }
  function close(entry){
    if(active.current.at(-1)!==entry)return;
    applyStack(active.current.slice(0,-1));
    requestAnimationFrame(()=>{if(!active.current.includes(entry))entry.focus();});
  }
  function invalidate(entity){
    setChanges(previous=>({...previous,[entity]:undefined}));
  }
  async function saved(entry,record,existing=false){
    if(active.current.at(-1)!==entry)return;
    let option;
    try{
      const list=await loadOptions(entry.entity);
      option=list.find(item=>item.id===record.id);
      if(option){
        const updated=entry.entity==='categorias'?list:[option];
        setChanges(previous=>{
          const next=new Map(previous[entry.entity]);
          for(const item of updated)next.set(item.id,item);
          return {...previous,[entry.entity]:next};
        });
      }
    }catch(error){
      if(existing)throw error;
      entry.report('Cadastro salvo. Falha ao atualizar a lista de opções. Atualize a consulta para selecionar o registro.');
      close(entry);
      return;
    }
    const accepted=option&&entry.accept(option);
    if(existing&&!accepted)throw Error('A categoria existente ficou fora dos critérios deste campo.');
    if(accepted)notify({severity:'success',text:existing?'Categoria existente selecionada.':'Cadastro salvo.'});
    else entry.report('Cadastro salvo. O registro ficou fora dos critérios deste campo. A seleção anterior foi preservada.');
    close(entry);
    if(accepted)entry.completed(option,record,existing);
  }

  return <LookupContext.Provider value={{permitted,stack,changes,open,invalidate,loadOptions}}>
    {children}
    {stack.map(entry=><Suspense key={entry.key} fallback={<RecordDialog title={entry.title} onClose={()=>close(entry)}><CircularProgress aria-label="Carregando cadastro"/></RecordDialog>}>
      <Editor api={api} type={entry.entity} initialValues={entry.initialValues}
        recordId={entry.recordId} title={entry.title} integrated
        useExisting={id=>saved(entry,{id},true)} close={()=>close(entry)} saved={record=>saved(entry,record)}/>
    </Suspense>)}
    <Snackbar open={Boolean(notice)} autoHideDuration={5500} onClose={()=>notify(null)}
      anchorOrigin={{vertical:'top',horizontal:'center'}} sx={{pointerEvents:'none'}}>
      {notice?<Alert severity={notice.severity}>{notice.text}</Alert>:undefined}
    </Snackbar>
  </LookupContext.Provider>;
}
