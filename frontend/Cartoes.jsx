import {useMonettaActionState} from './ui/useMonettaActionState.js';
import React,{useCallback,useEffect,useState} from 'react';
import {Alert,Box,Button,Checkbox,Chip,CircularProgress,FormControlLabel,Paper,Stack,TextField,Typography} from '@mui/material';
import {Add} from '@mui/icons-material';
import {Link,useSearchParams} from 'react-router-dom';
import {DocumentDetails,Entry,lookups} from './Financeiro.jsx';
import {MonettaGrid,useMonettaGridChange} from './shared/components/3TonDataGrid/MonettaGrid.jsx';
import {useFinancialQuery} from './useFinancialQuery.js';
import {Status} from './ui/Status.jsx';
import {Feedback,Page,RecordDialog} from './ui/Page.jsx';
import {matchesCompetency,monthSelection} from './competencia.js';
import {MonettaCompetenciaFilter,useCompetencia} from './ui/MonettaCompetenciaFilter.jsx';
import {FilterDialog,useFilters} from './ui/FilterDialog.jsx';
import {MonettaLookup} from './ui/MonettaLookup.jsx';
import {MonettaButton} from './ui/MonettaButton.jsx';
import {amount,cents,invoiceValue,isForecastInvoice,onlyForecast} from './ResumoFaturas.jsx';
import {invoiceMonthLabel} from './invoiceReference.js';
import {invoiceReferenceColumn} from './ui/InvoiceReference.jsx';

