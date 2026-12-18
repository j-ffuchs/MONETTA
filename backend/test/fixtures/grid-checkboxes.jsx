import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Button,TextField,ThemeProvider} from '@mui/material';
import {MonettaGrid} from '../../../frontend/shared/components/3TonDataGrid/MonettaGrid.jsx';
import {ThreeTonDataGrid} from '../../../frontend/shared/components/3TonDataGrid/3TonDataGrid';
import {applyCheckboxSelection} from '../../../frontend/shared/components/3TonDataGrid/utils/checkboxSelection';
import {FilterDialog} from '../../../frontend/ui/FilterDialog.jsx';
import {monettaTheme} from '../../../frontend/ui/theme.js';

const rows=Array.from({length:10000},(_,index)=>({
  id:index+1,nome:`Linha ${String(index+1).padStart(3,'0')}`,grupo:index%2?'Azul':'Verde',
  locked:index===1,denied:index===2,ativo:true,
}));
const eligible=row=>!row.locked&&!row.denied;

function Fixture(){
  const [mode,changeMode]=useState('local'),[dark,setDark]=useState(false);
  const [picked,setPicked]=useState(new Set()),[other,setOther]=useState(new Set()),[saved,setSaved]=useState(new Set());
  const [calls,setCalls]=useState(0),[commands,setCommands]=useState(0),[last,setLast]=useState(null);
  const [allowSave,setAllowSave]=useState(false);
  const [filters,setFilters]=useState({grupo:''});
  const [query,setQuery]=useState({page:1,pageSize:5,sorting:[],filters:[],filterMode:'server'});
  const source=rows.slice(0,mode==='empty'?0:mode==='large'?10000:27);
  const filtered=source.filter(row=>!filters.grupo||row.grupo===filters.grupo);
  const visible=mode==='server'?filtered.slice((query.page-1)*query.pageSize,query.page*query.pageSize):filtered;
  const selection=(state,setState,header)=>({kind:'selection',isChecked:(_row,id)=>state.has(id),isRowCheckable:eligible,header,
    onChange:event=>{
      setLast({column:event.columnId,scope:event.scope,count:event.count,first:event.rowIds[0]});
      setState(previous=>applyCheckboxSelection(previous,event));
    }});
  const columns=[
    {key:'picked',label:'Marcar',width:120,sortable:true,checkbox:selection(picked,setPicked,{showCounter:true})},
    {key:'other',label:'Simular',width:120,checkbox:selection(other,setOther,{scope:'page'})},
    {key:'nome',label:'Nome',width:126},
    {key:'grupo',label:'Grupo',width:100},
    {key:'saved',label:'Confirmado',width:140,checkbox:{kind:'edit',isRowVisible:row=>row.id<=3,
      isRowCheckable:row=>!row.locked,isChecked:(_row,id)=>saved.has(id),header:{confirmBulkChange:true,scope:'all'},
      onChange:async event=>{
        setCalls(value=>value+1);
        if(!allowSave)throw new Error('Falha ao persistir o lote');
        setSaved(previous=>applyCheckboxSelection(previous,event));
      }}},
    {key:'hidden',label:'Individual',checkbox:selection(other,setOther,false)},
    {key:'ativo',label:'Ativo',valueType:'boolean'},
  ];
  return <ThemeProvider theme={monettaTheme(dark?'dark':'light')}>
    <Button onClick={()=>setDark(!dark)}>Tema</Button>
    <Button onClick={()=>{changeMode('server');setPicked(new Set());}}>Servidor</Button>
    <Button onClick={()=>{changeMode('large');setPicked(new Set());}}>Volume</Button>
    <Button onClick={()=>changeMode('empty')}>Vazio</Button>
    <Button onClick={()=>changeMode('column')}>Filtro de coluna</Button>
    <Button onClick={()=>changeMode('local')}>Consulta local</Button>
    <Button onClick={()=>setAllowSave(true)}>Permitir gravação</Button>
    <output aria-label="Última alteração">{JSON.stringify(last)}</output>
    <output aria-label="Total selecionado">{picked.size}</output>
    <output aria-label="Chamadas de gravação">{calls}</output>
    <output aria-label="Ações de registro">{commands}</output>
    {mode==='column'?<ThreeTonDataGrid gridId="checkbox-column" ariaLabel="Marcações de teste" rows={visible}
      getRowId={row=>row.id} columns={columns.map(({key,label,...column})=>({...column,id:key,header:label,accessor:key}))}
      enableColumnFilters persistPreferences={false} defaultPageSize={5}/>:
    <MonettaGrid gridId={`checkbox-${mode}`} label="Marcações de teste" rows={visible} columns={columns}
      dataMode={mode==='server'?'server':'client'} searchTagsMode={mode==='server'?'server':'client'}
      queryState={mode==='server'?query:undefined} onQueryStateChange={mode==='server'?setQuery:undefined}
      totalRows={mode==='server'?filtered.length:undefined} allCheckboxRows={mode==='server'?undefined:source}
      selectionMode="multiple" isRowSelectable={eligible} selectOnRowClick={false}
      selectionHeaderCheckbox={{scope:'all'}} canEditCell={row=>!row.denied}
      fillHeight={false} persistPreferences={false} defaultPageSize={5} pageSizeOptions={[5,20]}
      pageResetKey={filters.grupo} onAdd={()=>setCommands(value=>value+1)}
      recordActions={{edit:true,delete:true}}
      actions={()=>['edit','delete'].map(id=>({id,label:id,run:()=>setCommands(value=>value+1)}))}
      toolbar={<FilterDialog values={filters} onApply={setFilters} defaults={{grupo:''}}>
        {(draft,change)=><TextField label="Grupo da consulta" value={draft.grupo} onChange={event=>change('grupo',event.target.value)}/>}
      </FilterDialog>}/>}
  </ThemeProvider>;
}

createRoot(document.getElementById('root')).render(<Fixture/>);
