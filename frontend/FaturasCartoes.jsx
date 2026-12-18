import React,{useEffect,useState} from 'react';
import {Alert,Box,CircularProgress,List,ListItem,ListItemText,MenuItem,Stack,Tab,Tabs,TextField,Typography} from '@mui/material';
import {useSearchParams} from 'react-router-dom';
import {today} from './CamposFinanceiros.jsx';
import {OperacaoCartao} from './Cartoes.jsx';
import {DocumentDetails} from './Financeiro.jsx';
import {amount,cents,currency,decimal,invoiceValue,month,onlyForecast,ResumoFaturas} from './ResumoFaturas.jsx';
import {formatInvoiceReference,invoiceMonthLabel} from './invoiceReference.js';
import {invoiceReferenceColumn} from './ui/InvoiceReference.jsx';
import {MonettaGrid,useMonettaGridChange} from './shared/components/3TonDataGrid/MonettaGrid.jsx';
import {competencyParams,matchesCompetency,monthEnd,shiftMonth,validMonth} from './competencia.js';
import {CompetenciaSavedNotice,MonettaCompetenciaFilter,useCompetencia} from './ui/MonettaCompetenciaFilter.jsx';
import {FilterDialog,useFilters} from './ui/FilterDialog.jsx';
import {MonettaButton} from './ui/MonettaButton.jsx';
import {MonettaLookup} from './ui/MonettaLookup.jsx';
import {ConfirmDialog,Feedback,FormRow,Page,RecordDialog} from './ui/Page.jsx';
import {Status} from './ui/Status.jsx';
import {useMonettaActionState} from './ui/useMonettaActionState.js';
import {useFinancialQuery} from './useFinancialQuery.js';

const modes=['Detalhado','Consolidado','Híbrido'];
const states=['Prevista','Em aberto','Confirmada','Parcialmente paga','Paga','Vencida','Cancelada'];
const reconciliations=['Não conciliada','Conciliada','Com divergência'];
const dateFields=[['vencimento','Vencimento'],['fechamento','Fechamento'],['pagamento','Pagamento']];
const defaults={cartao:'',banco:'',situacao:'',modalidade:'',conciliacao:'',
  ...Object.fromEntries(dateFields.flatMap(([key])=>[[key+'De',''],[key+'Ate','']]))};
const money=(key,label,extra={})=>({key,label,valueType:'currency',...extra});
const dateCol=(key,label)=>({key,label,valueType:'date'});
const choices=(items,current)=>items?.filter(item=>item.ativo||item.id===current);
const valueOf=event=>Object.fromEntries(new FormData(event.currentTarget));
const area='cartoes/faturas';
const screenTitle='Faturas de Cartões';
const canPay=row=>row.estado!=='Cancelada'&&!row.divergente&&row.situacao_documental!=='Prevista'&&Number(row.saldo)>0;

function Select({label,items,empty,...props}){
  return <TextField select label={label} {...props}>{empty&&<MenuItem value="">{empty}</MenuItem>}
    {items.map(item=><MenuItem key={item} value={item}>{item}</MenuItem>)}</TextField>;
}
function Field({type='text',slotProps,...props}){
  return <TextField type={type} {...props} slotProps={{...(type!=='text'&&{inputLabel:{shrink:true}}),...slotProps}}/>;
}
function InvoiceFilter({filters,apply,refs}){
  return <FilterDialog values={filters} defaults={defaults} onApply={apply}
    validate={v=>dateFields.some(([key])=>v[key+'De']&&v[key+'Ate']&&v[key+'De']>v[key+'Ate'])?
      'A data inicial deve preceder a final.':''}>
    {(draft,change)=><>
      <FormRow><MonettaLookup label="Cartão" value={draft.cartao} onChange={v=>change('cartao',v)} options={refs?.cartoes_credito}/>
        <MonettaLookup label="Instituição financeira" value={draft.banco} onChange={v=>change('banco',v)} options={refs?.bancos}/></FormRow>
      {dateFields.map(([key,label])=><FormRow key={key}>{[['De','inicial'],['Ate','final']].map(([suffix,caption])=>
        <Field key={suffix} label={label+' '+caption} type="date" value={draft[key+suffix]}
          onChange={e=>change(key+suffix,e.target.value)}/>)}</FormRow>)}
      <Typography variant="body2" color="text.secondary">Um intervalo de vencimento substitui o mês selecionado.
        Ao filtrar apenas por fechamento ou pagamento, a consulta passa a abranger todos os vencimentos.</Typography>
      <FormRow columns={3}>{[['situacao','Situação',states],['modalidade','Modalidade',modes],['conciliacao','Conciliação',reconciliations]]
        .map(([key,label,items])=><Select key={key} label={label} items={items} empty="Todas" value={draft[key]} onChange={e=>change(key,e.target.value)}/>)}</FormRow>
    </>}
  </FilterDialog>;
}
function matches(row,filters){
  return (!filters.cartao||row.cartao_id===filters.cartao)&&(!filters.banco||row.banco_id===filters.banco)&&
    (!filters.modalidade||row.modalidade===filters.modalidade)&&(!filters.conciliacao||row.conciliacao===filters.conciliacao)&&
    (!filters.situacao||[row.situacao_documental,row.situacao_financeira,row.vencida?'Vencida':''].includes(filters.situacao));
}
function useCommand(api,saved){
  const {busy,begin,end}=useMonettaActionState();
  const [chave]=useState(()=>crypto.randomUUID()),[error,setError]=useState('');
  async function send(type,b){
    if(!begin())return;
    setError('');
    try{saved(await api('financeiro/'+type,'POST',{...b,chave}),b);}
    catch(e){setError(e.message);}finally{end();}
  }
  return {busy,send,error,setError};
}
const submitActions=(close,busy,label,action='save',disabled=false)=>(form,requestClose)=>[
  {action,label,form,type:'submit',loading:busy,disabled},
  {action:'cancel',onClick:requestClose??close},
];
async function filePayload(file){
  if(!file?.size)return undefined;
  if(file.size>2097152)throw Error('Selecione um documento de até 2 MB.');
  const conteudo=await new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(Error('Falha ao ler o documento.'));
    reader.readAsDataURL(file);
  });
  const known=['application/pdf','image/png','image/jpeg','text/plain','text/csv'].includes(file.type);
  return {nome:file.name,formato:known?file.type:'application/octet-stream',conteudo};
}
const fileTypes='.pdf,.png,.jpg,.jpeg,.txt,.csv';

