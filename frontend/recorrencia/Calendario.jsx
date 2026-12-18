import {useMonettaActionState} from '../ui/useMonettaActionState.js';
import React,{useState} from 'react';
import {Alert,Stack,TextField,Typography} from '@mui/material';
import {useFinancialQuery} from '../useFinancialQuery.js';
import {dateBR,Select} from '../CamposFinanceiros.jsx';
import {MonettaGrid,useMonettaGridChange} from '../shared/components/3TonDataGrid/MonettaGrid.jsx';
import {ConfirmDialog,FormRow,RecordDialog} from '../ui/Page.jsx';

const columns=[
  {key:'data',label:'Data',compact:true,render:r=>dateBR(r.data)},
  {key:'descricao',label:'Descrição'},
  {key:'tipo',label:'Tipo'},
  {key:'local',label:'Localidade',accessor:r=>[r.uf,r.municipio].filter(Boolean).join(' · ')||'Família inteira'},
];
const types=['Nacional','Estadual','Municipal','Não trabalhado'].map(nome=>({id:nome,nome}));

export function CalendarioReceitas({api,path,writable,close}){
  const [revision,refresh]=useState(0);
  const {data:rows,error,loading}=useFinancialQuery(api,path,revision);
  const [edit,setEdit]=useState(null),[deletion,requestDeletion]=useState(null);
  const [deleteError,failDeletion]=useState('');
  const {busy,begin,end}=useMonettaActionState();
  const [recordChange,reportChange]=useMonettaGridChange();

  function done(result){
    reportChange(deletion?'delete':edit.id?'edit':'insert',deletion?.id??result?.id);
    setEdit(null);requestDeletion(null);refresh(n=>n+1);
  }
  async function remove(){
    if(!begin())return;
    failDeletion('');
    try{await api(path+'/'+deletion.id,'DELETE',{versao:deletion.versao});done();}
    catch(ex){failDeletion(ex.message);}
    finally{end();}
  }
  return <RecordDialog title="Calendário de dias úteis" onClose={close} maxWidth="md">
    <Stack spacing={3}>
      <Typography color="text.secondary">As datas cadastradas são usadas nas novas previsões e em recálculos confirmados.</Typography>
      {error&&<Alert severity="error">{error}</Alert>}
      <MonettaGrid gridId="calendario-receitas" label="Datas do calendário" columns={columns} rows={rows??[]}
        loading={loading} error={error} fillHeight={false} onRefresh={()=>refresh(n=>n+1)}
        onAdd={writable?()=>setEdit({}):undefined} recordChange={recordChange}
        recordActions={{addLabel:'Incluir data',edit:writable,delete:writable}}
        actions={writable?row=>[
          {id:'edit',label:'Alterar',run:()=>setEdit(row)},
          {id:'delete',label:'Remover data',run:()=>{failDeletion('');requestDeletion(row);}},
        ]:undefined}/>

    </Stack>
    {edit&&<DataCalendario {...{api,path,done}} record={edit} close={()=>setEdit(null)}/>}
    {deletion&&<ConfirmDialog destructive title="Remover data do calendário" onCancel={()=>requestDeletion(null)} onConfirm={remove} label="Remover" busy={busy} error={deleteError}>
      {dateBR(deletion.data)} · {deletion.descricao}
    </ConfirmDialog>}
  </RecordDialog>;
}

function DataCalendario({api,path,record,close,done}){
  const {busy,begin,end}=useMonettaActionState();
  const [type,setType]=useState(record.tipo??'Nacional'),[dirty,setDirty]=useState(false);
  const [error,fail]=useState('');
  async function submit(e){
    e.preventDefault();
    const body=Object.fromEntries(new FormData(e.currentTarget));
    if(!begin())return;fail('');
    try{done(await api(record.id?path+'/'+record.id:path,record.id?'PUT':'POST',{...body,versao:record.versao}));}
    catch(ex){fail(ex.message);}
    finally{end();}
  }
  return <RecordDialog title={record.id?'Alterar data':'Incluir data'} onClose={close} {...{busy,dirty}} actions={(form,close)=>[
    {action:'save',type:'submit',form,loading:busy,'data-save-shortcut':'save'},
    {action:'cancel',onClick:close},
  ]} shortcuts>{(_,formId)=>
    <Stack component="form" id={formId} onSubmit={submit} onChange={()=>setDirty(true)} spacing={3} sx={{pt:1}}>
      <FormRow>
        <TextField label="Data" name="data" type="date" defaultValue={record.data} required slotProps={{inputLabel:{shrink:true}}}/>
        <Select label="Tipo" name="tipo" options={types} required value={type} onChange={e=>setType(e.target.value)}/>
      </FormRow>
      <TextField label="Descrição" name="descricao" defaultValue={record.descricao} required slotProps={{htmlInput:{maxLength:140}}}/>
      {['Estadual','Municipal'].includes(type)&&<FormRow>
        <TextField label="UF" name="uf" defaultValue={record.uf??''} required slotProps={{htmlInput:{maxLength:2}}}/>
        {type==='Municipal'&&<TextField label="Município" name="municipio" defaultValue={record.municipio??''} required/>}
      </FormRow>}
      {error&&<Alert severity="error">{error}</Alert>}
    </Stack>}
  </RecordDialog>;
}