const brl=v=>'R$ '+String(v??0).split('.')[0].replace(/\B(?=(\d{3})+(?!\d))/g,'.')+','+(String(v??0).split('.')[1]||'00');
const data=v=>v.split('-').reverse().join('/');
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
const labels={transferir_credito:'Transferir crédito',pagar_fatura:'Pagar fatura',estado_fatura:'Alterar situação',ciclo_cartao:'Configurar ciclo',ajustar_fatura:'Adicionar item',ajustar_limite:'Ajustar limite utilizado',refinanciar_fatura:'Refinanciar saldo',reverter_pagamento:'Estornar pagamento'};
function Campo({name,label,type='text',value,required=true}){
  return <TextField name={name} label={label} type={type} defaultValue={value} required={required} slotProps={{inputLabel:{shrink:true}}}/>;
}
export function OperacaoCartao({api,action,panel,refs,close,saved}){
  const {busy,begin,end}=useMonettaActionState();
  const {type,f={},state,event}=action,card=panel.card;
  const [key]=useState(()=>crypto.randomUUID()),[tipo,setTipo]=useState('Crédito'),[error,fail]=useState('');
  const [dirty,markDirty]=useState(false);
  async function submit(e){
    e.preventDefault();const b=Object.fromEntries(new FormData(e.currentTarget));
    Object.assign(b,{cartao_id:card.id,chave:key,fatura_id:f.id,evento_id:event?.id,estado:state});
    for(const k of ['valor','total_conferido','encargos'])if(b[k])b[k]=b[k].replace(',','.');
    if(b.quantidade)b.quantidade=Number(b.quantidade);
    if(!begin())return;fail('');
    try{await api('financeiro/'+(type==='pagar_fatura'?'liquidar_fatura':type),'POST',b);saved();}catch(ex){fail(ex.message);}finally{end();}
  }
  const title=state?{Fechada:'Fechar fatura',Aberta:'Reabrir fatura',Cancelada:'Cancelar fatura'}[state]:labels[type];
  return <RecordDialog title={title} onClose={close} busy={busy} dirty={dirty} actions={(form,close)=>[
    {action:type==='pagar_fatura'?'pay':type==='reverter_pagamento'?'reverse':state==='Cancelada'?'cancelOperation':'confirm',type:'submit',form,loading:busy},
    {action:'cancel',onClick:close},
  ]}>{(_,formId)=><Stack spacing={3} component="form" id={formId} onChange={()=>markDirty(true)} onSubmit={submit} sx={{pt:1}}>
  <Typography>{card.nome}{f.id?' · '+invoiceMonthLabel(f.mes_referencia):''}</Typography>
  {['ciclo_cartao','ajustar_fatura','refinanciar_fatura','transferir_credito'].includes(type)&&<Campo name="competencia" label={['refinanciar_fatura','transferir_credito'].includes(type)?'Primeiro ciclo de destino':'Mês de fechamento'} type="month" value={['refinanciar_fatura','transferir_credito'].includes(type)?undefined:f.competencia?.slice(0,7)||panel.atual}/>}
  {type==='ciclo_cartao'&&<><Campo name="fechamento" label="Data de fechamento" type="date" value={f.fechamento}/><Campo name="vencimento" label="Data de vencimento" type="date" value={f.vencimento}/></>}
  {type==='ajustar_fatura'&&<><TextField select label="Tipo de item" name="tipo" value={tipo} onChange={e=>setTipo(e.target.value)} slotProps={{select:{native:true}}}>{['Crédito','Estorno','Juros','Multa','Encargo','Abertura'].map(x=><option key={x}>{x}</option>)}</TextField>
  {tipo==='Abertura'&&<Campo name="quantidade" label="Número de parcelas existentes" type="number" value="1"/>}
  {tipo==='Estorno'&&<MonettaLookup name="parcela_id" label="Parcela de origem" required options={panel.parcelas}
    getOptionLabel={p=>`${p.descricao} · ${p.numero}/${p.quantidade} · ${data(p.vencimento)} · ${brl(p.valor)}`}
    onChange={()=>markDirty(true)}/>}</>}
  {type==='pagar_fatura'&&<MonettaLookup required name="conta_id" label="Conta de pagamento" defaultValue={card.conta_id||''}
    options={refs.contas_financeiras.filter(c=>c.ativo&&!c.beneficio)} onChange={()=>markDirty(true)}/>}
  {type==='pagar_fatura'&&<MonettaLookup name="pagamento_id" label="Meio de pagamento" required onChange={()=>markDirty(true)}
    options={refs.tipos_pagamento.filter(item=>item.ativo&&!item.exige_cartao)}/>}
  {['pagar_fatura','ajustar_fatura','ajustar_limite','transferir_credito'].includes(type)&&<Campo name="valor" label={type==='ajustar_limite'?'Diferença no limite utilizado (R$)':'Valor (R$)'} value={type==='pagar_fatura'?f.saldo:undefined}/>}
  {['pagar_fatura','ajustar_fatura','reverter_pagamento','refinanciar_fatura','transferir_credito'].includes(type)&&<Campo name="data" label="Data efetiva" type="date" value={today()}/>}
  {type==='refinanciar_fatura'&&<><Typography>Principal a reclassificar · {brl(f.saldo)}</Typography><Campo name="quantidade" label="Quantidade de parcelas" type="number"/><Campo name="encargos" label="Encargos totais (R$)" value="0,00"/></>}
  {state==='Fechada'&&<Campo name="total_conferido" label="Total conferido com o emissor (R$)"/>}
  {type!=='pagar_fatura'&&<Campo name="descricao" label="Descrição ou justificativa"/>}
  {error&&<Alert severity="error">{error}</Alert>}</Stack>}</RecordDialog>;
}
const titleFor={cartoes:'Meus cartões',faturas:'Faturas',compras:'Compras parceladas',futuro:'Compromissos futuros'};
const numeric=(key,label)=>({key,label,align:'right',width:145,render:row=>brl(row[key])});
function InvoiceDetails({api,f,panel,user,command,close}){
  const [purchase,setPurchase]=useState(null),[error,fail]=useState('');
  async function read(doc){
    try{setPurchase(await api('financeiro/documentos/'+doc));}catch(ex){fail(ex.message);}
  }
  return <RecordDialog title={'Fatura · '+invoiceMonthLabel(f.mes_referencia)} onClose={close}>
    <Stack spacing={3}>
      <Typography>Início {data(f.inicio)} · Fechamento {data(f.fechamento)} · Vencimento {data(f.vencimento)}</Typography>
      <Typography>Compras {brl(f.compras)} · Créditos {brl(f.creditos)} · Encargos {brl(f.encargos)} · Principal inicial ou reclassificado {brl(f.principal)}</Typography>
      {f.total_conferido!=null&&<Typography>Total conferido no fechamento {brl(f.total_conferido)}</Typography>}
      {isForecastInvoice(f)&&<Typography fontWeight={800}>Valor previsto {brl(invoiceValue(f))}</Typography>}
      {onlyForecast(f)?<Typography color="text.secondary">Aguardando confirmação do valor da fatura.</Typography>:
        <Typography fontWeight={800}>Total {brl(f.total)} · Pago {brl(f.pago)} · Saldo {brl(f.saldo)}</Typography>}
      <Typography variant="h2">Compras e parcelas</Typography>
      {panel.parcelas.filter(p=>p.fatura_id===f.id).map(p=><Stack key={p.id} direction="row" gap={2} alignItems="center" flexWrap="wrap">
        <Typography>{data(p.ocorrencia)} · {p.descricao} · {p.numero}/{p.quantidade} · {brl(p.valor)} · Pendente {brl(p.pendente)}</Typography>
        <Button onClick={()=>read(p.documento_id)}>Ver documento</Button>
      </Stack>)}
      {error&&<Alert severity="error">{error}</Alert>}
      <Typography variant="h2">Histórico de eventos</Typography>
      {panel.eventos.filter(e=>e.fatura_id===f.id).map(e=><Stack direction="row" key={e.id} gap={2} alignItems="center" flexWrap="wrap">
        <Typography>{data(e.data)} · {e.tipo} · {e.descricao} · {brl(e.valor)}</Typography>
        {user.perfil!=='Consulta'&&e.tipo==='Pagamento'&&!e.revertido&&!e.conciliacao_id&&
          <Button onClick={()=>{close();command('reverter_pagamento',f,null,e);}}>Estornar pagamento</Button>}
      </Stack>)}

    </Stack>
    {purchase&&<DocumentDetails doc={purchase} close={()=>setPurchase(null)}/>}
  </RecordDialog>;
}
function CardSummary({panel,showLimits}){
  const {card}=panel;
  return <Stack direction={{xs:'column',md:'row'}} flexWrap="wrap" gap={3}>
    {showLimits&&[['Limite total',card.limite],['Utilizado',panel.utilizado],['Disponível estimado',panel.disponivel]].map(([label,value])=>
      <Paper variant="outlined" key={label} sx={{p:4,flex:'1 1 120px'}}><Typography variant="caption" color="text.secondary">{label}</Typography><Typography variant="h2">{brl(value)}</Typography>
        {label==='Utilizado'&&Number(card.alerta)>0&&Number(panel.utilizado)>=Number(card.alerta)&&<Chip label="Limite de alerta atingido" size="small"/>}
      </Paper>)}
    {[[panel.atual,panel.atual_referencia,'Fatura atual'],[panel.proxima,panel.proxima_referencia,'Próxima fatura']].map(([m,reference,label])=>
      <Paper variant="outlined" key={m} sx={{p:4,flex:'1 1 120px'}}><Typography variant="caption" color="text.secondary">{label} · {invoiceMonthLabel(reference)}</Typography>
        <Typography variant="h2">{brl(panel.faturas.find(f=>f.competencia.startsWith(m))?.saldo)}</Typography></Paper>)}
  </Stack>;
}
const invoicePayable=row=>onlyForecast(row)?null:row.saldo;