function InvoiceForecastClassification({api,refs,row,close,saved}){
  const result=useFinancialQuery(api,area+'/'+row.id+'/classificacao-previsoes');
  if(!result.data)return <RecordDialog title="Classificação gerencial" onClose={close}>
    <Feedback error={result.error}/>
    {result.loading&&<CircularProgress aria-label="Carregando classificação" size={24}/>}
  </RecordDialog>;
  return <InvoiceClassificationEditor api={api} refs={refs} row={row} data={result.data} close={close} saved={saved}/>;
}

function InvoiceClassificationEditor({api,refs,row,data,close,saved}){
  const {busy,send,error}=useCommand(api,saved);
  const [items,setItems]=useState(()=>data.itens.map(item=>({...item,competencia:item.competencia.slice(0,7),key:crypto.randomUUID()})));
  const [dirty,mark]=useState(false);
  const allocated=items.reduce((sum,item)=>sum+(cents(item.valor)??0n),0n),available=cents(data.complemento)??0n;
  function change(next){mark(true);setItems(next);}
  function update(key,field,value){change(items.map(item=>item.key===key?{...item,[field]:value}:item));}
  return <RecordDialog title="Classificação gerencial da fatura" onClose={close} busy={busy} dirty={dirty}
    actions={submitActions(close,busy,'Salvar classificação','save',allocated>available)}>
    {(_,formId)=><Stack component="form" id={formId} gap={3} onSubmit={e=>{
      e.preventDefault();
      send('classificar_fatura_previsoes',{fatura_id:row.id,versao:data.versao,itens:items.map(item=>({
        categoria_id:item.categoria_id,competencia:item.competencia+'-01',valor:item.valor
      }))});
    }}>
      <Feedback error={error}/>
      <Typography color="text.secondary">As categorias informadas serão usadas no consumo das previsões financeiras.</Typography>
      <Typography>Complemento disponível {currency(data.complemento)} · Saldo sem classificação {currency(Number(available-allocated)/100)}</Typography>
      {data.revisar&&<Alert severity="warning">A composição mudou. Revise os valores para voltar a usar a classificação.</Alert>}
      {items.map(item=><Stack key={item.key} gap={1}>
        <FormRow>
          <MonettaLookup entity="categorias" allowCreate required label="Categoria"
            filters={r=>r.ativo&&r.natureza==='Despesa'} options={refs.categorias.filter(r=>r.natureza==='Despesa')}
            value={item.categoria_id} onChange={id=>update(item.key,'categoria_id',id)}/>
          <Field type="month" required label="Competência econômica" value={item.competencia}
            onChange={e=>update(item.key,'competencia',e.target.value)}/>
          <Field type="number" required label="Valor (R$)" value={item.valor} slotProps={{htmlInput:{min:'0.01',step:'0.01'}}}
            onChange={e=>update(item.key,'valor',e.target.value)}/>
        </FormRow>
        <MonettaButton action="delete" label="Remover classificação" disabled={busy}
          onClick={()=>change(items.filter(r=>r.key!==item.key))}/>
      </Stack>)}
      <MonettaButton action="add" label="Adicionar categoria" disabled={busy||items.length>=30}
        onClick={()=>change([...items,{key:crypto.randomUUID(),categoria_id:'',competencia:data.competencia.slice(0,7),valor:''}])}/>
    </Stack>}
  </RecordDialog>;
}

