import React,{useEffect,useState} from 'react';
import {Alert,Checkbox,FormControlLabel,Stack,TextField,Typography} from '@mui/material';
import {Link,useSearchParams} from 'react-router-dom';
import {dateBR,money,Select} from './CamposFinanceiros.jsx';
import {MonettaLookup} from './ui/MonettaLookup.jsx';
import {MonettaGrid,useMonettaGridChange} from './shared/components/3TonDataGrid/MonettaGrid.jsx';
import {Status} from './ui/Status.jsx';
import {DeleteDialog,Feedback,FormRow,Page,RecordDialog} from './ui/Page.jsx';
import {FilterDialog,useFilters} from './ui/FilterDialog.jsx';
import {useMonettaActionState} from './ui/useMonettaActionState.js';
import {CalendarioReceitas} from './recorrencia/Calendario.jsx';
import {calculos,MemoriaReceita,mesesRecebimento,naturezas,regrasData} from './recorrencia/CamposReceita.jsx';
import {endpoint,incomeEndpoint,FormularioRecorrencia,Impacto,monthBR,monthNow,periodLabel,periodicidades,usePreviewCommand} from './recorrencia/Formulario.jsx';

const statuses=['Programada','Ativa','Suspensa','Encerrada','Cancelada'];
const operationLabels={
  suspender:'Suspender',reativar:'Reativar',encerrar:'Encerrar',cancelar:'Cancelar recorrência',prorrogar:'Prorrogar',alterar_periodo:'Alterar período',
};
const subjects={
  recorrencia_incluir:'Inclusão',recorrencia_alterar:'Alteração',recorrencia_situacao:'Mudança de situação',
  recorrencia_gerar:'Geração automática',recorrencia_falha_geracao:'Falha na geração',
};
const references=['contrapartes','categorias','contas_financeiras','tipos_pagamento','cartoes_credito'];
const dateLabels={suspender:'Competência inicial da suspensão',reativar:'Competência de retomada',encerrar:'Primeira competência sem cobrança',
  cancelar:'Primeira competência sem cobrança',prorrogar:'Nova competência final'};
const asOptions=values=>values.map(nome=>({id:nome,nome}));
const expenseFields=[
  ['descricao','Descrição'],['contraparte','Credor'],['categoria','Categoria'],['conta','Conta / cartão'],
  ['pagamento','Meio de pagamento'],['valor','Valor por ocorrência',r=>money(r.valor)],
  ['periodicidade','Periodicidade',r=>periodicidades[r.periodicidade]],['dia_vencimento','Dia da cobrança'],
  ['inicio','Competência inicial',r=>monthBR(r.inicio)],['fim','Competência final',r=>r.fim?monthBR(r.fim):'Sem término'],
  ['proximo_vencimento','Próximo vencimento',r=>dateBR(r.proximo_vencimento)||'—'],['situacao','Situação',r=><Status label={r.situacao}/>],
];
const incomeFields=[
  ['descricao','Descrição'],['contraparte','Fonte pagadora'],['categoria','Categoria'],['natureza_receita','Natureza'],['conta','Conta de destino'],
  ['pagamento','Forma de recebimento'],['tipo_calculo','Cálculo'],['valor','Valor-base',r=>money(r.valor)],
  ['periodicidade','Periodicidade',r=>periodicidades[r.periodicidade]],['regra_data','Regra de recebimento',r=>regrasData[r.regra_data]],
  ['inicio','Competência inicial',r=>monthBR(r.inicio)],['fim','Competência final',r=>r.fim?monthBR(r.fim):'Sem término'],
  ['proximo_vencimento','Próximo recebimento',r=>dateBR(r.proximo_vencimento)||'—'],['proximo_valor','Próximo valor',r=>r.proximo_valor==null?'—':money(r.proximo_valor)],
  ['situacao','Situação',r=><Status label={r.situacao}/>],
];
const gridColumns=fields=>fields.map(([key,label,render],i)=>({
  key,label,render,compact:i===0,
  ...(key==='periodicidade'?{valueType:'integer',textValue:value=>periodicidades[value]??''}:{}),
}));
const expenseOccurrences=[
  {key:'competencia',label:'Competência',compact:true,render:r=>monthBR(r.competencia)},
  {key:'ocorrencia',label:'Ocorrência',render:r=>dateBR(r.ocorrencia)},
  {key:'vencimento',label:'Vencimento',render:r=>dateBR(r.vencimento)},
  {key:'valor',label:'Valor',render:r=>money(r.valor)},
  {key:'situacao',label:'Situação',render:r=><Status label={r.situacao}/>},
  {key:'excecao',label:'Alteração individual',valueType:'boolean',render:r=>r.excecao?'Sim':'—'},
];

