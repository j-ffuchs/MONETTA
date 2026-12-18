import {useMonettaActionState} from './ui/useMonettaActionState.js';
import React,{useEffect,useRef,useState} from 'react';
import {Alert,Stack,TextField,Typography} from '@mui/material';
import {MonettaGrid,useMonettaGridChange} from './shared/components/3TonDataGrid/MonettaGrid.jsx';
import {Page,FormRow,RecordDialog,Feedback} from './ui/Page.jsx';
import {FilterDialog,useFilters} from './ui/FilterDialog.jsx';
import {MonettaLookup} from './ui/MonettaLookup.jsx';
import {dateBR,money,today,totalOf} from './Financeiro.jsx';
import {competencyParams,matchesCompetency,savedCompetencyMessage} from './competencia.js';
import {CompetenciaSavedNotice,MonettaCompetenciaFilter,useCompetencia} from './ui/MonettaCompetenciaFilter.jsx';
import {useFinancialQuery} from './useFinancialQuery.js';
import {useCategoriaCredor} from './useCategoriaCredor.js';

const campos=[
  ['conta_id','Conta financeira','contas_financeiras'],
  ['pagamento_id','Meio de pagamento','tipos_pagamento'],
  ['contraparte_id','Credor','contrapartes'],
  ['categoria_id','Categoria','categorias']
];
function Form({api,refs,action,close,saved,competencia}){
  const {busy,begin,end}=useMonettaActionState();
  const {row={},mode}=action;
  const [values,set]=useState({...row,data:row.data||today(),valor:row.valor?.replace('.',',')||''});
  const category=useCategoriaCredor(refs,'Despesa',row.categoria_id);
  const [dirty,mark]=useState(false),[error,fail]=useState(''),[notice,setNotice]=useState('');
  const key=useRef(crypto.randomUUID()),description=useRef(null);
  const change=(k,v)=>{setNotice('');mark(true);set(old=>({...old,[k]:v}));};
  const [submitAnother,setSubmitAnother]=useState(false);
  useEffect(()=>{
    if(!busy&&submitAnother&&notice)description.current?.focus();
  },[busy,submitAnother,notice]);
  const readonly=mode==='Consultar',cancel=mode==='Cancelar';
  const select=([k,label,table])=>{
    const filters=o=>o.ativo&&(table!=='tipos_pagamento'||o.imediato&&!o.exige_cartao)&&(table!=='categorias'||o.natureza==='Despesa');
    const options=refs[table].filter(filters);
    return <MonettaLookup key={k} entity={table} allowCreate allowEdit filters={filters}
      createLabel={table==='contrapartes'?'Novo credor':undefined}
      initialCreateValues={table==='tipos_pagamento'?{imediato:true}:undefined} label={label} required={k!=='contraparte_id'} options={options}
      value={(k==='categoria_id'?category.categoria:values[k])??''} onChange={(v,option)=>{
        if(k==='categoria_id')category.manual(v);
        if(k==='contraparte_id')category.escolher(v,option);
        change(k,v);
      }}/>;
  };
  async function submit(e){
    e.preventDefault();
    const outro=e.nativeEvent.submitter?.value==='outro';
    if(!begin())return;setSubmitAnother(outro);fail('');
    try{
      const body=cancel?{id:row.id,versao:row.versao,justificativa:values.justificativa}:
        {...Object.fromEntries(['descricao','data','conta_id','pagamento_id','contraparte_id','observacoes'].map(k=>[k,values[k]||''])),
          valor:values.valor.trim().replace(',','.'),categoria_id:category.categoria,id:row.id,versao:row.versao};
      const result=await api('financeiro/'+(cancel?'cancelar_compra':row.id?'alterar_compra':'comprar_vista'),'POST',{...body,chave:key.current});
      const message=cancel?'Compra cancelada.':savedCompetencyMessage('Compra salva.',values.data,competencia);
      if(outro){
        setNotice(message);
        set({data:values.data,conta_id:values.conta_id,pagamento_id:values.pagamento_id,valor:''});
        category.manual('');mark(false);key.current=crypto.randomUUID();
      }
      saved(outro,result,message, cancel?undefined:values.data);
    }catch(ex){fail(ex.message);}finally{end();}
  }
  return <RecordDialog title={mode+' compra à vista'} onClose={close} dirty={dirty} busy={busy} actions={(form,exit)=>[
      !row.id&&{action:'saveAndNew',type:'submit',form,value:'outro',loading:busy&&submitAnother,'data-save-shortcut':'new'},
      !readonly&&{action:cancel?'cancelOperation':'save',label:cancel?'Confirmar cancelamento':undefined,type:'submit',form,
        loading:busy&&!submitAnother,'data-save-shortcut':cancel?undefined:'save'},
      {action:readonly?'close':'cancel',onClick:exit},
    ]} shortcuts={!cancel&&!readonly}>{(_,formId)=>
    <Stack component="form" id={formId} gap={3} onSubmit={submit}>
    {!row.id&&<button hidden type="submit" disabled={busy}/>}
    {readonly||cancel?<><Typography>{row.descricao} · {money(row.valor)} · {dateBR(row.data)}</Typography>
      {campos.map(([k,label,t])=><Typography key={k}>{label} · {refs[t].find(o=>o.id===row[k])?.nome||'Sem seleção'}</Typography>)}
      {row.observacoes&&<Typography>{row.observacoes}</Typography>}
      {cancel&&<>
        <Alert severity="warning">O cancelamento estorna o débito da compra na conta financeira e mantém o histórico.</Alert>
        <TextField required label="Justificativa do cancelamento" onChange={e=>change('justificativa',e.target.value)}/>
      </>}</>:
      <><TextField autoFocus inputRef={description} required label="Descrição" value={values.descricao||''} onChange={e=>change('descricao',e.target.value)}/>
      {campos.slice(0,2).map(select)}
      <TextField required label="Valor (R$)" value={values.valor} onChange={e=>change('valor',e.target.value)} slotProps={{htmlInput:{inputMode:'decimal'}}}/>
      {campos.slice(2).map(select)}
      <TextField type="date" required label="Data" value={values.data} onChange={e=>change('data',e.target.value)} slotProps={{inputLabel:{shrink:true}}}/>
      <TextField label="Observação" multiline value={values.observacoes||''} onChange={e=>change('observacoes',e.target.value)}/></>}
    <Feedback error={error} notice={notice}/>
    </Stack>}</RecordDialog>;
}
export default function ComprasVista({api,user}){
  const [refs,references]=useState({}),[revision,refresh]=useState(0);
  const [competencia,setCompetencia]=useCompetencia(user,'compras-vista');
  const query=new URLSearchParams(competencyParams(competencia)).toString();
  const list=useFinancialQuery(api,'financeiro/compras-vista'+(query?'?'+query:''),revision);
  const [action,open]=useState(null);
  const {filters,applyFilters,pageResetKey}=useFilters();
  const [busy,working]=useState(true),[error,fail]=useState(''),[notice,msg]=useState('');
  const [recordChange,reportChange]=useMonettaGridChange();
  const reload=()=>{working(true);refresh(n=>n+1);};
  useEffect(()=>{
    let live=true;working(true);fail('');
    Promise.all(campos.map(([, ,t])=>api('cadastros/'+t+'/opcoes')))
      .then(options=>{if(live)references(Object.fromEntries(campos.map(([, ,t],i)=>[t,options[i]])));})
      .catch(ex=>{if(live)fail(ex.message);}).finally(()=>{if(live)working(false);});
    return ()=>{live=false;};
  },[api,revision]);
  const rows=(list.data??[]).filter(r=>matchesCompetency(r.competencia??r.data,competencia)&&(!filters.de||r.data>=filters.de)&&(!filters.ate||r.data<=filters.ate)
    &&campos.every(([k])=>!filters[k]||filters[k]===r[k]));
  const writable=user.perfil!=='Consulta';
  const columns=[{key:'descricao',label:'Descrição',compact:true},{key:'data',label:'Data',render:r=>dateBR(r.data)},
    ...campos.map(([key,label,t])=>({key,label,accessor:r=>refs[t]?.find(o=>o.id===r[key])?.nome})),
    {key:'valor',label:'Valor',render:r=>money(r.valor)},{key:'situacao',label:'Situação',accessor:r=>r.estorno_id?'Cancelada':'Paga'}];
  return <Page title="Compras à Vista" actions={<MonettaCompetenciaFilter value={competencia} onChange={setCompetencia}/>}>
    <Feedback error={error||list.error} notice={notice} clear={()=>msg('')}/>
    <MonettaGrid gridId="compras-vista" label="Compras à Vista" columns={columns} rows={rows}
      pageResetKey={pageResetKey+':'+query} emptyMessage="Nenhuma compra no período consultado."
      loading={busy||list.loading} error={error||list.error} onRefresh={reload}
      searchFields={[{key:'observacoes',label:'Observações'}]}
      renderSummary={filtered=><Typography variant="h2" sx={{p:2}}>Total das compras · {totalOf(filtered.filter(r=>!r.estorno_id),'valor')}</Typography>}
      recordChange={recordChange} onAdd={writable?()=>open({mode:'Incluir'}):undefined}
      recordActions={{addLabel:'Nova compra',addDisabledReason:error||list.error?'Recarregue a lista para continuar.':busy?'Aguarde os dados do formulário.':undefined,
        edit:writable?(row=>row.estorno_id?'Esta compra foi cancelada.':'Esta compra está conciliada.'):false,
        defaultAction:writable?undefined:'view'}}
      actions={row=>[
        {id:'view',label:'Consultar',run:()=>open({mode:'Consultar',row})},
        ...(writable&&!row.estorno_id&&!row.conciliacao_id?[
          {id:'edit',label:'Alterar',run:()=>open({mode:'Alterar',row})},
          {label:'Cancelar compra',run:()=>open({mode:'Cancelar',row})},
        ]:[]),
      ]}
      toolbarBeforeRefresh toolbar={
        <FilterDialog values={filters} onApply={applyFilters}>
          {(draft,change)=><>
            <FormRow>{['de','ate'].map((k,i)=><TextField key={k} type="date" value={draft[k]??''} label={i?'Até':'De'}
              slotProps={{inputLabel:{shrink:true}}} onChange={e=>change(k,e.target.value)}/>)}</FormRow>
            <FormRow>{campos.map(([k,label,t])=><MonettaLookup key={k} entity={t} filters={()=>true} label={label} options={refs[t]} loading={busy}
              value={draft[k]??''} onChange={v=>change(k,v)}/>)}</FormRow>
          </>}
        </FilterDialog>
      }/>
    {action&&<Form {...{api,refs,action,competencia}} close={()=>open(null)} saved={(outro,result,message,day)=>{
      if(!outro){open(null);reportChange(action.mode==='Incluir'?'insert':'edit',result?.id);}
      msg(day?<CompetenciaSavedNotice message={message} day={day} value={competencia} onChange={next=>{setCompetencia(next);msg('Compra salva.');}}/>:message);reload();
    }}/>}
    </Page>;
}