function Rateio({categories,items,setItems,target,defaultCategory}){
  const remaining=target-items.reduce((sum,item)=>sum+(cents(item.valor)??0n),0n);
  const update=(index,key,value)=>setItems(items.map((item,i)=>i===index?{...item,[key]:value}:item));
  function distribute(){
    const current=items.findIndex(item=>item.categoria_id===defaultCategory);
    if(current<0)setItems([...items,{key:crypto.randomUUID(),categoria_id:defaultCategory,valor:amount(remaining)}]);
    else update(current,'valor',amount((cents(items[current].valor)??0n)+remaining));
  }
  return <Stack spacing={2}>
    {items.map((item,i)=><FormRow key={item.key} columns={3}>
      <MonettaLookup entity="categorias" allowCreate allowEdit filters={r=>r.ativo&&r.natureza==='Despesa'} label={'Categoria do rateio '+(i+1)} required options={choices(categories,item.categoria_id)}
        value={item.categoria_id} onChange={v=>update(i,'categoria_id',v)}/>
      <Field label={'Valor do rateio '+(i+1)} value={item.valor} required onChange={e=>update(i,'valor',e.target.value)}/>
      <MonettaButton action="delete" label="Retirar linha" onClick={()=>setItems(items.filter((_,index)=>index!==i))}/>
    </FormRow>)}
    {items.length>0&&<Typography variant="body2">Saldo a distribuir {currency(amount(remaining))}</Typography>}
    <Stack direction="row" flexWrap="wrap" gap={2}>
      {items.length<30&&<MonettaButton action="add" variant="outlined" label="Adicionar rateio"
        onClick={()=>setItems([...items,{key:crypto.randomUUID(),categoria_id:'',valor:''}])}/>}
      {items.length>0&&remaining>0n&&defaultCategory&&<MonettaButton action="custom" label="Atribuir saldo à categoria padrão" onClick={distribute}/>}
    </Stack>
  </Stack>;
}
function InvoiceFields({item,refs,type,setType,initialType,formId,submit,dirty,error,busy,reference}){
  const [value,setValue]=useState((initialType==='Previsto'?item.valor_previsto:item.valor_informado??item.valor_confirmado??item.valor_previsto??
    (item.modalidade==='Detalhado'&&Number(item.detalhado)>0?item.detalhado:null))??'');
  const categories=refs?.categorias.filter(row=>row.natureza==='Despesa');
  const [category,setCategory]=useState(item.categoria_consolidada_id??categories?.find(c=>c.id===item.categoria_padrao_id&&c.ativo)?.id??'');
  const [rateios,setRateios]=useState(()=>item.rateios.map(item=>({...item,key:crypto.randomUUID()})));
  const target=cents(value),detailed=cents(item.detalhado)??0n,delta=target===null?null:target-detailed;
  const locked=item.estado==='Cancelada'||Number(item.pago)>0;
  const difference=delta===null?'':currency(amount(delta));
  function save(event){
    event.preventDefault();
    if(locked||busy)return;
    submit({...valueOf(event),tipo:type,valor:decimal(value),categoria_consolidada_id:category||undefined,
      rateios:rateios.map(({categoria_id,valor})=>({categoria_id,valor:decimal(valor)}))});
  }
  return <Stack id={formId} component="form" onSubmit={save} onChange={dirty} spacing={3}>
    {item.id&&<Typography variant="body2" color="text.secondary">Ciclo existente. A gravação atualiza esta fatura.</Typography>}
    <Status label={item.situacao_documental??'Em aberto'}/>
    {locked&&<Alert severity="warning">Ciclo indisponível para edição. Para corrigir uma fatura com baixa, estorne os pagamentos no histórico.</Alert>}
    <FormRow><Field label="Data de fechamento" name="fechamento" type="date" required defaultValue={item.fechamento} disabled={locked||item.estado==='Fechada'}/>
      <Field label="Data de vencimento" name="vencimento" type="date" required defaultValue={item.vencimento} disabled={locked||item.estado==='Fechada'}
        slotProps={reference?{htmlInput:{min:reference+'-01',max:monthEnd(reference)}}:undefined}/></FormRow>
    <FormRow><Select label="Tipo de lançamento" value={type} onChange={e=>setType(e.target.value)} disabled={locked}
      items={item.valor_confirmado!=null||item.estado==='Fechada'?['Confirmado','Rascunho']:['Previsto','Confirmado','Rascunho']}/>
      <Field label="Valor total informado (R$)" value={value} required onChange={e=>setValue(e.target.value)} disabled={locked}/></FormRow>
    <FormRow><Field label="Valor detalhado" value={currency(item.detalhado)} slotProps={{input:{readOnly:true}}}/>
      <Field label="Complemento consolidado" value={difference} slotProps={{input:{readOnly:true}}}/></FormRow>
    {delta<0n&&<Alert severity="warning">O total informado é menor que os lançamentos vinculados. Confira compras, créditos e estornos. Salve como rascunho para ajustar depois.</Alert>}
    {item.revisar_rateio&&<Alert severity="warning">O complemento mudou. Revise os valores do rateio antes de confirmar.</Alert>}
    {!locked&&type!=='Previsto'&&<MonettaLookup entity="categorias" allowCreate allowEdit filters={r=>r.ativo&&r.natureza==='Despesa'} label="Categoria do complemento" value={category} options={choices(categories,category)}
      required={type==='Confirmado'&&delta>0n} onChange={v=>{setCategory(v);dirty();}}/>}
    {!locked&&type==='Confirmado'&&(delta>0n||rateios.length>0)&&<Rateio items={rateios} categories={categories} defaultCategory={category} target={delta??0n}
      setItems={values=>{setRateios(values);dirty();}}/>}
    {item.valor_confirmado!=null&&!locked&&<Field label="Justificativa da alteração" name="justificativa" required/>}
    <Field multiline label="Observações" name="observacoes" defaultValue={item.observacoes??''} disabled={locked}/>
    {target!==null&&<Typography fontWeight={700}>Total {currency(amount(target))} · Saldo {currency(amount(target-(cents(item.pago)??0n)))}</Typography>}
    <Feedback error={error}/>
  </Stack>;
}
export function InvoiceEditor({api,refs,row,forecast,close,saved,central=false,initialMonth}){
  const [card,setCard]=useState(row?.cartao_id??''),[period,setPeriod]=useState(row?.mes_referencia??(row?'':initialMonth??month(today())));
  const initialType=forecast?'Previsto':row?.valor_informado!=null&&row?.valor_confirmado!==row?.valor_informado?'Rascunho':'Confirmado';
  const [type,setType]=useState(initialType),[dirty,setDirty]=useState(false);
  const target=row?{competencia:month(row.competencia)}:{mes_referencia:period};
  const preview=useFinancialQuery(api,card&&(row||period)?'cartoes/'+card+'/ciclo?'+new URLSearchParams(target):null,0);
  const item=preview.data;
  const {send,error,busy}=useCommand(api,saved);
  const locked=!item||preview.loading||item.estado==='Cancelada'||Number(item.pago)>0;
  const actualType=type==='Previsto'&&(item?.valor_confirmado!=null||item?.estado==='Fechada')?'Confirmado':type;
  return <RecordDialog title={row?'Alterar fatura':forecast?'Informar previsão':'Lançar fatura'} onClose={close} busy={busy} dirty={dirty} shortcuts
    actions={(form,requestClose)=>[{action:'save',type:'submit',form,loading:busy,disabled:locked,'data-save-shortcut':'save'},{action:'cancel',onClick:requestClose}]}>
    {(_,formId)=><Stack spacing={3} sx={{pt:1}}>
      <FormRow>
        <MonettaLookup entity="cartoes_credito" allowCreate label="Cartão de crédito" required readOnly={Boolean(row)} value={card} options={choices(refs?.cartoes_credito,card)}
          onChange={v=>{setCard(v);setDirty(true);}}/>
        <Field label="Mês de referência" type="month" value={period} disabled={Boolean(row)} onChange={e=>{setPeriod(e.target.value);setDirty(true);}}/>
      </FormRow>
      {preview.loading&&<CircularProgress size={24} aria-label="Consultando ciclo"/>}
      {item&&!preview.loading&&<InvoiceFields key={card+period} formId={formId} refs={refs} item={item} type={actualType} initialType={actualType}
        reference={target.mes_referencia}
        setType={v=>{setType(v);setDirty(true);}} dirty={()=>setDirty(true)} error={error} busy={busy}
        submit={b=>send('salvar_fatura',{...b,cartao_id:card,...target,revisao:item.revisao,detalhado:item.detalhado,
          fatura_id_esperada:item.id??null,ciclo_esperado:item.competencia,
          ...(central&&{origem:'Central Financeira'})})}/>}
      <Feedback error={preview.error}/>
    </Stack>}
  </RecordDialog>;
}