const incomeOccurrences=[
  {key:'competencia',label:'Competência',compact:true,render:r=>monthBR(r.competencia)},
  {key:'vencimento',label:'Data prevista',render:r=>dateBR(r.vencimento)},
  {key:'data_recebimento',label:'Último recebimento',render:r=>dateBR(r.data_recebimento)||'—'},
  {key:'valor',label:'Previsto',render:r=>money(r.valor)},
  {key:'valor_recebido',label:'Recebido',render:r=>money(r.valor_recebido)},
  {key:'diferenca',label:'Diferença',render:r=>r.diferenca==null?'—':money(r.diferenca)},
  {key:'conta',label:'Conta prevista / efetiva',accessor:r=>[r.conta,r.contas_recebimento].filter(Boolean).join(' · ')},
  {key:'situacao',label:'Situação',render:r=><Status label={r.situacao}/>},
  {key:'excecao',label:'Alteração individual',valueType:'boolean',render:r=>r.excecao?'Sim':'—'},
];

export function ReceitasRecorrentesPage(props){
  return <RecorrenciasPage {...props} revenue/>;
}

export default function RecorrenciasPage({api,user,openNew,revenue=false}){
  const endpointPath=revenue?incomeEndpoint:endpoint;
  const title=revenue?'Receitas Recorrentes':'Despesas Recorrentes';
  const fields=revenue?incomeFields:expenseFields;
  const writable=user.perfil!=='Consulta';
  const [search,setSearch]=useSearchParams();
  const source=search.get('recorrencia');
  const [rows,setRows]=useState(null),[refs,setRefs]=useState(null),[error,fail]=useState(''),[notice,message]=useState('');
  const [revision,reload]=useState(0);
  const [loaded,setLoaded]=useState(null);
  const [recordChange,reportChange]=useMonettaGridChange();
  const {filters,applyFilters,pageResetKey}=useFilters();
  const [dialog,open]=useState(()=>source?{mode:'consultar',id:source}:openNew&&writable?{mode:'novo'}:null);

  useEffect(()=>{
    let active=true;
    fail('');
    Promise.all([api(endpointPath),Promise.all(references.map(async key=>[key,await api('cadastros/'+key+'/opcoes')]))])
      .then(([items,options])=>{if(active){setRows(items);setRefs(Object.fromEntries(options));}})
      .catch(ex=>{if(active)fail(ex.message);})
      .finally(()=>{if(active)setLoaded({revision,endpointPath});});
    return()=>{active=false;};
  },[api,revision,endpointPath]);

  function close(){
    open(null);
    if(source||openNew)setSearch({}, {replace:true});
  }
  function saved(result){
    if(dialog.mode==='excluir')reportChange('delete',dialog.id);
    else if(['novo','duplicar'].includes(dialog.mode))reportChange('insert',result?.id);
    else reportChange('edit');
    close();message(result?.incluidos?('Operação registrada. '+result.incluidos+' lançamento(s) gerado(s).'):'Operação registrada.');
    reload(n=>n+1);
  }
  function actions(row){
    const current=monthNow();
    const live=!row.interrupcao&&(!row.fim||row.fim.slice(0,7)>=current);
    const item=(mode,label,id=mode)=>({id,label,run:()=>open({id:row.id,mode})});
    return [
      item('consultar','Consultar','view'),item('lancamentos','Visualizar lançamentos gerados'),item('historico','Visualizar histórico','history'),
      ...(writable?[
        ...(live?[item('alterar','Alterar','edit')]:[]),
        ...(!row.interrupcao&&revenue?[item('alterar_periodo','Alterar período')]:[]),
        ...(live?[item('suspender','Suspender'),...(row.tem_suspensoes?[item('reativar','Reativar')]:[]),
          item('encerrar','Encerrar'),item('cancelar','Cancelar recorrência')]:[]),
        ...(!revenue&&!row.interrupcao&&row.fim?[item('prorrogar','Prorrogar')]:[]),
        item('duplicar','Duplicar','duplicate'),
      ]:[]),
      ...(user.perfil==='Administrador'&&row.pode_excluir?[item('excluir','Excluir definitivamente','delete')]:[]),
    ];
  }
  const filtered=(loaded?.endpointPath===endpointPath?rows??[]:[])
    .filter(row=>Object.entries(filters).every(([key,value])=>!value||String(row[key])===value));
  const lookupFilters=[
    [revenue?'Fonte pagadora':'Credor','contraparte_id',refs?.contrapartes],
    ['Categoria','categoria_id',refs?.categorias],['Conta financeira','conta_id',refs?.contas_financeiras],
    ...(!revenue?[['Meio de pagamento','pagamento_id',refs?.tipos_pagamento]]:[]),
  ];
  const filterFields=[
    ...(revenue?[['Natureza da receita','natureza_receita',naturezas],['Tipo de cálculo','tipo_calculo',calculos]]:[]),
    ['Situação','situacao',asOptions(statuses)],
    ['Periodicidade','periodicidade',Object.entries(periodicidades).map(([id,nome])=>({id,nome}))],
  ];

  return <Page title={title}>
    <Feedback error={error} notice={notice} clear={()=>message('')}/>
    {rows?.some(row=>row.erro_geracao)&&<Alert severity="warning">Há recorrências com falha na geração. Consulte o histórico do registro para ver o motivo.</Alert>}
    <MonettaGrid gridId={revenue?'receitas-recorrentes':'despesas-recorrentes'} label={title} columns={gridColumns(fields)} rows={filtered}
      recordChange={recordChange} onAdd={writable?()=>open({mode:'novo'}):undefined}
      recordActions={{addLabel:revenue?'Nova receita recorrente':'Nova despesa recorrente',
        addDisabledReason:!refs?'Aguarde os dados do formulário.':undefined,defaultAction:writable?undefined:'view',
        edit:writable?()=> 'A alteração exige uma recorrência vigente.':false,
        delete:user.perfil==='Administrador'?()=> 'Esta recorrência possui lançamentos protegidos pelo histórico financeiro.':false}}
      defaultSorting={[{columnId:'descricao',direction:'asc'}]} pageResetKey={pageResetKey}
      searchFields={[{key:'observacoes',label:'Observações'}]}
      loading={(loaded?.revision!==revision||loaded?.endpointPath!==endpointPath)&&!error} error={error} actions={actions} onRefresh={()=>reload(n=>n+1)}
      listActions={revenue?searched=>[
        {id:'calendar',label:'Calendário de dias úteis',toolbar:true,onExecute:()=>open({mode:'calendario'})},
        {id:'exportCsv',label:'Exportar CSV',toolbar:true,disabledReason:!searched.length?'Nenhum resultado para exportar.':undefined,
          onExecute:()=>exportarReceitas(searched)},
      ]:undefined}
      toolbar={<FilterDialog values={filters} onApply={applyFilters}>
          {(draft,change)=><FormRow>
            {lookupFilters.map(([label,key,options])=><MonettaLookup key={key} label={label} options={options}
              loading={!refs&&!error} value={draft[key]??''} onChange={value=>change(key,value)}/>)}
            {filterFields.map(([label,key,options])=><Select key={key} label={label} options={options}
              value={draft[key]??''} onChange={e=>change(key,e.target.value)}/>)}
          </FormRow>}
        </FilterDialog>
      }/>
    {dialog&&(dialog.mode==='novo'&&refs?<FormularioRecorrencia {...{api,refs,revenue}} close={close} done={saved}/>:
      dialog.mode==='calendario'?<CalendarioReceitas {...{api,writable,close}} path={endpointPath+'/calendario'}/> :
      dialog.id?<SeriesDialog key={dialog.mode+dialog.id} {...{api,refs,dialog,revenue,endpointPath,fields}} close={close} done={saved}/>:null)}
  </Page>;
}

