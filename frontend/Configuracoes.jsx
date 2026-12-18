import {useMonettaActionState} from './ui/useMonettaActionState.js';
import {useEditorProtection} from './ui/editorProtection.js';
import {MonettaActionBar} from './ui/MonettaActionBar.jsx';
import React,{useState} from 'react';
import {Alert,Button,MenuItem,Paper,Stack,TextField,Typography} from '@mui/material';
import {useFinancialQuery} from './useFinancialQuery.js';
import {MonettaGrid,useMonettaGridChange} from './shared/components/3TonDataGrid/MonettaGrid.jsx';
import {Status} from './ui/Status.jsx';
import {Feedback,Page,RecordDialog} from './ui/Page.jsx';
import {MonettaLookup} from './ui/MonettaLookup.jsx';

export function Form({submit,children,onChange,formId,protectChanges=false}) {
  const {busy,begin,end}=useMonettaActionState();
  const [error,setError]=useState(''),[dirty,setDirty]=useState(false);
  useEditorProtection({dirty,busy:!formId&&busy});
  async function handleSubmit(event){
    event.preventDefault();
    const form=event.currentTarget;
    const values=Object.fromEntries(new FormData(form));
    if(!begin())return;setError('');
    try{
      await submit(values);
      if(protectChanges){form.reset();setDirty(false);}
    }catch(ex){setError(ex.message);}finally{end();}
  }
  return <Stack id={formId} component="form" spacing={3} onChange={event=>{if(protectChanges)setDirty(true);onChange?.(event);}} onSubmit={handleSubmit}>
    {children}{error&&<Alert severity="error">{error}</Alert>}
    {!formId&&<MonettaActionBar busy={busy} actions={[{action:'confirm',type:'submit',loading:busy}]}/>}
  </Stack>;
}
export function Field({name,label,type='text',...props}){
  return <TextField required name={name} label={label} type={type} {...props}/>;
}
function MemberEditor({api,member,close,saved}){
  const [dirty,markDirty]=useState(false);
  const {busy,begin,end}=useMonettaActionState();
  return <RecordDialog onClose={close} busy={busy} dirty={dirty} title={member.id?'Alterar acesso':'Adicionar membro'}
     actions={(form,close)=>[
    {action:'save',type:'submit',form,loading:busy,'data-save-shortcut':'save'},
    {action:'cancel',onClick:close},
  ]} shortcuts>{(_,formId)=>
    <Form formId={formId} onChange={()=>markDirty(true)} submit={async values=>{
      if(!begin())return;
      try {
        if(member.id)await api('membros/'+member.id,'PUT',{perfil:values.perfil,ativo:values.ativo==='sim'});
        else await api('membros','POST',values);
        saved(values.login);
      }finally{end();}
    }}>
      {member.id?<Typography>{member.nome}</Typography>:<><Field name="nome" label="Nome"/><Field name="login" label="Login"/>
        <Field name="senha" label="Senha inicial (mínimo de 12 caracteres)" type="password"/></>}
      <TextField select label="Perfil" name="perfil" defaultValue={member.perfil||'Consulta'}>
        {['Consulta','Financeiro','Administrador'].map(profile=><MenuItem value={profile} key={profile}>{profile}</MenuItem>)}
      </TextField>
      {member.id&&<TextField select label="Acesso à família" name="ativo" defaultValue={member.ativo?'sim':'não'}>
        <MenuItem value="sim">Ativo</MenuItem><MenuItem value="não">Inativo</MenuItem>
      </TextField>}
    </Form>}
  </RecordDialog>;
}
export function UsuariosPage({api,user}){
  const [editor,edit]=useState(null),[notice,message]=useState('');
  const [revision,refresh]=useState(0);
  const {data:rows,error,loading}=useFinancialQuery(api,'membros',revision);
  const [recordChange,reportChange]=useMonettaGridChange();
  const reload=()=>refresh(v=>v+1);
  return <Page title="Usuários">
    <Feedback error={error} notice={notice} clear={()=>message('')}/>
    <MonettaGrid gridId="usuarios" label="Usuários da família" loading={loading} error={error} onRefresh={reload}
      onAdd={()=>edit({})} recordChange={recordChange}
      recordActions={{addLabel:'Adicionar membro',edit:()=> 'Peça a outro administrador para alterar seu acesso.',
        matchesInsert:(row,login)=>row.login===login}}
      rows={rows??[]} defaultSorting={[{columnId:'nome',direction:'asc'}]}
      columns={[{key:'nome',label:'Nome',compact:true},{key:'login',label:'Login'},{key:'perfil',label:'Perfil'},
        {key:'ativo',label:'Situação',width:125,accessor:row=>row.ativo?'Ativo':'Inativo',render:row=><Status label={row.ativo?'Ativo':'Inativo'}/>} ]}
      actions={row=>row.id!==user.id?[{id:'edit',label:'Editar acesso',run:()=>edit(row)}]:[]}/>
    {editor&&<MemberEditor api={api} member={editor} close={()=>edit(null)}
      saved={login=>{reportChange(editor.id?'edit':'insert',login?.trim().slice(0,64).toUpperCase());edit(null);message('Acesso atualizado.');reload();}}/>}
  </Page>;
}
export function PreferenciasPage({user,groups,toggleTheme,changeGroup,passwordForm}){
  return <Page title="Preferências"><Stack direction={{xs:'column',lg:'row'}} gap={4} alignItems="stretch">
    <Paper variant="outlined" sx={{p:5,flex:1,minWidth:0}}><Stack spacing={3}>
      <Typography variant="h2">Aparência</Typography><Typography color="text.secondary">Tema atual · {user.tema==='dark'?'Escuro':'Claro'}</Typography>
      <Button variant="outlined" onClick={toggleTheme}>{user.tema==='dark'?'Usar tema claro':'Usar tema escuro'}</Button>
      {groups.length>1&&<MonettaLookup label="Família" required value={user.grupo_id} options={groups} onChange={changeGroup}/>}
    </Stack></Paper>
    <Paper variant="outlined" sx={{p:5,flex:1,minWidth:0}}><Stack spacing={3}><Typography variant="h2">Alterar senha</Typography>{passwordForm}</Stack></Paper>
  </Stack></Page>;
}
