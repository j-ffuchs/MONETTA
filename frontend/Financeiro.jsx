import {useFinancialQuery} from './useFinancialQuery.js';
import {useMonettaActionState} from './ui/useMonettaActionState.js';
import {useCategoriaCredor} from './useCategoriaCredor.js';
import {invoiceMonthLabel} from './invoiceReference.js';
import React,{useEffect,useRef,useState} from 'react';
import {Alert,Button,Checkbox,FormControlLabel,Paper,Stack,TextField,Typography} from '@mui/material';
import {Link,useNavigate,useSearchParams} from 'react-router-dom';
import {MonettaGrid,useMonettaGridChange,useMonettaGridCheckRefresh} from './shared/components/3TonDataGrid/MonettaGrid.jsx';
import {applyCheckboxSelection} from './shared/components/3TonDataGrid/utils/checkboxSelection';
import {Status} from './ui/Status.jsx';
import {DeleteDialog,Feedback,FormRow,Page,RecordDialog} from './ui/Page.jsx';
import {competencyParams,matchesCompetency,savedCompetencyMessage} from './competencia.js';
import {CompetenciaSavedNotice,MonettaCompetenciaFilter,useCompetencia} from './ui/MonettaCompetenciaFilter.jsx';
import {FilterDialog,useFilters} from './ui/FilterDialog.jsx';
import {useLookupChanges} from './ui/LookupModalProvider.jsx';
import {MonettaLookup} from './ui/MonettaLookup.jsx';
import {today,dateBR,money,Select} from './CamposFinanceiros.jsx';
import {MemoriaReceita} from './recorrencia/CamposReceita.jsx';
import {endpoint as recurrenceEndpoint,incomeEndpoint,FormularioRecorrencia} from './recorrencia/Formulario.jsx';

const recurrenceId=row=>row.receita_recorrente_id??row.recorrencia_id;
const recurrencePath=row=>'/movimentacoes/'+(row.receita_recorrente_id?'receitas':'despesas')+'-recorrentes?recorrencia='+recurrenceId(row);