export function ConsultaRecorrencia({api,id,close,revenue}){
  return <SeriesDialog api={api} dialog={{id,mode:'consultar'}} close={close} revenue={revenue}
    endpointPath={revenue?incomeEndpoint:endpoint} fields={revenue?incomeFields:expenseFields}/>;
}

function SeriesDialog({api,refs,dialog,close,done,revenue,endpointPath,fields}){
  const subject=revenue?'receita':'despesa';
  const [memory,showMemory]=useState(null);
  const [data,show]=useState(null),[error,fail]=useState('');
  const {id,mode}=dialog;
  const extra=['lancamentos','historico'].includes(mode)?'/'+mode:'';
  useEffect(()=>{
    let active=true;
    Promise.all([api(endpointPath+'/'+id),extra?api(endpointPath+'/'+id+extra):null])
      .then(([series,entries])=>{if(active)show({series,entries});}).catch(ex=>{if(active)fail(ex.message);});
    return()=>{active=false;};
  },[api,id,extra,endpointPath]);
  if(!data)return <RecordDialog title={revenue?'Receita recorrente':'Despesa recorrente'} onClose={close}>
    {error?<Alert severity="error">{error}</Alert>:<Typography role="status">Carregando recorrência…</Typography>}

  </RecordDialog>;
  const {series,entries}=data;
  if((mode==='alterar'||mode==='duplicar')&&refs)return <FormularioRecorrencia {...{api,refs,series,close,done,revenue}} duplicate={mode==='duplicar'}/>;
  if(mode==='excluir')return <DeleteSeries {...{api,series,close,done,endpointPath}}/>;
  if(Object.hasOwn(operationLabels,mode))return <Lifecycle {...{api,series,mode,close,done,revenue,endpointPath}}/>;
  const title=mode==='lancamentos'?'Lançamentos gerados':mode==='historico'?'Histórico da recorrência':'Consultar '+subject+' recorrente';
  const effective=series.inicio>monthNow()?series.inicio:monthNow();
  const rule=series.vigencias.findLast(r=>r.vigencia<=effective)??series.vigencias[0];
  return <RecordDialog title={title} onClose={close} maxWidth={mode==='lancamentos'?'lg':'sm'}
    actions={(_,exit)=>[
      mode==='lancamentos'&&{action:'view',label:'Abrir em '+(revenue?'Receitas':'Despesas'),
        component:Link,to:'/movimentacoes/'+(revenue?'receitas':'despesas')+'?recorrencia='+id},
      {action:'close',onClick:exit},
    ]}><Stack spacing={3}>
    <Typography variant="h2">{series.descricao}</Typography>
    {mode==='consultar'&&<>
      <FormRow>{fields.slice(1).map(([key,label,render])=><Stack key={key}>
        <Typography color="text.secondary" variant="body2">{label}</Typography>
        <Stack alignItems="flex-start">{render?render(series):series[key]||'—'}</Stack>
      </Stack>)}</FormRow>
      {revenue&&<Typography>{mesesRecebimento[rule.deslocamento]}{rule.dia_vencimento!=null?' · Dia '+rule.dia_vencimento:''}</Typography>}
      {series.interrupcao&&<Typography>{series.motivo_interrupcao} a partir de {monthBR(series.interrupcao)}</Typography>}
      {rule.observacoes&&<Typography>{rule.observacoes}</Typography>}
      {series.suspensoes.map(s=><Typography key={s.inicio}>Suspensão desde {monthBR(s.inicio)} · {s.retomada?`Retomada em ${monthBR(s.retomada)}`:'Sem retomada definida'}</Typography>)}
      {series.erro_geracao&&<Alert severity="warning">{series.erro_geracao}</Alert>}
    </>}
    {mode==='lancamentos'&&<MonettaGrid gridId={revenue?'receitas-geradas':'despesas-geradas'} fillHeight={false}
      label="Lançamentos gerados" columns={revenue?incomeOccurrences:expenseOccurrences}
      actions={revenue?item=>item.memoria?[{label:'Ver memória de cálculo',run:()=>showMemory(item)}]:[]:undefined}
      rows={entries.map(row=>({...row,descricao:monthBR(row.competencia)}))}/>}
    {mode==='historico'&&<Stack spacing={2}>
      {!entries.length&&<Typography>Nenhuma alteração registrada.</Typography>}
      {entries.map(event=><History key={event.id} event={event} revenue={revenue}/>)}
    </Stack>}

    {memory&&<RecordDialog title={'Memória de cálculo · '+monthBR(memory.competencia)} onClose={()=>showMemory(null)}>
      <MemoriaReceita data={memory.memoria}/>

    </RecordDialog>}
  </Stack></RecordDialog>;
}

