import React,{useRef,useState} from 'react';
import {FilterAltOff,FilterList} from '@mui/icons-material';
import {Button,IconButton,Stack,Tooltip} from '@mui/material';
import {Feedback,RecordDialog} from './Page.jsx';

const emptyFilters={};

export function useFilters(initialValues=emptyFilters){
  const [{filters,pageResetKey},setApplied]=useState(()=>({filters:initialValues,pageResetKey:0}));
  function applyFilters(values){
    setApplied(current=>({filters:values,pageResetKey:current.pageResetKey+1}));
  }
  return {filters,applyFilters,pageResetKey:String(pageResetKey)};
}

export function FilterDialog({values,defaults=emptyFilters,onApply,onRestore,validate,children}){
  const [draft,setDraft]=useState(null);
  const [error,setError]=useState('');
  const button=useRef(null);
  const fields=new Set([...Object.keys(defaults),...Object.keys(values)]);
  const count=[...fields].filter(key=>(values[key]??'')!==(defaults[key]??'')).length;
  function change(key,value){
    setDraft(current=>({...current,[key]:value}));
    setError('');
  }
  function submit(event){
    event.preventDefault();
    const message=validate?.(draft);
    if(message){setError(message);return;}
    onApply(draft);
    setDraft(null);
  }
  return <>
    <Stack direction="row" alignItems="center" gap={1}>
      <Button ref={button} startIcon={<FilterList/>} aria-haspopup="dialog" aria-expanded={draft!==null}
        onClick={()=>{setError('');setDraft({...values});}}>Filtros{count>0&&` (${count})`}</Button>
      {count>0&&<Tooltip title="Limpar filtros da tela">
        <IconButton size="small" aria-label="Limpar filtros da tela" onClick={()=>{
          button.current?.focus();onApply({...defaults});
        }}><FilterAltOff fontSize="small"/></IconButton>
      </Tooltip>}
    </Stack>
    {draft!==null&&<RecordDialog title="Filtros" onClose={()=>setDraft(null)} showClose actions={(form,close)=>[
      {action:'custom',label:'Limpar filtros',onClick:()=>{setError('');setDraft({...defaults});}},
      onRestore&&{action:'custom',label:'Restaurar filtros padrão',onClick:()=>{onRestore();setDraft(null);}},
      {action:'confirm',label:'Aplicar filtros',type:'submit',form},
      {action:'cancel',onClick:close},
    ]}>
      {(_,formId)=><Stack id={formId} component="form" spacing={3} onSubmit={submit}>
        {children(draft,change)}
        <Feedback error={error}/>
      </Stack>}
    </RecordDialog>}
  </>;
}