function ForecastBatch({api,refs,invoices,saved,close}){
  const [card,setCard]=useState(''),[items,setItems]=useState(()=>[{id:crypto.randomUUID(),mes_referencia:month(today()),valor:''}]);
  const [dirty,setDirty]=useState(false);
  const {send,error,busy}=useCommand(api,saved);
  const find=reference=>invoices.find(row=>row.cartao_id===card&&row.mes_referencia===reference);
  function update(id,key,value){
    setDirty(true);setItems(items.map(item=>item.id===id?{...item,[key]:value}:item));
  }
  return <RecordDialog title="Previsões de vários meses" onClose={close} busy={busy} dirty={dirty} actions={submitActions(close,busy,'Gravar previsões')}>
    {(_,formId)=><Stack spacing={3} sx={{pt:1}} component="form" id={formId} onSubmit={e=>{
      e.preventDefault();
      send('prever_faturas',{cartao_id:card,previsoes:items.map(({mes_referencia,valor})=>{
        const current=find(mes_referencia);
        return {mes_referencia,valor:decimal(valor),revisao:current?.revisao??0,detalhado:current?.detalhado??'0.00',
          fatura_id_esperada:current?.id??null};
      })});
    }}>
      <MonettaLookup label="Cartão de crédito" required value={card} options={choices(refs?.cartoes_credito,card)} onChange={v=>{setCard(v);setDirty(true);}}/>
      {items.map((item,i)=><Stack spacing={1} key={item.id}>
        <FormRow columns={items.length>1?3:2}>
          <Field label={'Mês de referência '+(i+1)} type="month" value={item.mes_referencia} required onChange={e=>update(item.id,'mes_referencia',e.target.value)}/>
          <Field label={'Valor previsto '+(i+1)+' (R$)'} required value={item.valor} onChange={e=>update(item.id,'valor',e.target.value)}/>
          {items.length>1&&<MonettaButton action="delete" label="Retirar mês" onClick={()=>{setItems(items.filter(p=>p.id!==item.id));setDirty(true);}}/>}
        </FormRow>
        {find(item.mes_referencia)?.valor_previsto!=null&&<Typography variant="caption">Previsão atual {currency(find(item.mes_referencia).valor_previsto)}</Typography>}
      </Stack>)}
      {items.length<12&&<MonettaButton action="add" variant="outlined" label="Adicionar mês"
        onClick={()=>{setItems([...items,{id:crypto.randomUUID(),mes_referencia:'',valor:''}]);setDirty(true);}}/>}
      <Feedback error={error}/>
    </Stack>}
  </RecordDialog>;
}

function InvoiceCommand({api,action,refs,close,saved}){
  const {row,type,part}=action,{busy,send,error,setError}=useCommand(api,saved);
  const [dirty,setDirty]=useState(false),[file,setFile]=useState(null);
  const [reading,setReading]=useState(false);
  const pay=type==='pagar_fatura',upload=type==='incluir_anexo_fatura',reconcile=type==='conciliar_fatura',move=type==='mover_parcela_fatura';
  const title={pagar_fatura:'Registrar pagamento',incluir_anexo_fatura:'Anexar documento',conciliar_fatura:'Conciliar fatura',
    mover_parcela_fatura:'Vincular parcela a outro ciclo',cancelar_fatura_consolidada:'Cancelar lançamento'}[type];
  const card=refs?.cartoes_credito.find(c=>c.id===row.cartao_id);
  async function readFile(event){
    setDirty(true);setFile(null);setError('');setReading(true);
    try{setFile(await filePayload(event.target.files[0]));}
    catch(ex){setError(ex.message);event.target.value='';}
    finally{setReading(false);}
  }
  function submit(event){
    event.preventDefault();
    if(reading)return;
    const data=valueOf(event);
    if(pay)data.valor=decimal(data.valor);
    if(reconcile)data.total_conferido=decimal(data.total_conferido);
    if(upload&&!file){setError('Selecione um documento.');return;}
    send(type,{...data,fatura_id:row.id,revisao:row.revisao,detalhado:row.detalhado,
      ...(part&&{parcela_id:part.id}),...(pay&&file&&{anexo:file}),...(upload&&file)});
  }
  return <RecordDialog title={title} onClose={close} busy={busy} dirty={dirty}
    actions={submitActions(close,busy,title,pay?'pay':upload?'save':move?'save':reconcile?'confirm':'cancelOperation',reading)}>
    {(_,formId)=><Stack spacing={3} sx={{pt:1}} component="form" id={formId} onChange={()=>setDirty(true)} onSubmit={submit}>
      <Typography>{row.cartao} · {invoiceMonthLabel(row.mes_referencia)}</Typography>
      {pay&&<>
        <FormRow><Field label="Data do pagamento" name="data" type="date" defaultValue={today()} required/>
          <Field label="Valor pago (R$)" name="valor" defaultValue={row.saldo} required/></FormRow>
        <FormRow><MonettaLookup label="Conta financeira" name="conta_id" required
          defaultValue={refs?.contas_financeiras.some(c=>c.id===card?.conta_id&&c.ativo&&!c.beneficio)?card.conta_id:''}
          options={refs?.contas_financeiras.filter(c=>c.ativo&&!c.beneficio)} onChange={()=>setDirty(true)}/>
          <MonettaLookup label="Meio de pagamento" name="pagamento_id" options={refs?.tipos_pagamento.filter(m=>m.ativo&&!m.exige_cartao)}
            onChange={()=>setDirty(true)}/></FormRow>
        <Field label="Observações" name="observacoes" multiline/>
      </>}
      {(pay||upload)&&<TextField label={pay?'Comprovante (opcional)':'Documento'} type="file" onChange={readFile} disabled={reading}
        helperText="PDF, imagem, TXT ou CSV de até 2 MB" slotProps={{inputLabel:{shrink:true},htmlInput:{accept:fileTypes}}}/>}
      {reconcile&&<Field label="Total conferido com a instituição (R$)" name="total_conferido" required defaultValue={row.total}/>}
      {move&&<><Typography>{part.descricao} · Parcela {part.numero} · {currency(part.valor)}</Typography>
        <Field label="Mês de fechamento de destino" type="month" name="competencia" required/></>}
      {!pay&&!upload&&!reconcile&&<Field label="Justificativa" name="justificativa" required/>}
      <Feedback error={error}/>
    </Stack>}
  </RecordDialog>;
}