function History({event,revenue}){
  const details=event.detalhes??{};
  return <Stack component="article" sx={{p:3,border:1,borderColor:'divider',borderRadius:1}}>
    <Typography fontWeight={700}>{operationLabels[details.acao]??subjects[revenue?event.operacao.replace(/^receita_/,''):event.operacao]??event.operacao}</Typography>
    <Typography variant="body2" color="text.secondary">{event.usuario} · {new Date(event.instante).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}</Typography>
    {details.periodo_novo?<Typography>{periodLabel(details.periodo_anterior)} → {periodLabel(details.periodo_novo)}</Typography>:
      details.vigencia&&<Typography>Vigência em {monthBR(details.vigencia)}</Typography>}
    {details.valor_anterior&&<Typography>{money(details.valor_anterior)} → {money(details.valor_novo)}</Typography>}
    {details.campos?.length>0&&<Typography>Campos alterados · {details.campos.map(key=>historyFields[key]??key).join(', ')}</Typography>}
    {(details.alterados>0||details.incluidos>0)&&<Typography>{details.alterados??0} alterado(s) · {details.incluidos??0} gerado(s){details.cancelados>0?' · '+details.cancelados+' cancelado(s)':''}</Typography>}
    {revenue&&details.campos?.filter(key=>!['valor'].includes(key)).map(key=><Typography variant="body2" key={key}>
      {historyFields[key]??key} · {historyValue(key,details.antes?.[key])} → {historyValue(key,details.depois?.[key])}
    </Typography>)}
    {details.memoria_nova&&<MemoriaReceita data={details.memoria_nova}/>}
    {details.motivo&&<Typography>{details.motivo}</Typography>}
  </Stack>;
}