export {today,dateBR,money} from './CamposFinanceiros.jsx';
const amount=s=>String(s||'0').trim().replace(',','.');
export function totalOf(rows,key){
  return money(decimalMoney(rows.reduce((total,row)=>total+centsMoney(row[key]??'0'),0n)));
}
export function centsMoney(value){
  const normalized=amount(value);
  if(!/^-?\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const [whole,fraction='']=normalized.replace('-','').split('.');
  return (BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0')))*(normalized.startsWith('-')?-1n:1n);
}
export function decimalMoney(cents){
  const abs=cents<0n?-cents:cents;
  return (cents<0n?'-':'')+String(abs/100n)+'.'+String(abs%100n).padStart(2,'0');
}
export const lookups=['contas_financeiras','categorias','tipos_pagamento','contrapartes','centros_custo','tags','cartoes_credito'];
const movementId=row=>row.cartao_id?'cartao-'+row.id:row.id;
const pendingReconciliation=row=>!row.conciliacao_id;
function Input({label,name,type='text',defaultValue,required=true,autoFocus=false}){
  return <TextField {...{label,name,type,defaultValue,required,autoFocus}} slotProps={{inputLabel:{shrink:true}}}/>;
}
export function Entry(props){
  const [sequence,next]=useState(0),[notice,setNotice]=useState('');
  return <EntryForm key={sequence} {...props} notice={notice} clearNotice={()=>setNotice('')} done={(message,another,result,day)=>{
    if(props.competencia)message=savedCompetencyMessage(message,day,props.competencia);
    if(another){setNotice(message);next(current=>current+1);}
    props.done(message,another,result,day);
  }}/>;
}
function EntryForm({api,refs,action,close,done,notice,clearNotice,repeat=false}){
  const {busy,begin,end}=useMonettaActionState();
  const {type,row={},natureza=row.natureza??'Despesa',titulo=false}=action;
  const editing=type==='alterar_documento', descriptive=editing&&row.edicao==='descritiva';
  const documentForm=type==='lancar'||(editing&&!descriptive);
  const settle=type==='liquidar',recurringIncome=settle&&!!row.receita_recorrente_id;
  const [key]=useState(()=>crypto.randomUUID()),[error,fail]=useState('');
  const [splits,count]=useState(row.rateios?.length||1),[instant,pay]=useState(false);
  const [method,chooseMethod]=useState(row.pagamento_id||(action.cartao?refs.tipos_pagamento.find(m=>m.ativo&&m.exige_cartao)?.id||'':''));
  const [submitAnother,setSubmitAnother]=useState(false);
  const paymentChanges=useLookupChanges('tipos_pagamento');
  const paymentById=id=>paymentChanges.get(id)??refs.tipos_pagamento.find(m=>m.id===id);
  const credit=!!paymentById(method)?.exige_cartao;
  const allowedPayment=r=>r.ativo&&(action.cartao?r.exige_cartao:(!titulo&&natureza==='Despesa')||!r.exige_cartao);
  const repeatable=repeat&&type==='lancar'&&!credit&&!instant;
  const [preview,showPreview]=useState(null);
  const [dirty,markDirty]=useState(false);
  const form=useRef(null);
  const credor=useCategoriaCredor(refs,natureza,row.rateios?.[0]?.categoria_id,editing);
  const active=(k,existing=[])=>refs[k].filter(r=>r.ativo||existing.includes(r.id));
  const [requiresPreview,setRequiresPreview]=useState(credit&&!editing);
  const manualCycle=row.primeira_competencia?.slice(0,7)||'';
  function precisaPrevia(fields){
    if(!credit||descriptive) return false;
    if(!editing) return true;
    const [whole,fraction='']=fields.valor.replace(/^0+(?=\d)/,'').split('.');
    return whole+'.'+fraction.padEnd(2,'0')!==row.valor||fields.quantidade!==row.quantidade
      ||fields.cartao_id!==row.cartao_id||fields.ocorrencia!==row.ocorrencia
      ||fields.processamento!==(row.processamento||'')||fields.primeira_competencia!==manualCycle;
  }
  function changed(lookup={},option){
    clearNotice();markDirty(true);showPreview(null);
    if(documentForm){
      const fields={...Object.fromEntries(new FormData(form.current)),...lookup};
      fields.valor=amount(fields.valor);fields.quantidade=Number(fields.quantidade);
      const card=(lookup.pagamento_id&&option?option:paymentById(fields.pagamento_id))?.exige_cartao;
      setRequiresPreview(Boolean(card)&&(!credit||precisaPrevia(fields)));
    }
  }
  const lookupChanged=(name,update)=>(value,option)=>{
    update?.(value,option);
    changed({[name]:value},option);
  };
  async function submit(e){
    e.preventDefault();
    const another=repeatable&&e.nativeEvent.submitter?.value==='outro';
    const data=new FormData(e.currentTarget),b=Object.fromEntries(data);
    b.chave=key;
    if(action.origem)b.origem=action.origem;
    for(const k of ['valor','desconto','informado'])if(k in b)b[k]=amount(b[k]);
    if(documentForm){
      b.natureza=natureza;b.quantidade=Number(b.quantidade);b.previsto=b.estado==='Prevista';b.efetivar=instant&&!credit;
      b.tags=data.getAll('tag');
      b.rateios=Array.from({length:splits},(_,i)=>({categoria_id:b['categoria'+i],valor:splits===1?b.valor:amount(b['rateio'+i])}));
    }
    if(editing)b.versao=row.versao;
    if(type==='transferir')b.agendar=b.modo==='Agendar';
    if(row.id)b.id=row.id;
    if(type==='liquidar'||type==='cancelar'||type==='reprogramar')b.parcela_id=row.id;
    if(recurringIncome)b.confirmar_integral=b.confirmar_integral==='on';
    if(type==='estornar')b.liquidacao_id=row.id;
    if(type==='conciliar'){b.movimentos=action.ids;b.conta_id=action.account;b.data=action.end;}
    if(!begin())return;setSubmitAnother(another);fail('');
    try{
      if(precisaPrevia(b)){
        b.efetivar=false;b.previsto=false;
        if(!preview){showPreview(await api('cartoes/previa','POST',b));return;}
        b.previa=preview.map(p=>[p.competencia,p.vencimento,p.valor,p.fechamento]);
      }
      const r=await api('financeiro/'+type,'POST',b);done(type==='conciliar'?'Conciliação registrada. Diferença '+money(r.diferenca):editing?'Documento alterado.':'Operação registrada.',another,r,type==='lancar'?(titulo?b.vencimento:b.competencia):undefined);}
    catch(ex){if(!ex.uncertain)showPreview(null);fail(ex.message);}finally{end();}
  }
  const account=(name,label,required=true)=><MonettaLookup name={name} label={label} required={required} onChange={lookupChanged(name)}
    entity="contas_financeiras" allowCreate={documentForm} filters={a=>a.ativo&&(!recurringIncome||Boolean(a.beneficio)===(row.natureza_receita==='Benefício'))}
    defaultValue={documentForm||settle?row.conta_id??'':undefined}
    options={active('contas_financeiras',editing?[row.conta_id]:[])
      .filter(a=>!recurringIncome||Boolean(a.beneficio)===(row.natureza_receita==='Benefício'))}/>;
  const previewing=credit&&requiresPreview&&!preview;
  const intent=previewing?'view':({liquidar:natureza==='Receita'?'receive':'pay',estornar:'reverse',
    cancelar:'cancelOperation',cancelar_transferencia:'cancelOperation',transferir:'transfer',efetivar_transferencia:'transfer',
    lancar:'save',alterar_documento:'save'}[type]??'confirm');
  return <RecordDialog title={action.title} onClose={close} busy={busy} dirty={dirty} actions={(form,close)=>[
    repeatable&&{action:'saveAndNew',type:'submit',form,value:'outro',loading:busy&&submitAnother,'data-save-shortcut':'new'},
    {action:intent,label:previewing?'Ver prévia':type==='cancelar_transferencia'?'Cancelar transferência':undefined,type:'submit',form,loading:busy&&!submitAnother,'data-save-shortcut':intent==='save'&&!credit&&!instant?'save':undefined},
    {action:'cancel',onClick:close},
  ]} shortcuts>{(_,formId)=><Stack component="form" id={formId} ref={form} onChange={()=>changed()} onSubmit={submit} spacing={3} sx={{pt:1}}>
  {repeatable&&<button hidden type="submit" disabled={busy}/>}
  {!documentForm&&!editing&&row.descricao&&<Typography>{row.descricao}</Typography>}
  {descriptive&&<Alert severity="info">{row.impedimento} Você pode alterar os dados de identificação e as observações.</Alert>}
  {(documentForm||descriptive)&&<Input name="descricao" label="Descrição" defaultValue={row.descricao} autoFocus/>}
  {(documentForm||descriptive)&&(titulo||row.identificador_documento||row.referencia)&&<FormRow>
    <Input name="identificador_documento" label="Identificador do documento" required={false} defaultValue={row.identificador_documento}/>
    <Input name="referencia" label="Número do documento ou referência" required={false} defaultValue={row.referencia}/>
  </FormRow>}
  {documentForm&&<>
    {!credit&&account('conta_id',titulo?'Conta financeira prevista':'Conta financeira',instant)}
    <MonettaLookup name="pagamento_id" entity="tipos_pagamento" allowCreate filters={allowedPayment}
      initialCreateValues={{exige_cartao:!!action.cartao}} label={titulo?(natureza==='Receita'?'Meio de recebimento previsto':'Meio de pagamento previsto'):'Meio de pagamento ou recebimento'}
      required={instant||!!action.cartao} value={method} onChange={lookupChanged('pagamento_id',chooseMethod)}
      options={active('tipos_pagamento',[row.pagamento_id]).filter(r=>action.cartao?r.exige_cartao:(!titulo&&natureza==='Despesa')||!r.exige_cartao)}/>
    <Input name="valor" label="Valor total (R$)" defaultValue={row.valor}/>
    <MonettaLookup name="contraparte_id" entity="contrapartes" allowCreate allowEdit
      createLabel={natureza==='Receita'?'Nova fonte pagadora':'Novo credor'}
      initialCreateValues={{papel:natureza==='Receita'?'Pagador':'Credor'}}
      label={titulo?(natureza==='Receita'?'Fonte pagadora':'Credor'):'Credor ou pagador'} defaultValue={row.contraparte_id||''}
      onChange={lookupChanged('contraparte_id',credor.escolher)} options={active('contrapartes',[row.contraparte_id])}/>
    {Array.from({length:splits},(_,i)=><Stack key={i} gap={1}>
      <MonettaLookup entity="categorias" allowCreate allowEdit filters={r=>r.ativo&&r.natureza===natureza}
        initialCreateValues={{natureza}} name={'categoria'+i} label={splits===1?'Categoria':'Categoria '+(i+1)} required
        onChange={lookupChanged('categoria'+i,i===0?credor.manual:undefined)}
        {...(i===0?{value:credor.categoria??''}:{defaultValue:row.rateios?.[i]?.categoria_id||''})}
        options={active('categorias',row.rateios?.map(r=>r.categoria_id)).filter(r=>r.natureza===natureza)}/>
      {splits>1&&<Input name={'rateio'+i} label={'Valor do rateio '+(i+1)} defaultValue={row.rateios?.[i]?.valor}/>}
    </Stack>)}
    <Stack direction="row"><Button onClick={()=>{count(splits+1);markDirty(true);}}>Adicionar rateio</Button>{splits>1&&<Button onClick={()=>{count(splits-1);markDirty(true);}}>Remover último</Button>}</Stack>
    <FormRow columns={credit?2:3}>
      <Input name="ocorrencia" label="Data da ocorrência" type="date" defaultValue={row.ocorrencia||today()}/>
      <Input name="competencia" label="Data da competência" type="date" defaultValue={row.competencia||today()}/>
      {!credit&&<Input name="vencimento" label="Primeiro vencimento" type="date" defaultValue={row.parcelas?.[0]?.vencimento||today()}/>}
    </FormRow>
    {credit?<><MonettaLookup entity="cartoes_credito" allowCreate name="cartao_id" label="Cartão" defaultValue={row.cartao_id||action.cartao||''} required options={active('cartoes_credito',[row.cartao_id])} onChange={lookupChanged('cartao_id')}/>
      <Input name="processamento" label="Processamento (opcional)" type="date" required={false} defaultValue={row.processamento||''}/>
      <Input name="primeira_competencia" label="Primeiro ciclo manual (opcional)" type="month" required={false} defaultValue={manualCycle}/>
      <Input name="motivo_ciclo" label="Motivo da atribuição manual" required={false} defaultValue={row.motivo_ciclo||''}/>
    </>:null}
    <Input name="quantidade" label="Quantidade de parcelas" type="number" defaultValue={row.quantidade||1}/>
    <MonettaLookup entity="centros_custo" allowCreate allowEdit name="centro_id" label="Centro de custos" defaultValue={row.centro_id||''} options={active('centros_custo',[row.centro_id])} onChange={lookupChanged('centro_id')}/>
    <MonettaLookup entity="tags" allowCreate name="tag" label="Tags" multiple defaultValue={row.tags?.map(t=>t.id)}
      options={active('tags',row.tags?.map(t=>t.id))} onChange={()=>changed()}/>
    {!credit&&!editing&&!titulo&&<><TextField select name="estado" label="Situação inicial" defaultValue="Pendente" slotProps={{select:{native:true},inputLabel:{shrink:true}}}><option>Pendente</option><option>Prevista</option></TextField>
    <FormControlLabel control={<Checkbox checked={instant} onChange={e=>pay(e.target.checked)}/>} label={natureza==='Receita'?'Receber agora':'Pagar agora'}/>
    {instant&&<Input name="data" label="Data efetiva" type="date" defaultValue={today()}/>}</>}
  </>}
  {(documentForm||descriptive)&&<Input name="observacoes" label="Observações" required={false} defaultValue={row.observacoes||''}/>}
  {settle&&<>
    <Typography>{recurringIncome?'Previsto '+money(row.valor)+' · ':''}Pendente {money(row.pendente)}</Typography>
    <Input name="valor" label={natureza==='Receita'?'Valor recebido nesta baixa (R$)':'Valor efetivo (R$)'} defaultValue={row.pendente}/>
    {natureza==='Despesa'&&<Input name="desconto" label="Desconto de antecipação (R$)" defaultValue="0"/>}
    {recurringIncome&&<FormControlLabel control={<Checkbox name="confirmar_integral" defaultChecked/>}
      label="Encerrar o recebimento, mesmo se houver diferença no valor"/>}
    {account('conta_id',natureza==='Receita'?'Conta de recebimento':'Conta da baixa')}
    <MonettaLookup name="pagamento_id" label={natureza==='Receita'?'Meio de recebimento':'Meio de pagamento'} required onChange={()=>changed()}
      defaultValue={row.pagamento_id??''} options={active('tipos_pagamento').filter(item=>!item.exige_cartao)}/>
  </>}
  {type==='transferir'&&<><Input name="descricao" label="Descrição"/>{account('origem','Conta de origem')}{account('destino','Conta de destino')}<Input name="valor" label="Valor (R$)"/><TextField select name="modo" label="Operação" defaultValue="Efetivar" slotProps={{select:{native:true},inputLabel:{shrink:true}}}><option>Efetivar</option><option>Agendar</option></TextField></>}
  {type==='ajustar'&&<>{account('conta_id','Conta do ajuste')}<Input name="valor" label="Diferença com sinal (R$)"/></>}
  {['liquidar','estornar','transferir','efetivar_transferencia','ajustar','reprogramar'].includes(type)&&<Input name="data" label={type==='reprogramar'?'Novo vencimento':settle&&natureza==='Receita'?'Data efetiva de recebimento':'Data'} type="date" defaultValue={today()}/>}
  {['estornar','cancelar','ajustar','reprogramar'].includes(type)&&<Input name="justificativa" label="Justificativa"/>}
  {type==='conciliar'&&<><Typography>{action.ids.length} movimento(s) conferido(s) até {dateBR(action.end)}. Saldo calculado {money(action.balance)}.</Typography><Input name="informado" label="Saldo informado pelo banco (R$)"/></>}
  {preview&&<Paper variant="outlined" sx={{p:3}}><Typography variant="h6">Prévia das faturas</Typography>{preview.map(p=><Typography key={p.numero}>Parcela {p.numero} · {invoiceMonthLabel(p.mes_referencia)} · {dateBR(p.vencimento)} · {money(p.valor)}</Typography>)}</Paper>}<Feedback error={error} notice={notice}/></Stack>}</RecordDialog>;
}
export function DocumentDetails({doc,close}){
  return <RecordDialog title={doc.descricao} onClose={close} actions={(_,exit)=>[
    recurrenceId(doc)&&{action:'view',label:'Visualizar recorrência de origem',component:Link,to:recurrencePath(doc)},
    {action:'close',onClick:exit},
  ]}>
    <Stack spacing={3}>
      <Stack direction="row" gap={2} alignItems="center" flexWrap="wrap">
        <Typography>{doc.natureza} · {money(doc.valor)} · {doc.pagamento}</Typography>
        <Status label={doc.receita_recorrente_id?doc.parcelas[0]?.situacao:doc.situacao}/>
        {recurrenceId(doc)&&<Status label="Recorrente"/>}
        {doc.receita_recorrente_id&&<Status label={doc.receita_recorrente_regra.natureza_receita}/>}
      </Stack>
      <Typography>Ocorrência {dateBR(doc.ocorrencia)} · Competência {dateBR(doc.competencia)}</Typography>
      {(doc.identificador_documento||doc.referencia)&&<Typography>{[doc.identificador_documento,doc.referencia].filter(Boolean).join(' · ')}</Typography>}
      {doc.processamento&&<Typography>Processamento {dateBR(doc.processamento)}</Typography>}
      {doc.primeira_competencia&&<Typography>Primeiro ciclo manual {doc.primeira_competencia.slice(0,7)} · {doc.motivo_ciclo}</Typography>}
      <Typography>{[doc.cartao||doc.conta,doc.contraparte,doc.centro,...doc.tags.map(t=>t.nome)].filter(Boolean).join(' · ')}</Typography>
      {doc.rateios.map(r=><Typography key={r.categoria_id}>{r.nome} · {money(r.valor)}</Typography>)}
      {doc.observacoes&&<Typography>{doc.observacoes}</Typography>}
      {doc.impedimento&&<Alert severity="info">{doc.impedimento}</Alert>}
      <Typography variant="h2">{doc.receita_recorrente_id?'Recebimento':doc.recorrencia_id?'Cobrança':'Parcelas'}</Typography>
      {doc.parcelas.map(p=><Paper key={p.id} variant="outlined" sx={{p:3}}>
        <Stack spacing={1}>
          <Stack direction="row" gap={2} alignItems="center" flexWrap="wrap">
            <Typography fontWeight={700}>{recurrenceId(doc)?money(p.valor):`Parcela ${p.numero}/${doc.quantidade} · ${money(p.valor)}`}</Typography>
            <Status label={p.situacao}/>
          </Stack>
          <Typography variant="body2">{doc.receita_recorrente_id?'Previsto para':'Vencimento'} {dateBR(p.vencimento)} · Pendente {money(p.pendente)}</Typography>
          {doc.receita_recorrente_id&&<Typography variant="body2">Recebido {money(p.baixado)}</Typography>}
          {p.fatura_id&&<Stack direction="row" gap={2} alignItems="center" flexWrap="wrap">
            <Typography variant="body2">Fatura {invoiceMonthLabel(p.mes_referencia_fatura)} · #{p.fatura_id}</Typography>
            <Status label={p.situacao_fatura}/>
          </Stack>}
        </Stack>
      </Paper>)}
      {doc.receita_recorrente_memoria&&<MemoriaReceita data={doc.receita_recorrente_memoria}/>}

    </Stack>
  </RecordDialog>;
}
function MovementsPage({api,user,view,title,openNew=false}){
  const writable=user.perfil!=='Consulta';
  const administrator=user.perfil==='Administrador';
  const ledger=view==='extrato'||view==='conciliacao', reconciliation=view==='conciliacao';
  const transfer=view==='transferencias', nature=!ledger&&!transfer?view:null;
  const expenses=nature==='Despesa';
  const [query,setQuery]=useSearchParams();
  const navigate=useNavigate();
  const recurrenceFilter=nature?query.get('recorrencia'):null;
  const newAction=transfer?{type:'transferir',title:'Nova transferência'}:{type:'lancar',title:'Nova '+view.toLowerCase(),natureza:view};
  const [refs,setRefs]=useState(null),[action,open]=useState(openNew&&writable?newAction:null);
  const [referenceError,fail]=useState(''),[notice,msg]=useState('');
  const [defaults]=useState(()=>({account:'',start:'',end:ledger?today():'',status:'',recurrence:''}));
  const {filters,applyFilters,pageResetKey}=useFilters(defaults);
  const {account,start,end,status}=filters;
  const [competencia,setCompetencia]=useCompetencia(user,'movimentos-'+view);
  const competencyQuery=nature?new URLSearchParams({...competencyParams(competencia),...(!expenses&&{natureza:nature})}).toString():'';
  const [checked,check]=useState(()=>new Set()),[revision,refresh]=useState(0);
  const [history,detail]=useState(null),[doc,documento]=useState(null);
  const [documentRequest,requestDocument]=useState(()=>nature&&query.get('documento')?{id:query.get('documento'),edit:writable&&query.get('editar')==='1'}:null);
  const [documentError,failDocument]=useState(''),[series,setSeries]=useState(null);
  const [deletion,requestDeletion]=useState(null),[deleteError,failDeletion]=useState('');
  const {busy:deleting,begin:beginDelete,end:endDelete}=useMonettaActionState();
  const [recordChange,reportChange]=useMonettaGridChange();
  const endpoint=ledger?'extrato?'+new URLSearchParams({conta:account,ate:end,de:start}):transfer?'transferencias':(expenses?'despesas':'parcelas')+(competencyQuery?'?'+competencyQuery:'');

  useEffect(()=>{
    let live=true;fail('');
    Promise.all(lookups.map(async key=>[key,await api('cadastros/'+key+'/opcoes')]))
      .then(pairs=>{if(live)setRefs(Object.fromEntries(pairs));}).catch(ex=>{if(live)fail(ex.message);});
    return()=>{live=false;};
  },[api,revision]);
  const {data,loading,error:queryError}=useFinancialQuery(api,'financeiro/'+endpoint,revision);
  const error=queryError||referenceError;
  useEffect(()=>{check(new Set());},[view,account]);
  useMonettaGridCheckRefresh(check,{rows:reconciliation?data?.rows:undefined,loading,queryKey:endpoint,
    complete:!start&&!end,eligible:pendingReconciliation,getRowId:movementId});
  useEffect(()=>{
    if(!documentRequest) return;
    let live=true;
    api('financeiro/documentos/'+documentRequest.id).then(async value=>{
      const rule=documentRequest.edit&&recurrenceId(value)?await api((value.receita_recorrente_id?incomeEndpoint:recurrenceEndpoint)+'/'+recurrenceId(value)):null;
      if(live){setSeries(rule);documento(value);}
    })
      .catch(ex=>{if(live)failDocument(ex.message);});
    return()=>{live=false;};
  },[api,documentRequest]);

  function launch(type,caption,row,extra){open({type,title:caption,row,...extra});}
  function readDocument(row,edit=false){
    documento(null);failDocument('');requestDocument({id:row.documento_id,edit});
  }
  function deleteRecord(row){
    failDeletion('');requestDeletion(row);
  }
  async function confirmDeletion(){
    const path=transfer?'transferencias/'+deletion.id:'documentos/'+deletion.documento_id;
    if(!beginDelete())return;
    failDeletion('');
    try{
      await api('financeiro/'+path,'DELETE',transfer?undefined:{versao:deletion.versao});
      reportChange('delete',movementId(deletion));
      requestDeletion(null);msg(transfer?'Transferência excluída definitivamente.':'Documento excluído definitivamente.');refresh(v=>v+1);
    }catch(ex){failDeletion(ex.message);}
    finally{endDelete();}
  }
  const raw=data?.rows??(Array.isArray(data)?data:[]);
  const ids=reconciliation?raw.filter(row=>!row.conciliacao_id&&checked.has(movementId(row))).map(row=>row.id):[];
  const signature=row=>row.descricao||'Abertura da conta';
  const rowStatus=row=>ledger?(row.conciliacao_id?'Conciliado':'Pendente de conciliação'):row.situacao;
  const rows=raw.filter(row=>{
    const day=row.data||row.vencimento;
    return (!nature||row.natureza===nature&&matchesCompetency(row.competencia,competencia))&&(!status||rowStatus(row)===status)
      &&(!recurrenceFilter||recurrenceId(row)===recurrenceFilter)
      &&(!start||day>=start)&&(!end||day<=end);
  });
  const name=id=>refs?.contas_financeiras.find(a=>a.id===id)?.nome??'—';
  const dates=ledger?'Data':transfer?'Data da transferência':expenses?'Compra / vencimento':'Recebimento previsto';
  const columns=[
    {key:'descricao',label:'Descrição',compact:true,accessor:signature,render:row=><Stack>
      <strong>{signature(row)}</strong>
      {row.cartao_id&&<Typography variant="caption" color="text.secondary">{[
        refs?.contrapartes.find(c=>c.id===row.contraparte_id)?.nome,row.categorias,row.pagamento,
      ].filter(Boolean).join(' · ')}</Typography>}
    </Stack>},
    {key:'data',label:dates,width:155,accessor:row=>row.data||row.vencimento,render:row=>dateBR(row.data||row.vencimento)},
    ledger?{key:'conta',label:'Conta / movimento',accessor:row=>name(row.conta_id)+' · '+row.natureza}:
      transfer?{key:'conta',label:'Origem → destino',accessor:row=>name(row.origem)+' → '+name(row.destino)}:
        {key:'numero',label:expenses?'Parcelas / cartão':'Parcela',width:expenses?140:80,valueType:'integer',render:row=>row.recorrencia_id?(row.cartao||'—'):row.cartao_id?
          <Stack><span>{row.cartao}</span><Typography variant="caption">{row.liquidadas}/{row.quantidade} liquidadas</Typography></Stack>:row.numero},
    {key:'valor',label:'Valor',align:'right',width:140,render:row=>money(row.valor)},
    ...(nature?[{key:'origem',label:'Origem',width:110,render:row=><Status label={row.origem}/>}]:[]),
    ...(nature==='Receita'?[{key:'conta_receita',label:'Conta prevista',accessor:row=>name(row.conta_id)},
      {key:'natureza_receita',label:'Natureza da receita',accessor:row=>row.natureza_receita??(refs?.contas_financeiras.find(a=>a.id===row.conta_id)?.beneficio?'Benefício':'Financeira')}]:[]),
    ...(ledger?[{key:'acumulado',label:'Saldo acumulado',align:'right',width:140,render:row=>money(row.acumulado)}]:
      nature?[{key:'pendente',label:'Pendente',align:'right',width:140,render:row=>money(row.pendente)},
        {key:'baixado',label:'Baixado',align:'right',width:140,render:row=>money(row.baixado)}]:[]),
    {key:'situacao',label:'Situação',width:150,accessor:rowStatus,render:row=><Status label={rowStatus(row)}/>},
    ...(reconciliation&&writable?[{key:'selecionado',label:'Conferir',width:116,minWidth:112,
      searchable:false,exportable:false,copyable:false,sortable:false,filterable:false,groupable:false,hideable:false,
      checkbox:{kind:'selection',isRowVisible:row=>Boolean(account)&&!row.conciliacao_id,
        isChecked:(_row,id)=>checked.has(id),rowLabel:row=>'Conferir movimento '+row.id,
        header:{showCounter:true},onChange:change=>check(previous=>applyCheckboxSelection(previous,change))}}]:[]),
  ];
  const recordActions=row=>{
    if(transfer) return writable&&row.situacao==='Agendada'?[
      {label:'Efetivar',run:()=>launch('efetivar_transferencia','Efetivar transferência',row)},
      {label:'Cancelar agendamento',run:()=>launch('cancelar_transferencia','Cancelar agendamento',row)},
      ...(administrator?[{id:'delete',label:'Excluir definitivamente',run:()=>deleteRecord(row)}]:[]),
    ]:[];
    const actions=[{id:'view',label:row.cartao_id&&!row.recorrencia_id?'Visualizar parcelas':'Ver documento',run:()=>readDocument(row)}];
    if(recurrenceId(row))actions.push({label:'Visualizar recorrência de origem',run:()=>navigate(recurrencePath(row))});
    if(writable&&(recurrenceId(row)?row.edicao==='integral':row.edicao)) actions.push({id:'edit',label:'Alterar',run:()=>readDocument(row,true)});
    if(administrator&&!recurrenceId(row)&&row.edicao==='integral') actions.push({id:'delete',label:'Excluir definitivamente',run:()=>deleteRecord(row)});
    if(row.cartao_id) return actions;
    actions.push(
      {id:'history',label:'Histórico de baixas',run:async()=>{try{detail(await api('financeiro/baixas/'+row.id));}catch(ex){fail(ex.message);}}},
    );
    if(writable&&Number(row.pendente)>0){
      const settleLabel=row.receita_recorrente_id?'Confirmar recebimento':nature==='Receita'?'Receber parcela':'Pagar parcela';
      actions.push({id:nature==='Receita'?'receive':'pay',label:settleLabel,toolbar:true,run:()=>launch('liquidar',settleLabel,row)});
      if(!Number(row.baixado))actions.push({label:'Cancelar residual',run:()=>launch('cancelar','Cancelar saldo pendente',row)});
      if(!recurrenceId(row)&&row.vencimento>=today()&&!Number(row.baixado))actions.push({label:'Reprogramar',run:()=>launch('reprogramar','Alterar vencimento',row)});
    }
    return actions;
  };
  const statuses=ledger?['Conciliado','Pendente de conciliação']:transfer?['Agendada','Efetivada','Cancelada']:
    ['Prevista','Pendente','Parcial',...(expenses?['Parcialmente paga']:['Sem crédito']),'Vencida',nature==='Receita'?'Recebida':'Paga','Cancelada'];
  function applyMovementFilters({recurrence,...next}){
    applyFilters(next);
    if(recurrenceFilter&&!recurrence){
      const params=new URLSearchParams(query);
      params.delete('recorrencia');
      setQuery(params);
    }
  }
  return <Page title={title} actions={nature&&<MonettaCompetenciaFilter value={competencia} onChange={setCompetencia}/>}>
    <Feedback error={error} notice={notice} clear={()=>msg('')}/>
    {ledger&&data&&<Stack direction={{xs:'column',sm:'row'}} gap={3} flexWrap="wrap">
      <Paper variant="outlined" sx={{p:3}}><Typography variant="caption" color="text.secondary">Saldo em {dateBR(end||today())}</Typography><Typography variant="h2">{money(data.saldo)}</Typography></Paper>
      {!account&&[['saldo_livre','Saldo financeiro livre'],['saldo_beneficios','Saldo em benefícios'],['saldo_consolidado','Saldo consolidado']].map(([key,label])=>
        <Paper key={key} variant="outlined" sx={{p:3}}><Typography variant="caption" color="text.secondary">{label}</Typography>
          <Typography variant="h2" component="p">{money(data[key])}</Typography></Paper>)}
      {reconciliation&&account&&data.conciliacoes.slice(0,1).map(c=><Paper key={c.id} variant="outlined" sx={{p:3}}><Typography variant="caption">Última conferência · {dateBR(c.data)}</Typography><Typography>Banco {money(c.informado)} · Diferença {money(c.diferenca)}</Typography></Paper>)}
    </Stack>}
    <MonettaGrid gridId={'movimentos-'+view} label={title} columns={columns} rows={rows}
      getRowId={movementId} recordChange={recordChange} onAdd={writable&&!ledger?()=>open(newAction):undefined}
      recordActions={{addLabel:newAction.title,addDisabledReason:!refs?'Aguarde os dados do formulário.':undefined,
        edit:writable&&nature?(row=>row.impedimento||'A alteração está indisponível para este documento.'):false,
        defaultAction:!writable&&nature?'view':undefined,
        matchesInsert:nature?(row,id)=>row.documento_id===id:undefined,
        delete:administrator&&!ledger?(row=>transfer?'Somente transferências agendadas podem ser excluídas.'
          :recurrenceId(row)?'Exclusão de lançamento vinculado à recorrência indisponível.'
          :row.impedimento||'A exclusão exige um documento integralmente editável.'):false}}
      loading={loading} error={error} actions={ledger?undefined:recordActions}
      onRefresh={()=>refresh(v=>v+1)} defaultSorting={[{columnId:'data',direction:'desc'}]}
      pageResetKey={JSON.stringify([pageResetKey,recurrenceFilter,competencyQuery])}
      emptyMessage={nature?'Nenhum lançamento no período consultado.':undefined}
      searchFields={nature?[
        {key:'contraparte',label:expenses?'Credor':'Fonte pagadora',accessor:row=>refs?.contrapartes.find(c=>c.id===row.contraparte_id)?.nome},
        {key:'categorias',label:'Categoria'},
        ...(expenses?[{key:'conta',label:'Conta financeira',accessor:row=>row.conta_id?name(row.conta_id):null}]:[]),
        {key:'cartao',label:'Cartão'},
        {key:'pagamento',label:'Meio de pagamento',accessor:row=>row.pagamento??refs?.tipos_pagamento.find(p=>p.id===row.pagamento_id)?.nome},
        {key:'ocorrencia',label:'Data da ocorrência'},
        {key:'competencia',label:'Competência'},
        {key:'vencimento',label:'Vencimento'},
        {key:'observacoes',label:'Observações'},
      ]:[]}
      renderSummary={filtered=>nature&&data&&<Stack direction="row" gap={2} flexWrap="wrap" sx={{p:2}} aria-label="Total dos registros filtrados">
      {[['valor',expenses?'Valor dos registros':'Valor das parcelas'],['baixado','Baixado'],['pendente','Pendente']].map(([key,label])=>
        <Paper key={key} variant="outlined" sx={{p:3,flex:'1 1 130px'}}><Typography variant="caption" color="text.secondary">{label}</Typography>
          <Typography variant="h2">{totalOf(filtered,key)}</Typography></Paper>)}
      </Stack>}
      listActions={writable&&ledger?(reconciliation?[{id:'reconcile',label:`Conciliar selecionados (${ids.length})`,toolbar:true,
        disabledReason:!ids.length||!data?'Selecione os movimentos a conciliar.':undefined,
        onExecute:()=>launch('conciliar','Conciliação manual',undefined,{account,end:end||today(),ids,balance:data.saldo})}]:
        [{id:'adjust',label:'Ajustar saldo',toolbar:true,onExecute:()=>launch('ajustar','Ajuste de saldo')} ]):undefined}
      toolbarBeforeRefresh={Boolean(nature)} toolbar={<FilterDialog values={{...filters,recurrence:recurrenceFilter??''}} defaults={defaults} onApply={applyMovementFilters}>
          {(draft,change)=><>
            {ledger&&<MonettaLookup label="Conta do extrato" placeholder="Todas as contas" value={draft.account}
              onChange={value=>change('account',value)} options={refs?.contas_financeiras} loading={!refs&&!error}/>}
            <FormRow>
              <TextField type="date" label="De" value={draft.start} onChange={e=>change('start',e.target.value)} slotProps={{inputLabel:{shrink:true}}}/>
              <TextField type="date" label="Até" value={draft.end} onChange={e=>change('end',e.target.value)} slotProps={{inputLabel:{shrink:true}}}/>
            </FormRow>
            <Select label="Situação" emptyLabel="Todas" value={draft.status} onChange={e=>change('status',e.target.value)}
              options={statuses.map(nome=>({id:nome,nome}))}/>
            {recurrenceFilter&&<FormControlLabel label="Somente lançamentos da recorrência vinculada"
              control={<Checkbox checked={!!draft.recurrence} onChange={e=>change('recurrence',e.target.checked?recurrenceFilter:'')}/>}/>}
          </>}
        </FilterDialog>
      }/>
    {action&&refs&&<Entry api={api} refs={refs} competencia={nature?competencia:undefined} action={{...action,row:action.row||{}}} close={()=>open(null)} repeat={!!nature}
      done={(m,another,result,day)=>{
        if(!another){
          open(null);
          reportChange(['transferir','lancar'].includes(action.type)?'insert':'edit',result?.id);
        }
        msg(day&&nature?<CompetenciaSavedNotice message={m} day={day} value={competencia} onChange={next=>{setCompetencia(next);msg('Registro salvo.');}}/>:m);
        refresh(v=>v+1);
      }}/>}
    {documentRequest&&!doc&&<RecordDialog title="Documento financeiro" onClose={()=>requestDocument(null)}>
      {documentError?<Alert severity="error">{documentError}</Alert>:<Typography role="status">Carregando documento…</Typography>}

    </RecordDialog>}
    {documentRequest&&doc&&(documentRequest.edit&&series&&doc.edicao==='integral'&&refs?
      <FormularioRecorrencia {...{api,refs,series}} revenue={!!doc.receita_recorrente_id} occurrence={doc} close={()=>requestDocument(null)}
        done={()=>{reportChange('edit');requestDocument(null);msg(doc.receita_recorrente_id?'Receita recorrente alterada.':'Despesa recorrente alterada.');refresh(v=>v+1);}}/>:
      documentRequest.edit&&!recurrenceId(doc)&&doc.edicao&&refs?
      <Entry api={api} refs={refs} action={{type:'alterar_documento',title:'Alterar '+doc.natureza.toLowerCase(),row:doc}}
        close={()=>requestDocument(null)} done={m=>{reportChange('edit');requestDocument(null);msg(m);refresh(v=>v+1);}}/>:
      <DocumentDetails doc={doc} close={()=>requestDocument(null)}/>)}
    {deletion&&<DeleteDialog record={deletion.descricao} description={transfer?'A transferência agendada será removida.':
      deletion.cartao_id?'A compra e suas parcelas serão removidas. Os totais das faturas e o limite do cartão serão atualizados.':
        'O documento e todas as parcelas vinculadas serão removidos.'}
      onCancel={()=>requestDeletion(null)} onConfirm={confirmDeletion} busy={deleting} error={deleteError}/>}
    {history&&<RecordDialog title="Histórico de baixas" onClose={()=>detail(null)}><Stack spacing={2}>
      {!history.length&&<Typography>Nenhuma baixa registrada.</Typography>}
      {history.map(l=><Stack key={l.id}><Typography>{dateBR(l.data)} · {money(l.valor)} · Desconto {money(l.desconto)}</Typography>
        {l.estorno_id?'Estornada':l.conciliacao_id?'Conciliada':writable&&<Button onClick={()=>{detail(null);launch('estornar','Estornar baixa',l);}}>Estornar</Button>}</Stack>)}

    </Stack></RecordDialog>}
  </Page>;
}

export const ReceitasPage=props=><MovementsPage {...props} title="Receitas" view="Receita"/>;
export const DespesasPage=props=><MovementsPage {...props} title="Despesas" view="Despesa"/>;
export const TransferenciasPage=props=><MovementsPage {...props} title="Transferências" view="transferencias"/>;
export const ExtratoPage=props=><MovementsPage {...props} title="Extrato financeiro" view="extrato"/>;
export const ConciliacaoPage=props=><MovementsPage {...props} title="Conciliação bancária" view="conciliacao"/>;