const allCardsOption={id:'todos',nome:'Todos os cartões',ativo:true};

function listInvoiceStatus(row){
  if(row.estado==='Cancelada')return row.estado;
  const balance=Number(row.saldo);
  if(balance<0)return 'Saldo credor';
  if(balance===0&&Number(row.principal)<0)return 'Reclassificada';
  if(row.situacao_financeira!=='Pendente')return row.situacao_financeira;
  return balance===0&&Number(row.compras)>0?'Compensada':row.estado;
}

function InvoiceTotals({totals,includeForecast,onIncludeForecast}){
  const [actual,paid,balance,increment]=totals;
  const forecast=includeForecast?increment:0n;
  return <Paper component="section" aria-label="Totais das faturas filtradas" variant="outlined"
    sx={{p:2.5,alignSelf:'flex-start',width:{xs:'min(100%, 220px)',md:200},flexShrink:0}}>
    <Stack gap={2.5}>
      <Typography component="h2" variant="subtitle1" fontWeight={750}>Totais</Typography>
      <FormControlLabel sx={{alignItems:'flex-start'}}
        control={<Checkbox size="small" checked={includeForecast} onChange={e=>onIncludeForecast(e.target.checked)}/>}
        label="Somar valores a confirmar"/>
      {[['Valor da fatura',actual+forecast],['Pago',paid],['Saldo a pagar',balance+forecast]].map(([label,value])=><Stack key={label}>
        <Typography variant="caption" color="text.secondary">{label}</Typography>
        <Typography fontWeight={750}>{brl(amount(value))}</Typography>
      </Stack>)}
    </Stack>
  </Paper>;
}