const historyFields={descricao:'Descrição',observacoes:'Observações',contraparte_id:'Credor',categoria_id:'Categoria',
  conta_id:'Conta financeira',pagamento_id:'Meio de pagamento',cartao_id:'Cartão',valor:'Valor',dia_vencimento:'Dia da cobrança',periodicidade:'Periodicidade',natureza_receita:'Natureza da receita',
  tipo_calculo:'Tipo de cálculo',regra_data:'Regra de recebimento',deslocamento:'Mês de recebimento',ajuste_data:'Ajuste da data',
  sabado_pagamento:'Sábado útil para pagamento',descontar_feriados:'Descontar feriados',descontar_folgas:'Descontar folgas',uf:'UF',municipio:'Município'};

function DeleteSeries({api,series,close,done,endpointPath}){
  const {busy,begin,end}=useMonettaActionState();
  const [error,fail]=useState('');
  async function confirm(){
    if(!begin())return;
    fail('');
    try{await api(endpointPath+'/'+series.id,'DELETE',{versao:series.versao});done();}
    catch(ex){fail(ex.message);}
    finally{end();}
  }
  return <DeleteDialog record={series.descricao} description="O cadastro e os lançamentos pendentes elegíveis serão removidos. O histórico de auditoria será mantido."
    onCancel={close} onConfirm={confirm} {...{busy,error}}/>;
}