const eventNames={
  salvar_fatura:'Lançamento de fatura',conciliar_fatura:'Conciliação',cancelar_fatura_consolidada:'Cancelamento de lançamento',
  pagar_fatura:'Pagamento',liquidar_fatura:'Pagamento',reverter_pagamento:'Estorno de pagamento',ajustar_fatura:'Ajuste de fatura',
  estado_fatura:'Alteração de situação',ciclo_cartao:'Alteração de datas',transferir_credito:'Transferência de crédito',
  refinanciar_fatura:'Refinanciamento',anexar_fatura:'Inclusão de anexo',incluir_anexo_fatura:'Inclusão de anexo',remover_anexo_fatura:'Remoção de anexo',
  composicao_fatura:'Alteração de parcela',mover_parcela_fatura:'Vinculação de parcela',
};
function EventDescription({item}){
  const d=item.detalhes??{};
  const old=d.antes??{},next=d.depois??{};
  const changes=[['valor_previsto','Previsão'],['valor_informado','Valor informado'],['valor_confirmado','Valor confirmado'],
    ['complemento','Complemento'],['valor','Parcela']].filter(([key])=>old[key]!==next[key]);
  return <>
    {[d.tipo,eventNames[item.operacao]??item.operacao].filter(Boolean).join(' · ')}
    {(d.efetivo||d.total)&&' · '+currency(d.efetivo??d.total)}
    {(d.justificativa||d.motivo||d.nome)&&' · '+(d.justificativa??d.motivo??d.nome)}
    {changes.map(([key,label])=><Typography component="span" display="block" variant="body2" key={key}>
      {label} {old[key]==null?'—':currency(old[key])} → {next[key]==null?'—':currency(next[key])}
    </Typography>)}
    {d.rateios&&JSON.stringify(d.rateios)!==JSON.stringify(d.rateios_anteriores)&&<Typography component="span" display="block" variant="body2">
      Rateio anterior {d.rateios_anteriores?.map(r=>currency(r.valor)).join(' + ')||'—'} · Rateio atualizado {d.rateios.map(r=>currency(r.valor)).join(' + ')||'—'}
    </Typography>}
  </>;
}
export function InvoiceDetails({api,row,write,close,action,revision,refresh,attachmentChange,reportAttachment}){
  const [tab,setTab]=useState('composicao'),[purchase,setPurchase]=useState(null),[problem,setProblem]=useState(''),[remove,setRemove]=useState(null);
  const [preview,setPreview]=useState(null);
  const panel=useFinancialQuery(api,'cartoes/'+row.cartao_id+'/painel',revision);
  const details=useFinancialQuery(api,area+'/'+row.id+'/detalhes',revision);
  const removal=useCommand(api,()=>{reportAttachment('delete',remove.id);setRemove(null);refresh();});
  const parts=panel.data?.parcelas.filter(item=>item.fatura_id===row.id)??[];
  const events=panel.data?.eventos.filter(item=>item.fatura_id===row.id)??[];
  const reverse=event=>action({type:'reverter_pagamento',row,event,panel:panel.data,legacy:true});
  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview.url);},[preview]);
  async function download(anexo,open){
    try{
      const data=await api(area+'/anexos/'+anexo.id);
      const blob=new Blob([Uint8Array.from(atob(data.conteudo.replace(/\s/g,'')),c=>c.charCodeAt(0))],{type:data.formato});
      const url=URL.createObjectURL(blob);
      if(open){setPreview({url,nome:data.nome,formato:data.formato});return;}
      const anchor=document.createElement('a');
      anchor.href=url;
      anchor.download=data.nome;
      anchor.click();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
    }catch(ex){setProblem(ex.message);}
  }
  async function showPurchase(row){
    try{setPurchase(await api('financeiro/documentos/'+row.documento_id));}
    catch(ex){setProblem(ex.message);}
  }
  return <>
    <RecordDialog title={row.cartao+' · '+invoiceMonthLabel(row.mes_referencia)} onClose={close} maxWidth="lg">
      <Stack spacing={3}>
        {row.valor_previsto!=null&&<Typography fontWeight={750}>Valor previsto {currency(row.valor_previsto)}</Typography>}
        {onlyForecast(row)?<Typography color="text.secondary">Aguardando confirmação do valor da fatura.</Typography>:
          <Typography>Valor detalhado {currency(row.detalhado)} · Complemento {currency(row.complemento)} · Pago {currency(row.pago)} · {row.saldo==null?'Saldo a confirmar':`Saldo ${currency(row.saldo)}`}</Typography>}
        {row.divergente&&<Alert severity="warning">Há divergência entre o total informado e a composição da fatura.</Alert>}
        {row.revisar_rateio&&<Alert severity="warning">Revise o rateio para distribuir o complemento atualizado.</Alert>}
        {row.observacoes&&<Typography variant="body2">{row.observacoes}</Typography>}
        <Feedback error={problem||panel.error||details.error}/>
        <Tabs value={tab} onChange={(_,value)=>setTab(value)} variant="scrollable" scrollButtons="auto" aria-label="Detalhes da fatura">
          <Tab label="Composição" value="composicao"/><Tab label="Pagamentos e ajustes" value="pagamentos"/>
          <Tab label="Anexos" value="anexos"/><Tab label="Histórico" value="historico"/>
        </Tabs>
        {tab==='composicao'&&<>
          <MonettaGrid gridId="faturas-cartoes-composicao" label="Compras e parcelas" fillHeight={false} rows={parts} loading={panel.loading}
            columns={[{key:'descricao',label:'Compra'},{key:'numero',label:'Parcela',valueType:'integer'},dateCol('ocorrencia','Ocorrência'),
              dateCol('vencimento','Vencimento'),money('valor','Valor')]}
            recordActions={{defaultAction:'view'}}
            actions={part=>[{id:'view',label:'Ver documento',run:()=>showPurchase(part)},
              ...(write&&row.estado==='Aberta'&&Number(row.pago)===0?[{label:'Vincular a outro ciclo',run:()=>action({type:'mover_parcela_fatura',row,part})}]:[])]}/>
          {details.data?.rateios.length>0&&<MonettaGrid gridId="faturas-cartoes-rateio" label="Rateio" fillHeight={false}
            getRowId={r=>r.categoria_id} rows={details.data.rateios} columns={[{key:'categoria',label:'Categoria'},money('valor','Valor informado')]}/>}
        </>}
        {tab==='pagamentos'&&<MonettaGrid gridId="faturas-cartoes-pagamentos" fillHeight={false} label="Pagamentos e ajustes" rows={events} loading={panel.loading}
          columns={[dateCol('data','Data'),{key:'tipo',label:'Tipo'},{key:'descricao',label:'Descrição'},money('valor','Valor'),
            {key:'observacoes',label:'Observações'}]} defaultSorting={[{columnId:'data',direction:'desc'}]}
          actions={item=>write&&item.tipo==='Pagamento'&&!item.revertido&&!item.conciliacao_id?[{id:'reverse',label:'Estornar pagamento',run:()=>reverse(item)}]:[]}/>}
        {tab==='anexos'&&<MonettaGrid gridId="faturas-cartoes-anexos" fillHeight={false} label="Anexos" loading={details.loading}
          recordChange={attachmentChange}
          rows={details.data?.anexos??[]} columns={[{key:'nome',label:'Arquivo'},{key:'evento_id',label:'Vínculo',accessor:r=>r.evento_id?'Comprovante de pagamento':'Fatura'}]}
          onAdd={write?()=>action({type:'incluir_anexo_fatura',row}):undefined}
          recordActions={{addLabel:'Anexar documento',delete:write,defaultAction:'view'}}
          actions={item=>[
            ...(['image/png','image/jpeg','application/pdf','text/plain'].includes(item.formato)?[{id:'view',label:'Visualizar',run:()=>download(item,true)}]:[]),
            {label:'Baixar',run:()=>download(item,false)},...(write?[{id:'delete',label:'Remover anexo',run:()=>{removal.setError('');setRemove(item);}}]:[]),
          ]}/>}
        {tab==='historico'&&(details.loading?<CircularProgress size={24} aria-label="Carregando histórico"/>:
          details.data?.historico.length?<List disablePadding aria-label="Linha do tempo da fatura">
            {details.data.historico.map(item=><ListItem key={item.id} divider sx={{borderLeft:'2px solid',borderLeftColor:'divider'}}>
              <ListItemText primary={<EventDescription item={item}/>} secondary={new Date(item.instante).toLocaleString('pt-BR')+' · '+item.usuario}/>
            </ListItem>)}
          </List>:<Typography color="text.secondary">Nenhum evento registrado.</Typography>)}
      </Stack>
    </RecordDialog>
    {purchase&&<DocumentDetails doc={purchase} close={()=>setPurchase(null)}/>}
    {preview&&<RecordDialog title={preview.nome} maxWidth="lg" onClose={()=>setPreview(null)}>
      {preview.formato.startsWith('image/')?<Box component="img" src={preview.url} alt={preview.nome} sx={{maxWidth:'100%',maxHeight:'70vh'}}/>:
        <Box component="iframe" title={preview.nome} src={preview.url} sandbox={preview.formato==='text/plain'?'':undefined}
          sx={{width:'100%',height:'65vh',border:0}}/>}
    </RecordDialog>}
    {remove&&<ConfirmDialog title="Remover anexo?" message={remove.nome} busy={removal.busy} error={removal.error} variant="danger"
      onCancel={()=>setRemove(null)} onConfirm={()=>removal.send('remover_anexo_fatura',{anexo_id:remove.id})}/>}
  </>;
}