function CreditPage({api,user,view}){
  const [query,setQuery]=useSearchParams();
  const [refs,setRefs]=useState(null),[revision,refresh]=useState(0);
  const [action,open]=useState(null),[problem,fail]=useState(''),[notice,msg]=useState(''),[invoice,setInvoice]=useState(null),[purchase,setPurchase]=useState(null);
  const [recordChange,reportChange]=useMonettaGridChange();
  const {filters,applyFilters,pageResetKey}=useFilters({cardId:query.get('cartao')??'',status:''});
  const cards=refs?.cartoes_credito??[];
  const defaultCardId=cards.find(card=>card.ativo)?.id??cards[0]?.id??'';
  const id=filters.cardId||defaultCardId,{status}=filters;
  const write=user.perfil!=='Consulta', summary=view==='cartoes', purchases=view==='compras', future=view==='futuro', title=titleFor[view];
  const showForecast=view==='faturas',allCards=showForecast&&id===allCardsOption.id;
  const {data:panel,loading:panelLoading,error:panelError}=useFinancialQuery(api,id&&!allCards?'cartoes/'+id+'/painel':null,revision);
  const {data:familyInvoices,loading:familyLoading,error:familyError}=useFinancialQuery(api,allCards?'cartoes/faturas':null,revision);
  const invoiceLoading=allCards?familyLoading:panelLoading,invoiceError=allCards?familyError:panelError;
  const error=problem||invoiceError;
  const [totals,setTotals]=useState(null),[includeForecast,setIncludeForecast]=useState(false);
  const rememberInvoiceTotals=useCallback(rows=>{
    const next=[0n,0n,0n,0n];
    for(const row of rows){
      const actual=cents(row.total)??0n;
      const projected=cents(invoiceValue(row))??actual;
      next[0]+=actual;
      next[1]+=cents(row.pago)??0n;
      next[2]+=cents(invoicePayable(row))??0n;
      if(projected>actual)next[3]+=projected-actual;
    }
    setTotals(previous=>next.every((value,i)=>value===previous?.[i])?previous:next);
  },[]);
  const [competencia,setCompetencia]=useCompetencia(user,'cartoes-'+view,query.get('competencia'));
  function changeCompetencia(next){
    setCompetencia(next);
    if(query.has('competencia')){
      const params=new URLSearchParams(query);
      params.delete('competencia');
      setQuery(params,{replace:true});
    }
  }
  const invoiceStatus=row=>showForecast&&isForecastInvoice(row)?'Prevista':row.situacao??listInvoiceStatus(row);
  const faturaVinculada=query.get('fatura');
  const invoices=allCards?familyInvoices:panel?.faturas;
  const selectedInvoice=invoice??(faturaVinculada?invoices?.find(f=>f.id===faturaVinculada):null);
  const dialogCardId=allCards&&(action?.f?.cartao_id??selectedInvoice?.cartao_id);
  const {data:rowPanel,error:rowPanelError}=useFinancialQuery(api,dialogCardId?'cartoes/'+dialogCardId+'/painel':null,revision);
  const dialogPanel=allCards?rowPanel:panel;
  useEffect(()=>{
    let live=true;
    Promise.all(lookups.map(async key=>[key,await api('cadastros/'+key+'/opcoes')])).then(pairs=>{
      if(!live)return;
      setRefs(Object.fromEntries(pairs));
    }).catch(ex=>{if(live)fail(ex.message);});
    return()=>{live=false;};
  },[api,revision]);
  const reload=()=>{fail('');refresh(value=>value+1);};
  const saved=()=>{open(null);msg('Operação registrada.');reload();};
  const command=(type,f,state,event)=>open({type,f,state,event});
  const invoiceActions=row=>{
    const actions=[{id:'view',label:'Conferir itens',run:()=>setInvoice(row)}];
    if(!write||row.estado==='Cancelada'||future)return actions;
    if(Number(row.saldo)<0)actions.push({label:'Transferir crédito',run:()=>command('transferir_credito',row)});
    if(Number(row.saldo)>0&&!row.divergente&&!(row.valor_previsto!=null&&row.valor_confirmado==null))actions.push({id:'pay',label:'Pagar fatura',toolbar:true,run:()=>command('pagar_fatura',row)});
    if(row.estado==='Aberta'){
      if(!row.divergente&&!row.revisar_rateio&&!(row.valor_previsto!=null&&row.valor_confirmado==null))
        actions.push({label:'Fechar fatura',run:()=>command('estado_fatura',row,'Fechada')});
      if(!row.revisao||!Number(row.pago))actions.push({label:'Configurar ciclo',run:()=>command('ciclo_cartao',row)});
      if(!Number(row.total)&&!row.revisao)actions.push({label:'Cancelar ciclo vazio',run:()=>command('estado_fatura',row,'Cancelada')});
      if(allCards)actions.push({label:'Adicionar item',run:()=>command('ajustar_fatura',row)});
    }else{
      if(user.perfil==='Administrador')actions.push({label:'Reabrir fatura',run:()=>command('estado_fatura',row,'Aberta')});
      if(Number(row.saldo)>0)actions.push({label:'Refinanciar saldo',run:()=>command('refinanciar_fatura',row)});
    }
    return actions;
  };
  const invoiceColumns=[
    ...(showForecast?[{key:'cartao',label:'Cartão',width:205,accessor:row=>row.cartao??panel?.card.nome}]:[]),
    {...invoiceReferenceColumn(),compact:true},
    {key:'vencimento',label:'Vencimento',sortable:true,width:125,render:row=>data(row.vencimento)},
    {key:'situacao',label:'Situação',accessor:invoiceStatus,textValue:(value,row)=>row.vencida?value+' · Vencida':value,
      render:row=><Stack direction="row" gap={1} flexWrap="wrap"><Status label={invoiceStatus(row)}/>{row.vencida&&<Status label="Vencida"/>}</Stack>},
    ...(showForecast?[{...numeric('total','Valor da fatura'),accessor:invoiceValue,render:row=>brl(invoiceValue(row))},
      numeric('pago','Pago'),{...numeric('saldo','Saldo a pagar'),accessor:invoicePayable,
        render:row=>onlyForecast(row)?'A confirmar':brl(row.saldo)}]:[numeric('total','Total'),numeric('pago','Pago'),numeric('saldo','Saldo')]),
  ];
  const purchaseColumns=[
    {key:'descricao',label:'Compra',compact:true,render:row=><strong>{row.descricao}</strong>},
    {key:'numero',label:'Parcela',width:95,valueType:'integer',textValue:(value,row)=>value+'/'+row.quantidade},
    invoiceReferenceColumn('mes_referencia_fatura'),
    {key:'vencimento',label:'Vencimento',sortable:true,width:130,render:row=>data(row.vencimento)},
    numeric('valor','Valor'),numeric('pendente','Pendente'),
  ];
  const rows=purchases?(panel?.parcelas??[]).filter(row=>row.quantidade>1):(invoices??[])
    .filter(row=>(!showForecast||matchesCompetency(row.vencimento,competencia))&&
      (!future||row.competencia.slice(0,7)>panel.atual)&&(!status||invoiceStatus(row)===status||(status==='Vencida'&&row.vencida)));
  const filterValues={cardId:id,status},defaultFilters={cardId:defaultCardId,status:''};
  function applyInvoiceFilters(next){fail('');applyFilters(next);}
  function filterFields(draft,change){return <>
      {cards.length>0&&<MonettaLookup label={showForecast?"Meus cartões":"Meu cartão"} wrapOptions={showForecast} required value={draft.cardId} onChange={value=>change('cardId',value)}
        options={showForecast?[allCardsOption,...cards]:cards} getOptionLabel={card=>card.nome+(card.ativo?'':' (inativo)')}/>}
      {!summary&&!purchases&&<TextField select size={showForecast?"small":undefined} label="Situação" value={draft.status} onChange={e=>change('status',e.target.value)}
        slotProps={{select:{native:true},inputLabel:{shrink:true}}}>
        <option value="">Todas</option>{[...(showForecast?['Prevista']:[]),'Aberta','Fechada','Parcialmente paga','Paga','Vencida','Cancelada','Saldo credor','Compensada','Reclassificada'].map(x=><option key={x}>{x}</option>)}
      </TextField>}
  </>;}
  const filtersButton=!showForecast&&<FilterDialog values={filterValues} defaults={defaultFilters} onApply={applyInvoiceFilters}>
    {filterFields}
  </FilterDialog>;
  const current=monthSelection();
  const hasFilters=id!==defaultCardId||status||competencia.mode!=='month'||competencia.month!==current.month;
  const newBuy=write&&panel?.card.ativo&&<Button startIcon={<Add/>} variant="contained" onClick={()=>command('compra')}>Nova compra</Button>;
  return <Page title={title} actions={summary?<>{panel&&write&&<>{newBuy}<Button onClick={()=>command('ajustar_limite')}>{labels.ajustar_limite}</Button></>}{cards.length>0&&filtersButton}</>:showForecast&&
    <MonettaCompetenciaFilter value={competencia} onChange={changeCompetencia} label="Mês de referência" showLabel={false}/>}>
    <Feedback error={error} notice={notice} clear={()=>msg('')}/>
    {refs?.cartoes_credito.length===0&&<Typography>Inclua seu primeiro cartão em <Link to="/cadastros/cartoes-credito">Cadastros / Cartões de crédito</Link>.</Typography>}
    {summary&&<>{!panel&&id&&!error&&<CircularProgress/>}{panel&&<><CardSummary panel={panel} showLimits/>
      <Paper variant="outlined" sx={{p:4}}><Typography variant="h2">{panel.card.nome} · final {panel.card.final}</Typography>
        <Typography>Corte no dia {panel.card.fechamento} · Vencimento no dia {panel.card.vencimento}</Typography>
        <Typography>Compras parceladas {brl(panel.parcelado)} · Compromissos futuros {brl(panel.futuro)}</Typography>
        <Typography>Parcelas futuras conhecidas {brl(panel.parcelas_futuras)} · Faturas em aberto até o ciclo atual {brl(panel.faturas_em_aberto)}</Typography>
        <Button component={Link} to={'/movimentacoes/faturas-cartoes?cartao='+id}>Consultar faturas</Button>
      </Paper></>}</>}
    {!summary&&refs?.cartoes_credito.length!==0&&<>
      {panel&&future&&<Paper variant="outlined" sx={{p:4}}><Typography variant="caption">Saldo após o ciclo atual</Typography><Typography variant="h2">{brl(panel.futuro)}</Typography></Paper>}
      {panel&&purchases&&<Paper variant="outlined" sx={{p:4}}><Typography variant="caption">Total das compras parceladas</Typography><Typography variant="h2">{brl(panel.parcelado)}</Typography></Paper>}
      {showForecast&&<Stack component="section" aria-label="Filtros das faturas"
        direction={{xs:'column',sm:'row'}} flexWrap="wrap" alignItems={{sm:'center'}} gap={2}
        sx={{'& > .MuiStack-root':{flex:{sm:'1 1 390px'},width:{xs:'100%',sm:'auto'},maxWidth:{sm:560}},
          '& > .MuiTextField-root':{minWidth:{sm:190}}}}>
        {filterFields(filterValues,(key,value)=>applyInvoiceFilters({...filterValues,[key]:value}))}
        {hasFilters&&<MonettaButton action="custom" variant="text" label="Limpar filtros" onClick={()=>{
          applyInvoiceFilters(defaultFilters);
          changeCompetencia(current);
        }}/>}
      </Stack>}
      <Stack direction={{xs:'column',md:'row'}} gap={2} sx={showForecast?{flex:1,minWidth:0,minHeight:0}:{display:'contents'}}>
      {showForecast&&totals&&!invoiceLoading&&!invoiceError&&<InvoiceTotals totals={totals} includeForecast={includeForecast} onIncludeForecast={setIncludeForecast}/>}
      <Box sx={showForecast?{display:'flex',flexDirection:'column',flex:1,minWidth:0,minHeight:0}:{display:'contents'}}>
      <MonettaGrid gridId={'cartoes-'+view} label={title} columns={purchases?purchaseColumns:invoiceColumns} rows={rows}
        onAdd={write&&purchases?()=>command('compra'):undefined} recordChange={recordChange}
        recordActions={{addLabel:'Nova compra',addDisabledReason:!panel?.card.ativo?'A inclusão exige um cartão ativo.':undefined,
          defaultAction:'view',matchesInsert:purchases?(row,documentId)=>row.documento_id===documentId:undefined}}
        searchFields={[...(!showForecast?[{key:'cartao',label:'Cartão',accessor:()=>panel?.card.nome}]:[]),
          ...(purchases?[{key:'ocorrencia',label:'Data da compra'},{key:'processamento',label:'Processamento'}]:
            [{key:'inicio',label:'Início do ciclo'},{key:'fechamento',label:'Fechamento',valueType:'date'}])]}
        pageResetKey={JSON.stringify([pageResetKey,competencia])}
        emptyMessage={showForecast?'Nenhuma fatura no período consultado.':undefined} loading={(invoiceLoading||!refs)&&!error} error={invoiceError||(!invoices&&problem)} onRefresh={reload}
        defaultSorting={[{columnId:'vencimento',direction:'asc'}]}
        actions={purchases?row=>[{id:'view',label:'Ver documento',run:async()=>{try{setPurchase(await api('financeiro/documentos/'+row.documento_id));}catch(ex){fail(ex.message);}}}]:invoiceActions}
        onFilteredRowsChange={showForecast?rememberInvoiceTotals:undefined}
        toolbar={(!purchases||cards.length>0)&&filtersButton}
        listActions={panel&&write&&view==='faturas'?['ciclo_cartao','ajustar_fatura'].map(key=>({
          id:key,label:labels[key],toolbar:true,onExecute:()=>command(key),
        })):undefined}/>
      </Box>
      </Stack>
    </>}
    {(selectedInvoice||action)&&dialogCardId&&!dialogPanel&&<RecordDialog title="Carregar cartão" showClose
      onClose={()=>{setInvoice(null);open(null);if(faturaVinculada)setQuery({cartao:id});}}>
      {rowPanelError?<Alert severity="error">{rowPanelError}</Alert>:<CircularProgress aria-label="Carregando cartão"/>}
    </RecordDialog>}
    {selectedInvoice&&dialogPanel&&<InvoiceDetails api={api}
      f={dialogPanel.faturas.find(row=>row.id===selectedInvoice.id)??selectedInvoice} panel={dialogPanel} user={user} command={command}
      close={()=>{setInvoice(null);if(faturaVinculada)setQuery(id?{cartao:id}:{});}}/>}
    {purchase&&<DocumentDetails doc={purchase} close={()=>setPurchase(null)}/>}
    {action&&dialogPanel&&refs&&(action.type==='compra'?<Entry api={api} refs={refs} action={{type:'lancar',natureza:'Despesa',title:'Compra no cartão',cartao:id}}
      done={(_,__,result)=>{if(purchases)reportChange('insert',result?.id);saved();}} close={()=>open(null)}/>:
      <OperacaoCartao api={api} refs={refs} panel={dialogPanel} action={action} close={()=>open(null)} saved={saved}/>)}
  </Page>;
}
export const MeusCartoesPage=props=><CreditPage {...props} view="cartoes"/>;
export const FaturasPage=props=><CreditPage {...props} view="faturas"/>;
export const ComprasParceladasPage=props=><CreditPage {...props} view="compras"/>;
export const CompromissosFuturosPage=props=><CreditPage {...props} view="futuro"/>;