function Lifecycle({api,series,mode,close,done,revenue,endpointPath}){
  const [dirty,setDirty]=useState(false),[retroactive,setRetroactive]=useState(false);
  const [pause,setPause]=useState('');
  const [start,setStart]=useState(series.inicio),[end,setEnd]=useState(series.fim??'');
  const [withoutEnd,setWithoutEnd]=useState(!series.fim);
  const command=usePreviewCommand(api,revenue?'receita_recorrencia_situacao':'recorrencia_situacao',done,endpointPath);
  const current=monthNow();
  const canResume=s=>!s.retomada||s.retomada>current;
  const pauses=series.suspensoes.filter(s=>retroactive||canResume(s));
  const options=pauses.map(s=>({id:s.inicio,nome:monthBR(s.inicio)+(s.retomada?' a '+monthBR(s.retomada):' · Sem retomada definida')}));
  const selectedPause=pause||options[0]?.id||'';
  const cancellation=['suspender','encerrar','cancelar'].includes(mode);
  const changesPeriod=mode==='alterar_periodo';
  function markChanged(){setDirty(true);command.reset();}
  function submit(e){
    e.preventDefault();
    const body=Object.fromEntries(new FormData(e.currentTarget));
    void command.execute({...body,id:series.id,versao:series.versao,acao:mode,cancelar_pendentes:!!body.cancelar_pendentes,gerar_retroativo:retroactive,
      ...(changesPeriod?{sem_termino:withoutEnd,substituir_excecoes:!!body.substituir_excecoes}:{})});
  }
  return <RecordDialog title={operationLabels[mode]} onClose={close} dirty={dirty} busy={command.busy} maxWidth={changesPeriod?'md':'sm'} actions={(form,close)=>[
    {action:command.preview?'confirm':'view',label:command.preview?'Confirmar':'Ver prévia',type:'submit',form,loading:command.busy,disabled:mode==='reativar'&&!options.length},
    {action:'cancel',onClick:close},
  ]}>{(_,formId)=>
    <Stack component="form" id={formId} onSubmit={submit} onChange={markChanged} spacing={3} sx={{pt:1}}>
      <Typography fontWeight={700}>{series.descricao}</Typography>
      {mode==='reativar'&&<>
        <FormControlLabel control={<Checkbox checked={retroactive} onChange={e=>{
          const next=e.target.checked;
          setRetroactive(next);
          setPause(series.suspensoes.some(s=>s.inicio===selectedPause&&(next||canResume(s)))?selectedPause:'');
        }}/>} label="Autorizar retomada em competência anterior à atual"/>
        {options.length?<MonettaLookup label="Suspensão" name="suspensao" required options={options} value={selectedPause}
          onChange={value=>{setPause(value);markChanged();}}/>:
          <Alert severity="info">Nenhuma suspensão disponível para reativar.</Alert>}
      </>}
      {changesPeriod?<>
        <FormRow columns={withoutEnd?1:2}>
          <TextField type="month" label="Competência inicial" name="inicio" required value={start}
            onChange={e=>setStart(e.target.value)} slotProps={{inputLabel:{shrink:true}}}/>
          {!withoutEnd&&<TextField type="month" label="Competência final" name="fim" required value={end}
            onChange={e=>setEnd(e.target.value)} slotProps={{inputLabel:{shrink:true},htmlInput:{min:start}}}/>}
        </FormRow>
        <FormControlLabel control={<Checkbox checked={withoutEnd} onChange={e=>setWithoutEnd(e.target.checked)}/>} label="Sem previsão de término"/>
        <Typography variant="body2" color="text.secondary">Confira na prévia quais lançamentos serão gerados, cancelados ou preservados.</Typography>
        <FormControlLabel control={<Checkbox name="substituir_excecoes"/>} label="Cancelar também os ajustes individuais elegíveis fora do período"/>
      </>:<TextField type="month" label={revenue?dateLabels[mode].replace('cobrança','recebimento'):dateLabels[mode]} name="competencia" required
        defaultValue={mode==='prorrogar'?'':mode==='cancelar'||current>=series.inicio?current:series.inicio}
        slotProps={{inputLabel:{shrink:true},htmlInput:{min:mode==='prorrogar'?series.fim:retroactive?series.inicio:current}}}/>}
      {mode==='suspender'&&<TextField type="month" label="Competência de reativação (opcional)" name="retomada" slotProps={{inputLabel:{shrink:true}}}/>}
      {cancellation&&<FormControlLabel control={<Checkbox name="cancelar_pendentes"/>} label="Cancelar os lançamentos pendentes elegíveis no período afetado"/>}
      <TextField label="Motivo (opcional)" name="motivo" multiline slotProps={{htmlInput:{maxLength:300}}}/>
      {command.preview&&<Impacto data={command.preview} revenue={revenue}/>}
      {command.error&&<Alert severity="error">{command.error}</Alert>}
    </Stack>}
  </RecordDialog>;
}

function historyValue(key,value){
  if(value==null) return '—';
  if(typeof value==='boolean') return value?'Sim':'Não';
  if(key==='regra_data') return regrasData[value];
  if(key==='deslocamento') return mesesRecebimento[value];
  if(key==='periodicidade') return periodicidades[value];
  return value;
}

function exportarReceitas(rows){
  const csvCell=value=>{
    const text=String(value??'');
    const safe=/^[\s]*[=+@-]/.test(text)?"'"+text:text;
    return '"'+safe.replaceAll('"','""')+'"';
  };
  const lines=[incomeFields.map(([,label])=>label),...rows.map(row=>incomeFields.map(([key])=>{
    if(key==='regra_data') return regrasData[row[key]];
    if(key==='periodicidade') return periodicidades[row[key]];
    return row[key];
  }))];
  const url=URL.createObjectURL(new Blob(['\uFEFF',lines.map(line=>line.map(csvCell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');
  link.href=url;link.download='receitas-recorrentes.csv';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