function ProjectionReport({api,filters,extraDates,close}){
  const [horizon,setHorizon]=useState('6'),[start,setStart]=useState(()=>month(today()));
  const end=validMonth(start)?shiftMonth(start,Number(horizon)):'';
  const invoices=useFinancialQuery(api,end?area+'?'+new URLSearchParams({...extraDates,vencimentoDe:start+'-01',
    ...(validMonth(end)&&{vencimentoAntes:end+'-01'})}):null,0);
  const renda=useFinancialQuery(api,area+'/renda',0),income=new Map(renda.data?.map(item=>[item.mes,Number(item.valor)]));
  const items=(invoices.data??[]).filter(row=>matches(row,filters)&&row.estado!=='Cancelada');
  const group=new Map();
  for(const row of items){
    const mes=row.mes_referencia;
    if(!formatInvoiceReference(mes))continue;
    const data=group.get(mes)??{id:mes,mes,previsto:0n,confirmado:0n,pendente:0n,pago:0n,planejado:0n,cartoes:new Set()};
    if(row.situacao_documental==='Prevista')data.previsto+=cents(row.total_projetado)??0n;
    else if(row.situacao_documental==='Confirmada')data.confirmado+=cents(row.total)??0n;
    else data.pendente+=cents(row.total)??0n;
    data.pago+=cents(row.pago)??0n;
    if(!data.cartoes.has(row.cartao_id))data.planejado+=cents(row.gasto_planejado)??0n;
    data.cartoes.add(row.cartao_id);
    group.set(mes,data);
  }
  const byMonth=[...group.values()].map(({id,mes,previsto,confirmado,pendente,pago,planejado})=>({
    id,mes,previsto:amount(previsto),confirmado:amount(confirmado),pendente:amount(pendente),pago:amount(pago),planejado:amount(planejado),
    comprometimento:income.get(mes)>0?(Number(previsto+confirmado+pendente)/income.get(mes)).toFixed(1)+'%':'—',
  }));
  return <RecordDialog title="Evolução e projeção das faturas" onClose={close} maxWidth="lg">
    <Stack spacing={3} sx={{pt:1}}>
      <FormRow><Field label="Vencimentos a partir de" type="month" value={start} onChange={e=>setStart(e.target.value)}/>
        <Select label="Horizonte em meses" items={['3','6','12']} value={horizon} onChange={e=>setHorizon(e.target.value)}/></FormRow>
      <Feedback error={renda.error||invoices.error}/>
      <MonettaGrid gridId="faturas-cartoes-projecao-mensal" fillHeight={false} label="Total por mês de vencimento" rows={byMonth}
        loading={invoices.loading}
        defaultSorting={[{columnId:'mes',direction:'asc'}]} columns={[invoiceReferenceColumn('mes'),money('previsto','Previsto'),money('confirmado','Confirmado'),
          money('pendente','Detalhado em aberto'),money('pago','Pago'),money('planejado','Planejado'),
          {key:'comprometimento',label:'Comprometimento da renda'}]}/>
      <MonettaGrid gridId="faturas-cartoes-projecao-cartao" fillHeight={false} label="Evolução por cartão" rows={items}
        columns={[{key:'cartao',label:'Cartão'},invoiceReferenceColumn(),dateCol('vencimento','Vencimento'),
          {key:'situacao_documental',label:'Situação'},money('valor_previsto','Previsão informada'),
          money('confirmado','Total confirmado',{accessor:r=>r.situacao_documental==='Confirmada'?r.total:null}),
          money('total_projetado','Valor do período'),money('gasto_planejado','Planejado'),money('saldo','Saldo'),
          money('desvio_planejado','Diferença do planejado',{accessor:r=>r.situacao_documental==='Confirmada'&&Number(r.gasto_planejado)>0
            ?amount(cents(r.total)-cents(r.gasto_planejado)):null}),
          {key:'alerta',label:'Alerta mensal',accessor:r=>Number(r.alerta_mensal)>0&&Number(r.total_projetado)>=Number(r.alerta_mensal)?'Alerta atingido':''}]}
        defaultSorting={[{columnId:'vencimento',direction:'asc'}]}/>
    </Stack>
  </RecordDialog>;
}

