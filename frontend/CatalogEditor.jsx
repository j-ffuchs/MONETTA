import React,{useEffect,useState} from 'react';
import {Alert,CircularProgress,FormControlLabel,Switch,MenuItem,Stack,TextField,Typography} from '@mui/material';
import catalogs from '../shared/cadastros.json';
import {ColorPicker} from './ui/ColorPicker.jsx';
import {FormRow,RecordDialog} from './ui/Page.jsx';
import {MonettaLookup} from './ui/MonettaLookup.jsx';
import {MonettaButton} from './ui/MonettaButton.jsx';
import {useMonettaActionState} from './ui/useMonettaActionState.js';

const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
const brl=value=>'R$ '+String(value??'0.00').replace(/\B(?=(\d{3})+\.)/g,'.').replace(/\.(\d{2})$/,',$1');
const formRows={
  contas_financeiras:{cheque_especial:[['cheque_especial','minimo']]},
  cartoes_credito:{
    bandeira:[['bandeira','final']],
    limite:[['fechamento','vencimento','melhor_dia'],['limite','alerta']],
    no_fechamento:[['no_fechamento','modalidade']],
    gasto_planejado:[['gasto_planejado','alerta_mensal']],
  },
};
function Editor({api,type,row,close,saved,title,integrated,useExisting}){
  const {busy,begin,end}=useMonettaActionState();
  const {fields}=catalogs[type],account=type==='contas_financeiras',opening=account&&!row.id;
  const [values,set]=useState(()=>Object.fromEntries(Object.entries(fields).map(([k,f])=>[k,row[k]??(f.type==='yes'?true:f.type==='bool'?false:f.type.includes('|')?f.type.split('|')[0]:f.type==='money'?'0,00':'')])));
  const [refs,setRefs]=useState({}),[error,fail]=useState(''),[step,advance]=useState(1);
  const [amount,setAmount]=useState('0,00'),[day,setDay]=useState(today),[key]=useState(()=>crypto.randomUUID());
  const [dirty,markDirty]=useState(false),[duplicate,setDuplicate]=useState(null);
  useEffect(()=>{let mounted=true;
    const types=[...new Set(Object.values(fields).filter(f=>f.type.startsWith('@')).map(f=>f.type.slice(1)))];
    Promise.all(types.map(async t=>[t,await api('cadastros/'+t+'/opcoes')])).then(r=>{if(mounted)setRefs(Object.fromEntries(r));}).catch(e=>{if(mounted)fail(e.message);});return()=>{mounted=false;};
  },[fields,api]);
  const change=(key,val,option)=>{markDirty(true);setDuplicate(null);set(v=>{
    if(opening&&key==='tipo_id'){
      const kind=option??refs.tipos_conta?.find(item=>item.id===val);
      return {...v,tipo_id:val,imediata:kind?.imediata??v.imediata};
    }
    if(type==='categorias'&&key==='natureza'&&v.natureza!==val)return {...v,natureza:val,superior_id:''};
    return {...v,[key]:val};
  });};
  async function submit(e){
    e.preventDefault();
    if(opening&&step===1){advance(2);return;}
    const payload={...values};
    for(const [k,f] of Object.entries(fields)) if(f.type==='money')payload[k]=String(payload[k]).replace(',','.');
    if(row.id)payload.versao=row.versao;
    if(integrated&&type==='categorias'&&!row.id)payload.cadastro_integrado=true;
    if(opening){payload.saldo_inicial=amount.replace(',','.');payload.data_inicial=day;payload.chave=key;}
    if(!begin())return;fail('');setDuplicate(null);
    try{await saved(await api('cadastros/'+type+(row.id?'/'+row.id:''),row.id?'PUT':'POST',payload));}
    catch(ex){fail(ex.message);setDuplicate(ex.categoriaEquivalente??null);}finally{end();}
  }
  async function selectExisting(){
    if(!begin())return;
    try{await useExisting(duplicate);}
    catch(ex){fail(ex.message);}
    finally{end();}
  }
  function field(k){
    const f=fields[k];
    const required=Boolean(f.required)||type==='categorias'&&k==='natureza';
    const common={name:k,label:f.label,required,value:values[k],onChange:e=>change(k,e.target.value)};
    if(integrated&&row.id&&k==='ativo')return null;
    if(f.type==='color')return <ColorPicker key={k} label={f.label} value={values[k]} onChange={value=>change(k,value)}/>;
    if(['bool','yes'].includes(f.type))return <FormControlLabel key={k} control={<Switch checked={values[k]} onChange={e=>change(k,e.target.checked)}/>} label={f.label}/>;
    if(f.type.startsWith('@')){
      const entity=f.type.slice(1),records=refs[entity];
      const nature=k==='categoria_consolidada_id'?'Despesa':k==='superior_id'?values.natureza:undefined;
      const filters=r=>r.ativo&&(entity!==type||r.id!==row.id)&&(!nature||r.natureza===nature)&&
        (type!=='cartoes_credito'||k!=='conta_id'||!r.beneficio);
      const choices=records?.filter(r=>filters(r)||(r.id===row[k]&&(k!=='superior_id'||r.natureza===nature)));
      return <MonettaLookup {...common} key={k==='superior_id'?k+':'+nature:k} options={choices} entity={entity}
        allowCreate={entity!==type} allowEdit={entity!==type} filters={filters}
        initialCreateValues={nature?{natureza:nature}:undefined}
        onChange={(value,option)=>change(k,value,option)} loading={!records&&!error}/>;
    }
    if(f.type.includes('|')){
      return <TextField {...common} key={k} select>{!required&&k!=='modalidade'&&<MenuItem value="">Sem seleção</MenuItem>}
        {f.type.split('|').map(value=><MenuItem key={value} value={value}>{value}</MenuItem>)}
      </TextField>;
    }
    return <TextField {...common} key={k} autoFocus={integrated&&k==='nome'} multiline={k==='observacoes'} helperText={f.type==='money'?'Valor em reais':undefined} slotProps={{htmlInput:{maxLength:f.type==='final'?4:undefined}}}/>;
  }
  const rowsByField=formRows[type]??{};
  const groupedFields=Object.values(rowsByField).flat(2);
  const order=Object.keys(fields).flatMap(key=>rowsByField[key]??(groupedFields.includes(key)?[]:[key]));
  const dialogTitle=opening?(title??'Abrir conta')+' · '+step+' de 2':title??(row.id?'Editar cadastro':'Novo cadastro');
  return <RecordDialog onClose={close} busy={busy} dirty={dirty} title={dialogTitle} actions={(form,close)=>[
    step===2&&{action:'back',label:'Etapa anterior',onClick:()=>advance(1),variant:'outlined'},
    {action:opening&&step===1?'next':'save',type:'submit',form,loading:busy,'data-save-shortcut':opening&&step===1?undefined:'save'},
    {action:'cancel',onClick:close},
  ]} shortcuts>{(_,formId)=><Stack component="form" id={formId} onSubmit={submit} gap={3} sx={{pt:1}}>
  {step===1&&order.map(item=>Array.isArray(item)?<FormRow key={item[0]} columns={item.length}>{item.map(field)}</FormRow>:field(item))}
  {step===2&&<><Typography>{values.nome} · Saldo de abertura</Typography><TextField label="Data do saldo inicial" type="date" required value={day} onChange={e=>{markDirty(true);setDay(e.target.value);}}/><TextField label="Saldo inicial (R$)" required value={amount} onChange={e=>{markDirty(true);setAmount(e.target.value);}}/><Typography variant="body2">O saldo será registrado no extrato como abertura da conta.</Typography></>}
  {account&&row.id&&<Typography>Abertura em {row.data_inicial?.split('-').reverse().join('/')} · {brl(row.saldo_inicial)}</Typography>}
  {error&&<Alert severity="error" action={duplicate&&useExisting?<MonettaButton action="custom"
    label="Usar categoria existente" disabled={busy} onClick={selectExisting}/>:undefined}>{error}</Alert>}</Stack>}</RecordDialog>;
}
export default function CatalogEditor({api,type,row,recordId,initialValues,close,title,...props}){
  const [record,setRecord]=useState(row??(recordId?null:initialValues??{}));
  const [error,fail]=useState('');
  useEffect(()=>{
    if(!recordId)return;
    const controller=new AbortController();
    api('cadastros/'+type+'/'+recordId,'GET',undefined,{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted)setRecord(data);})
      .catch(ex=>{if(!controller.signal.aborted)fail(ex.message);});
    return ()=>controller.abort();
  },[api,type,recordId]);
  return record?<Editor {...props} api={api} type={type} row={record} close={close} title={title}/>:
    <RecordDialog title={title} onClose={close}>{error?<Alert severity="error">{error}</Alert>:
      <CircularProgress size={24} aria-label="Carregando cadastro"/>}</RecordDialog>;
}
