import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import Add from '@mui/icons-material/Add';
import Edit from '@mui/icons-material/Edit';
import {Autocomplete,CircularProgress,IconButton,Stack,TextField,Tooltip} from '@mui/material';
import {normalizedSearchText} from '../../shared/grid-search-values.mjs';

import {useLookupChanges,useLookupManager} from './LookupModalProvider.jsx';
import {eligibleLookupRecord,lookupDefinition,mergeLookupRecords} from './lookupRegistry.js';

const createId='lookup-create';
const emptyOptions=[];
const labelOf=option=>option.nome;

function filterLookupOptions(options,{inputValue,getOptionLabel}){
  const query=normalizedSearchText(inputValue);
  if(!query) return options;
  const terms=query.split(' ');
  return options.filter(option=>{
    const text=normalizedSearchText(getOptionLabel(option));
    return terms.every(term=>text.includes(term));
  });
}

export function MonettaLookup({label,name,options:providedOptions,value,defaultValue,onChange,placeholder,
  required=false,disabled=false,readOnly=false,multiple=false,clearable=!required,loading=false,
  error=false,helperText,getOptionLabel=labelOf,filterOptions=filterLookupOptions,entity,allowCreate=false,allowEdit=false,
  filters=eligibleLookupRecord,context,initialCreateValues,onCreated,onUpdated,createLabel,editLabel,wrapOptions=false}){
  const [internal,setInternal]=useState(defaultValue);
  const [query,setQuery]=useState(null);
  const [remote,setRemote]=useState(null);
  const [notice,setNotice]=useState('');
  const input=useRef(null);
  const ids=value===undefined?internal:value;
  const manager=useLookupManager(),changes=useLookupChanges(entity),definition=lookupDefinition(entity);
  const loadOptions=manager?.loadOptions;
  const needsOptions=Boolean(loadOptions&&definition&&providedOptions===undefined&&!loading&&!error);
  useEffect(()=>{
    if(!needsOptions)return;
    const controller=new AbortController();
    loadOptions(entity,controller.signal).then(rows=>{
      if(!controller.signal.aborted)setRemote({entity,rows});
    }).catch(ex=>{
      if(!controller.signal.aborted)setRemote({entity,error:ex.message});
    });
    return ()=>controller.abort();
  },[needsOptions,entity,loadOptions]);
  const current=multiple?ids??[]:[ids];
  const eligible=record=>filters(record,context);
  const resolved=needsOptions&&remote?.entity===entity?remote:null;
  const base=providedOptions??resolved?.rows?.filter(record=>eligible(record)||current.includes(record.id))??emptyOptions;
  const options=changes.size?mergeLookupRecords(base,changes,eligible,current):base;
  const busy=loading||(needsOptions&&!resolved);
  const failed=error||Boolean(resolved?.error);
  const available=manager?.permitted&&!manager.stack.some(entry=>entry.entity===entity)&&!disabled&&!readOnly&&!busy&&!failed;
  const canCreate=available&&allowCreate&&definition?.create;
  const canEdit=available&&allowEdit&&!multiple&&definition?.edit;
  const labels={create:createLabel??definition?.create,edit:editLabel??definition?.edit};
  const latest=useRef(null);
  const selected=multiple?options.filter(option=>ids?.includes(option.id)):
    options.find(option=>option.id===ids)??null;
  const selectedIds=multiple?selected.map(option=>option.id):selected?[selected.id]:[];
  const selectionKey=JSON.stringify(selectedIds);
  const description=multiple||!selected?'':getOptionLabel(selected);
  const inputValue=query??description;
  const missing=required&&!selectedIds.length;
  const pending=Boolean(query?.trim())&&query!==description;
  useLayoutEffect(()=>{setQuery(null);},[selectionKey]);
  useLayoutEffect(()=>{
    input.current?.setCustomValidity(missing||pending?'Selecione um registro da lista.':'');
  },[missing,pending]);

  function commit(next,option){
    setQuery(null);
    setNotice('');
    if(value===undefined) setInternal(next);
    onChange?.(next,option);
  }
  latest.current={
    accept:record=>!disabled&&!readOnly&&eligible(record),
    completed:(mode,option,record,existing)=>{
      const next=multiple?[...new Set([...current,option.id])]:option.id;
      commit(next,option);
      if(!existing)(mode==='create'?onCreated:onUpdated)?.(record,option);
    },
  };
  function openEditor(mode,search=''){
    const opened=manager.open({
      entity,mode,title:labels[mode],
      recordId:mode==='edit'?selected?.id:undefined,
      initialValues:{...initialCreateValues,...(search&&{nome:search})},
      focus:()=>input.current?.focus(),
      report:setNotice,
      accept:record=>latest.current.accept(record),
      completed:(option,record,existing)=>latest.current.completed(mode,option,record,existing),
    });
    if(opened){setQuery(null);setNotice('');}
  }
  const display=option=>option.id===createId?'Cadastrar “'+option.query+'”':getOptionLabel(option);
  function filtered(records,state){
    const result=filterOptions(records,{...state,getOptionLabel});
    const search=state.inputValue.trim().replace(/\s+/g,' ');
    return canCreate&&query!==null&&search&&!result.length?
      [{id:createId,query:search}]:result;
  }
  function action(title,run,icon){
    return <Tooltip title={title}>
      <IconButton type="button" aria-label={title} size="small" onMouseDown={event=>event.preventDefault()}
        onClick={run} sx={{border:1,borderColor:'divider',borderRadius:1,width:40,height:40}}>{icon}</IconButton>
    </Tooltip>;
  }
  function change(event,option,reason){
    const chosen=multiple?option.at(-1):option;
    if(chosen?.id===createId){openEditor('create',chosen.query);return;}
    // Apagar a consulta deve manter a seleção até uma escolha ou limpeza explícita.
    if(reason==='clear'&&event.type==='change') return;
    commit(multiple?option.map(item=>item.id):option?.id??'',option);
  }
  return <>
    <Stack direction="row" alignItems="flex-start" gap={1} sx={{minWidth:0}}>
    <Autocomplete sx={{minWidth:0}} options={options} value={selected} inputValue={inputValue} onChange={change}
      size="small" fullWidth {...{multiple,disabled,readOnly}} loading={busy} getOptionLabel={display} filterOptions={filtered}
      getOptionKey={option=>option.id} isOptionEqualToValue={(option,current)=>option.id===current.id}
      slotProps={wrapOptions?{listbox:{sx:{'& .MuiAutocomplete-option':{display:'block',whiteSpace:'normal',overflowWrap:'anywhere'}}}}:undefined}
      disableClearable={!clearable} clearText="Limpar seleção" openText="Abrir opções" closeText="Fechar opções"
      noOptionsText="Nenhum registro encontrado" loadingText="Carregando registros…"
      onInputChange={(_,text,reason)=>{if(reason==='input')setQuery(text);}}
      onClose={()=>setQuery(null)}
      onKeyDown={event=>{
        if(event.key==='Enter'&&event.target===input.current&&!event.nativeEvent.isComposing) event.preventDefault();
      }}
      renderInput={({InputProps,inputProps,InputLabelProps,...params})=><TextField {...params}
        {...{label,placeholder,required}} error={failed} inputRef={input}
        helperText={resolved?.error??(notice?<span role="status">{notice}</span>:helperText)}
        onBlur={()=>setQuery(null)} onChange={event=>event.stopPropagation()}
        slotProps={{inputLabel:{...InputLabelProps,shrink:true},htmlInput:{...inputProps,required:missing,title:wrapOptions?description||undefined:undefined},
          input:{...InputProps,endAdornment:<>{busy&&<CircularProgress size={16} aria-label="Carregando registros"/>}{InputProps.endAdornment}</>}}}/>}
    />
    {canEdit&&selected&&eligible(selected)&&action(labels.edit,()=>openEditor('edit'),<Edit fontSize="small"/>)}
    {canCreate&&action(labels.create,()=>openEditor('create',query?.trim()),<Add fontSize="small"/>)}
    </Stack>
    {name&&(multiple?selectedIds:[selectedIds[0]??'']).map(id=><input key={id} type="hidden" name={name} value={id} disabled={disabled}/>)}
  </>;
}