const invoiceColumns=[
  {key:'cartao',label:'Cartão',compact:true},invoiceReferenceColumn(),
  dateCol('fechamento','Fechamento'),dateCol('vencimento','Vencimento'),
  money('valor_ciclo','Valor da fatura',{accessor:invoiceValue,
    headerTooltip:'Valor estimado para ciclos com previsão vigente e valor apurado para os demais ciclos.'}),
  {key:'situacao_documental',label:'Situação',render:r=><Status label={r.situacao_documental}/>},
  money('saldo','Saldo a pagar',{accessor:r=>onlyForecast(r)?null:r.saldo,
    render:r=>onlyForecast(r)?'A confirmar':currency(r.saldo)}),
  money('valor_previsto','Previsto'),money('total','Total apurado',{accessor:r=>onlyForecast(r)?null:r.total}),money('pago','Pago'),
  {key:'competencia',label:'Mês de fechamento',visible:false,render:r=>month(r.competencia)},
  money('detalhado','Valor detalhado',{visible:false}),money('complemento','Complemento',{visible:false}),
  {key:'situacao_financeira',label:'Pagamento',textValue:(v,r)=>r.vencida?v+' · Vencida':v,render:r=><Stack gap={1}>
    <Status label={r.situacao_financeira}/>{r.vencida&&<Status label="Vencida"/>}</Stack>},
  {key:'conciliacao',label:'Conciliação',render:r=><Status label={r.conciliacao}/>},
];
const catalogs=['cartoes_credito','bancos','categorias','contas_financeiras','tipos_pagamento'];

export default function FaturasCartoes({api,user}){
  const [query,setQuery]=useSearchParams(),[revision,setRevision]=useState(0);
  const [dialog,setDialog]=useState(null),[report,setReport]=useState(query.get('relatorio')==='1');
  const [notice,setNotice]=useState(''),[problem,setProblem]=useState(''),[refResult,setRefResult]=useState(null);
  const {filters,applyFilters,pageResetKey}=useFilters({...defaults,cartao:query.get('cartao')??''});
  const [competencia,setCompetencia]=useCompetencia(user,'faturas-cartoes',query.get('competencia'));
  function changeCompetencia(next){
    setCompetencia(next);
    if(query.has('competencia')){
      const params=new URLSearchParams(query);
      params.delete('competencia');
      setQuery(params,{replace:true});
    }
  }
  const basePeriod=Object.fromEntries(Object.entries(competencyParams(competencia))
    .map(([key,value])=>[key.replace('competencia','vencimento'),value]));
  const extraDates=Object.fromEntries(['fechamentoDe','fechamentoAte','pagamentoDe','pagamentoAte']
    .filter(key=>filters[key]).map(key=>[key,filters[key]]));
  const competencyQuery=new URLSearchParams({...basePeriod,...extraDates}).toString();
  function applyInvoiceFilters({vencimentoDe,vencimentoAte,...next}){
    if(vencimentoDe||vencimentoAte)changeCompetencia({...competencia,mode:'range',from:vencimentoDe,until:vencimentoAte});
    else if(next.fechamentoDe||next.fechamentoAte||next.pagamentoDe||next.pagamentoAte)
      changeCompetencia({month:competencia.month,mode:'all'});
    else if(competencia.mode==='range')changeCompetencia({month:competencia.month,mode:'month'});
    applyFilters(next);
  }
  const invoices=useFinancialQuery(api,area+(competencyQuery?'?'+competencyQuery:''),revision);
  const batchInvoices=useFinancialQuery(api,dialog?.type==='batch'&&competencyQuery?area:null,revision);
  const write=user.perfil!=='Consulta',refs=refResult?.data;
  useEffect(()=>{
    let live=true;
    Promise.all(catalogs.map(async type=>[type,await api('cadastros/'+type+'/opcoes')]))
      .then(pairs=>{if(live)setRefResult({data:Object.fromEntries(pairs)});})
      .catch(error=>{if(live)setRefResult({error:error.message});});
    return()=>{live=false;};
  },[api,revision]);
  const focusedId=query.get('fatura');
  const focusedInList=invoices.data?.find(row=>row.id===focusedId);
  const direct=useFinancialQuery(api,focusedId&&!focusedInList&&!invoices.loading&&competencyQuery?
    area+'?'+new URLSearchParams({fatura:focusedId}):null,revision);
  const focused=focusedInList??direct.data?.[0];
  const rows=(invoices.data??[]).filter(row=>matches(row,filters));
  const refresh=()=>setRevision(v=>v+1);
  const close=()=>setDialog(null);
  const [recordChange,reportChange]=useMonettaGridChange();
  const [attachmentChange,reportAttachment]=useMonettaGridChange();
  const saved=(result,fields)=>{
    if(dialog?.type==='editor')reportChange(dialog.row?'edit':'insert',result?.fatura_id);
    if(dialog?.type==='incluir_anexo_fatura')reportAttachment('insert',result?.id);
    const day=result?.depois?.vencimento;
    const reference=formatInvoiceReference(result?.mes_referencia);
    const outside=fields?.previsoes?.some(row=>!matchesCompetency(row.mes_referencia+'-01',competencia));
    const message=day&&!matchesCompetency(day,competencia)?
      (reference?'Fatura salva em '+reference+'. ':'Fatura salva. ')+'O filtro de vencimento atual oculta a fatura.':'Operação registrada.';
    close();refresh();setNotice(dialog?.type==='editor'?
      <CompetenciaSavedNotice message={message} day={day} value={competencia} label="Visualizar mês de vencimento"
        onChange={next=>{changeCompetencia(next);setNotice('Fatura salva.');}}/>:
      outside?'Previsões salvas. O filtro atual oculta previsões de outros meses de vencimento.':'Operação registrada.');
  };
  function view(row){
    const params=new URLSearchParams(query);
    if(row)params.set('fatura',row.id);else params.delete('fatura');
    setQuery(params);
  }
  async function legacy(type,row){
    setProblem('');
    try{
      const panel=await api('cartoes/'+row.cartao_id+'/painel');
      setDialog({type,row,panel,legacy:true,state:type==='estado_fatura'?'Fechada':undefined});
    }catch(error){setProblem(error.message);}
  }
  function actions(row){
    const items=[{id:'view',label:'Visualizar',run:()=>view(row)}],add=(label,type,legacyAction=false,id=type)=>items.push({
      id,label,toolbar:id==='pay',run:()=>legacyAction?legacy(type,row):setDialog({type,row}),
    });
    if(!write||!refs)return items;
    add('Anexar documento','incluir_anexo_fatura');
    if(row.estado==='Cancelada')return items;
    if(row.situacao_documental==='Confirmada'&&row.modalidade!=='Detalhado')add('Classificação gerencial','classificacao_previsoes');
    if(Number(row.pago)===0){
      if(row.situacao_documental==='Prevista')add('Confirmar valor da fatura','editor');
      else add('Alterar','editor',false,'edit');
    }
    if(!row.divergente&&!row.revisar_rateio&&row.situacao_documental!=='Prevista'&&!row.conciliado)add('Conciliar','conciliar_fatura');
    if(canPay(row))add('Registrar pagamento','pagar_fatura',false,'pay');
    if(row.estado==='Aberta'&&Number(row.pago)===0){
      add('Adicionar ajuste','ajustar_fatura',true);
      if(row.considerar_cancelamento)add('Cancelar lançamento','cancelar_fatura_consolidada');
    }
    if(row.estado==='Aberta'&&row.situacao_documental==='Confirmada'&&!row.divergente&&!row.revisar_rateio)add('Fechar ciclo','estado_fatura',true);
    if(row.estado==='Fechada'&&Number(row.saldo)>0)add('Refinanciar saldo','refinanciar_fatura',true);
    if(Number(row.saldo)<0)add('Transferir crédito','transferir_credito',true);
    return items;
  }
  return <Page title={screenTitle} actions={<MonettaCompetenciaFilter value={competencia} onChange={changeCompetencia} label="Mês de referência" showLabel={false}/>}>
    <Feedback error={problem||refResult?.error||direct.error} notice={notice} clear={()=>setNotice('')}/>
    {focusedId&&!focused&&!invoices.loading&&!invoices.error&&!direct.loading&&!direct.error&&<Alert severity="warning">Fatura indisponível para esta família.</Alert>}
    <MonettaGrid gridId="movimentacoes-faturas-cartoes" label={screenTitle} rows={rows} columns={invoiceColumns} actions={actions}
      onAdd={write?()=>setDialog({type:'editor'}):undefined} recordChange={recordChange}
      recordActions={{addLabel:'Lançar fatura',addDisabledReason:!refs?.cartoes_credito.length?'Cadastre um cartão de crédito.':undefined,
        edit:write?(row=>!refs?'Aguarde os dados do formulário.':row.estado==='Cancelada'?'Esta fatura foi cancelada.'
          :Number(row.pago)>0?'Esta fatura tem pagamento registrado.':'Use Confirmar valor da fatura.'):false,
        defaultAction:write?undefined:'view'}}
      error={invoices.error} loading={invoices.loading} onRefresh={refresh} pageResetKey={pageResetKey+':'+competencyQuery}
      emptyMessage="Nenhuma fatura no período consultado."
      defaultSorting={[{columnId:'vencimento',direction:'asc'}]}
      searchFields={[{key:'banco',label:'Instituição financeira'},{key:'modalidade',label:'Modalidade'},{key:'observacoes',label:'Observações'}]}
      renderSummary={rows=><ResumoFaturas rows={rows}/>}
      toolbarBeforeRefresh toolbar={<InvoiceFilter filters={{...filters,vencimentoDe:competencia.mode==='range'?competencia.from:'',
        vencimentoAte:competencia.mode==='range'?competencia.until:''}} apply={applyInvoiceFilters} refs={refs}/>}
      listActions={[
        ...(write?[
          {id:'forecast',label:'Informar previsão',toolbar:true,disabledReason:!refs?.cartoes_credito.length?'Cadastre um cartão de crédito.':undefined,
            onExecute:()=>setDialog({type:'editor',forecast:true})},
          {id:'forecastBatch',label:'Previsões de vários meses',toolbar:true,disabledReason:!refs?.cartoes_credito.length?'Cadastre um cartão de crédito.':undefined,
            onExecute:()=>setDialog({type:'batch'})},
        ]:[]),
        {id:'projection',label:'Evolução e projeção',toolbar:true,onExecute:()=>setReport(true)},
      ]}/>
    {report&&<ProjectionReport api={api} filters={filters} extraDates={extraDates} close={()=>setReport(false)}/>}
    {focused&&<InvoiceDetails key={focused.id} api={api} row={focused} write={write} revision={revision} refresh={refresh}
      attachmentChange={attachmentChange} reportAttachment={reportAttachment} close={()=>view(null)} action={setDialog}/>}
    {dialog?.type==='editor'&&<InvoiceEditor api={api} refs={refs} row={dialog.row} forecast={dialog.forecast}
      initialMonth={competencia.mode==='month'?competencia.month:undefined} close={close} saved={saved}/>}
    {dialog?.type==='classificacao_previsoes'&&<InvoiceForecastClassification api={api} refs={refs} row={dialog.row}
      close={close} saved={saved}/>}
    {dialog?.type==='batch'&&(competencyQuery&&!batchInvoices.data?
      <RecordDialog title="Previsões de vários meses" onClose={close}>
        {batchInvoices.error?<Alert severity="error">{batchInvoices.error}</Alert>:<CircularProgress size={24} aria-label="Carregando faturas"/>}
      </RecordDialog>:<ForecastBatch api={api} refs={refs} invoices={(competencyQuery?batchInvoices.data:invoices.data)??[]} close={close} saved={saved}/>)}
    {dialog?.legacy&&<OperacaoCartao api={api} refs={refs} panel={dialog.panel} close={close} saved={saved}
      action={{...dialog,f:dialog.row}}/>}
    {dialog&&!dialog.legacy&&!['editor','batch'].includes(dialog.type)&&<InvoiceCommand api={api} action={dialog} refs={refs} close={close} saved={saved}/>}
  </Page>;
}

