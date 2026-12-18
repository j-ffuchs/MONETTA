import {useMonettaActionState} from '../ui/useMonettaActionState.js';
import React,{useState} from 'react';
import {Alert,Checkbox,FormControl,FormControlLabel,FormLabel,Paper,Radio,RadioGroup,Stack,TextField,Typography} from '@mui/material';
import {dateBR,money,Select,today} from '../CamposFinanceiros.jsx';
import {CamposReceita,MemoriaReceita} from './CamposReceita.jsx';
import {MonettaGrid} from '../shared/components/3TonDataGrid/MonettaGrid.jsx';
import {FormRow,RecordDialog} from '../ui/Page.jsx';
import {useLookupChanges} from '../ui/LookupModalProvider.jsx';
import {MonettaLookup} from '../ui/MonettaLookup.jsx';
import {useCategoriaCredor} from '../useCategoriaCredor.js';

export const endpoint='financeiro/recorrencias';
export const incomeEndpoint='financeiro/receitas-recorrentes';
export const monthNow=()=>today().slice(0,7);
export const monthBR=value=>value?value.slice(0,7).split('-').reverse().join('/'):'—';
export const periodLabel=period=>period.fim?monthBR(period.inicio)+' a '+monthBR(period.fim):'Desde '+monthBR(period.inicio)+' · Sem término';
export const periodicidades={1:'Mensal',2:'Bimestral',3:'Trimestral',6:'Semestral',12:'Anual'};
const cadences=Object.entries(periodicidades).map(([id,nome])=>({id,nome}));
const scopes=[
  ['individual','Apenas este lançamento','Altera somente a cobrança selecionada e registra uma exceção.'],
  ['a_partir','Este lançamento e os próximos','Aplica as mudanças à cobrança selecionada e às seguintes elegíveis.'],
  ['proximos','Apenas os próximos lançamentos','Preserva a cobrança selecionada e aplica as mudanças a partir da próxima competência da série.'],
];

export function Impacto({data,creating=false,account,payment,revenue=false}){
  const summary=creating&&revenue?[
    ['Descrição',data.descricao],['Fonte pagadora',data.contraparte??'—'],['Conta de destino',account],
    [data.tipo_calculo==='Dia útil'?'Valor por dia útil':data.tipo_calculo==='Estimado'?'Valor estimado':'Valor por ocorrência',money(data.valor)],
    ['Lançamentos a gerar',data.incluidos],['Primeiro recebimento previsto',dateBR(data.primeiro_vencimento)||'—'],
    ['Último recebimento previsto',dateBR(data.ultimo_vencimento)||'—'],['Total previsto no período gerado',money(data.total_novo)],
    ...(data.janela?[['Projeção para '+data.janela+' competências',money(data.total_janela)]]:[]),
  ]:creating?[
    ['Valor por ocorrência',money(data.valor)],['Lançamentos a gerar',data.incluidos],
    ['Total previsto no período',money(data.total_novo)],
    ['Primeiro vencimento',dateBR(data.primeiro_vencimento)||'—'],
    ['Último vencimento',dateBR(data.ultimo_vencimento)||'—'],
    ['Conta financeira',account||'Conta de pagamento da fatura'],['Meio de pagamento',payment],
    ...(data.sem_termino?[
      ['Custo médio mensal estimado',money(data.custo_mensal)],['Projeção anual estimada',money(data.projecao_anual)]
    ]:[])
  ]:[
    ...(data.periodo_novo?[
      ['Período anterior',periodLabel(data.periodo_anterior)],['Novo período',periodLabel(data.periodo_novo)],
    ]:[['Competência de vigência',monthBR(data.vigencia)]]),['Lançamentos alterados',data.alterados],
    ['Lançamentos preservados',data.preservados],['Lançamentos a gerar',data.incluidos],['Lançamentos a cancelar',data.cancelados],
    ...(data.valor_anterior?[[revenue?'Valor-base anterior':'Valor por ocorrência antes',money(data.valor_anterior)],[revenue?'Novo valor-base':'Novo valor por ocorrência',money(data.valor_novo)]]:[]),
    ['Total atualizado dos lançamentos',money(data.total_novo)],['Diferença no período gerado',money(data.diferenca)],
    ...(data.excecoes?[['Alterações individuais alcançadas',data.excecoes]]:[])
  ];
  return <Paper variant="outlined" sx={{p:3}} aria-live="polite">
    <Typography variant="h3" sx={{mb:2}}>{creating?'Resumo antes de incluir':'Prévia do impacto financeiro'}</Typography>
    <FormRow>{summary.map(([label,value])=><Stack key={label}>
      <Typography color="text.secondary" variant="body2">{label}</Typography><Typography fontWeight={700}>{value}</Typography>
    </Stack>)}</FormRow>
    {data.ocorrencias?.length>0&&(data.tipo_calculo==='Dia útil'||data.sem_termino)&&<Stack sx={{mt:3}}>
      <MonettaGrid gridId="previsao-competencias" fillHeight={false} label="Previsão por competência" columns={[
        {key:'competencia',label:'Competência',compact:true,render:r=>monthBR(r.competencia)},
        {key:'vencimento',label:'Recebimento previsto',render:r=>dateBR(r.vencimento)},
        {key:'valor',label:'Valor previsto',render:r=>money(r.valor)},
        ...(data.tipo_calculo==='Dia útil'?[{key:'dias',label:'Dias considerados',valueType:'integer',accessor:r=>r.memoria.dias_considerados}]:[]),
      ]} rows={data.ocorrencias} getRowId={r=>r.competencia}/>
    </Stack>}
    {data.impacto?.length>0&&<Stack sx={{mt:3}}>
      <MonettaGrid gridId="previa-lancamentos" fillHeight={false} label="Lançamentos na prévia" columns={[
        {key:'competencia',label:'Competência',compact:true,render:r=>monthBR(r.competencia)},
        {key:'acao',label:'Ação'},
        {key:'anterior',label:'Previsto antes',render:r=>r.anterior==null?'—':money(r.anterior)},
        {key:'novo',label:'Previsto depois',render:r=>r.novo==null?'—':money(r.novo)},
      ]} rows={data.impacto} getRowId={r=>r.competencia}/>
    </Stack>}
    {data.memoria_nova&&<MemoriaReceita data={data.memoria_nova}/>}
  </Paper>;
}

export function usePreviewCommand(api,type,done,path=endpoint){
  const {busy,begin,end}=useMonettaActionState();
  const [preview,show]=useState(null),[error,fail]=useState('');
  const [key]=useState(()=>crypto.randomUUID());
  function reset(){show(null);fail('');}
  async function execute(payload){
    if(!begin())return;fail('');
    try{
      if(!preview)show(await api(path+'/previa','POST',{...payload,tipo:type}));
      else done(await api('financeiro/'+type,'POST',{...payload,assinatura:preview.assinatura,chave:key}));
    }catch(ex){if(!ex.uncertain)show(null);fail(ex.message);}
    finally{end();}
  }
  return {preview,busy,error,reset,execute};
}

export function FormularioRecorrencia({api,refs,series=null,occurrence=null,duplicate=false,close,done,revenue=false,origem}){
  const creating=!series||duplicate;
  const effective=series?monthNow()<series.inicio?series.inicio:series.fim&&monthNow()>series.fim?series.fim:monthNow():monthNow();
  const configAt=month=>series?.vigencias.findLast(config=>config.vigencia<=month)??series?.vigencias[0];
  const from=occurrence?(occurrence.receita_recorrente_competencia??occurrence.recorrencia_competencia).slice(0,7):effective;
  const [base,setBase]=useState(()=>occurrence?revenue?occurrence.receita_recorrente_regra:
    {...configAt(from),...occurrence,categoria_id:occurrence.rateios[0].categoria_id,
      dia_vencimento:occurrence.recorrencia_dia}:configAt(from)??{});
  const [date,setDate]=useState(from),[scope,setScope]=useState(occurrence?'individual':'serie');
  const [cadence,setCadence]=useState(base.periodicidade??1);
  const [replace,setReplace]=useState(false),[dirty,setDirty]=useState(false);
  const prefix=revenue?'receita_recorrencia':'recorrencia';
  const command=usePreviewCommand(api,prefix+(creating?'_incluir':'_alterar'),done,revenue?incomeEndpoint:endpoint);
  function markChanged(){
    setDirty(true);
    command.reset();
  }
  function change(e){
    if(creating&&e.target.name==='periodicidade')setCadence(Number(e.target.value)||1);
    markChanged();
  }
  const replaceOption=scope!=='individual'&&(replace||command.preview?.excecoes>0);
  function submit(e){
    e.preventDefault();
    const raw=Object.fromEntries(new FormData(e.currentTarget));
    const payload={...raw,valor:raw.valor.trim().replace(',','.'),dia_vencimento:Number(raw.dia_vencimento),
      periodicidade:Number(raw.periodicidade||base.periodicidade||1),liquidar_automaticamente:!!raw.liquidar_automaticamente};
    if(origem)payload.origem=origem;
    if(revenue) Object.assign(payload,{deslocamento:Number(raw.deslocamento),sabado_pagamento:!!raw.sabado_pagamento,
      descontar_feriados:raw.tipo_calculo!=='Dia útil'?(base.descontar_feriados??true):!!raw.descontar_feriados,
      descontar_folgas:raw.tipo_calculo!=='Dia útil'?(base.descontar_folgas??true):!!raw.descontar_folgas,
      dias_manuais:raw.dias_manuais===''||raw.dias_manuais===undefined?null:Number(raw.dias_manuais),
      reajuste:raw.reajuste?.trim().replace(',','.'),recalcular:!!raw.recalcular});
    if(creating)payload.sem_termino=!!raw.sem_termino;
    else Object.assign(payload,{id:series.id,versao:series.versao,vigencia:date,alcance:scope,
      documento_id:occurrence?.id,versao_documento:occurrence?.versao,substituir_excecoes:replace});
    void command.execute(payload);
  }
  const subject=revenue?'receita':'despesa';
  const title=(creating?(duplicate?'Duplicar ':'Nova '):'Alterar ')+subject+' recorrente';
  return <RecordDialog title={title} onClose={close} dirty={dirty} busy={command.busy} maxWidth="md" actions={(form,close)=>[
    {action:command.preview?'confirm':'view',label:command.preview?'Confirmar':'Ver prévia',type:'submit',form,loading:command.busy},
    {action:'cancel',onClick:close},
  ]}>{(_,formId)=>
    <Stack component="form" id={formId} onSubmit={submit} onChange={change} spacing={3} sx={{pt:1}}>
      {occurrence&&<>
        <Typography>Esta {subject} faz parte de uma série de lançamentos recorrentes. Como deseja aplicar as alterações?</Typography>
        <Typography variant="body2">{occurrence.descricao} · {monthBR(from)} · {money(occurrence.valor)}</Typography>
        <FormControl><FormLabel id="recurrence-scope">Alcance da alteração</FormLabel>
          <RadioGroup aria-labelledby="recurrence-scope" name="alcance" value={scope} onChange={e=>setScope(e.target.value)}>
            {scopes.map(([id,label,description])=><FormControlLabel key={id} value={id} control={<Radio/>}
              label={<Stack sx={{py:1}}><Typography>{label}</Typography><Typography variant="body2" color="text.secondary">{revenue?description.replaceAll('cobrança','receita'):description}</Typography></Stack>}/>)}
          </RadioGroup>
        </FormControl>
      </>}
      {!creating&&!occurrence&&<TextField label="Competência de vigência" type="month" value={date} required
        onChange={e=>{setDate(e.target.value);if(e.target.value)setBase(configAt(e.target.value));}}
        slotProps={{inputLabel:{shrink:true},htmlInput:{min:series.inicio,max:series.fim??undefined}}}/>}
      {revenue?<CamposReceita key={occurrence?from:creating?'new':date} {...{refs,base,scope,cadences}} occurrence={!!occurrence} onLookupChange={markChanged}/>:
        <RecurringFields key={occurrence?from:creating?'new':date} refs={refs} base={base} occurrence={!!occurrence} onLookupChange={markChanged}/>}
      {revenue&&!creating&&<>
        <FormRow>
          {scope!=='individual'&&<TextField name="reajuste" label="Reajuste do valor-base (%)" helperText="Opcional. Prevalece sobre o valor-base informado."
            slotProps={{htmlInput:{inputMode:'decimal'}}}/>}
          <TextField name="motivo" label="Motivo da alteração" slotProps={{htmlInput:{maxLength:300}}}/>
        </FormRow>
        <FormControlLabel control={<Checkbox name="recalcular"/>} label="Recalcular com o calendário atual"/>
      </>}
      {creating&&<PeriodoInclusao series={series} cadence={cadence}/>}
      {replaceOption&&<FormControlLabel control={<Checkbox checked={replace} onChange={e=>setReplace(e.target.checked)}/>}
        label="Substituir alterações individuais elegíveis"/>}
      {command.preview&&<Impacto creating={creating} revenue={revenue} data={command.preview} account={command.preview.conta} payment={command.preview.pagamento}/>}
      {command.error&&<Alert severity="error">{command.error}</Alert>}
    </Stack>}
  </RecordDialog>;
}

function PeriodoInclusao({series,cadence}){
  const current=monthNow();
  const initial=series?.inicio>current?series.inicio:current;
  const [start,setStart]=useState(initial);
  const [manualEnd,setManualEnd]=useState(series?.fim>=initial?series.fim:'');
  const [installments,setInstallments]=useState('');
  const [withoutEnd,setWithoutEnd]=useState(!!series&&!series.fim);
  const validStart=/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(start);
  const [year,month]=start.split('-').map(Number);
  // The API accepts a period of up to 600 months, including the first one.
  const maxOffset=validStart?Math.min(599,(9999-year)*12+12-month):599;
  const maximum=Math.floor(maxOffset/cadence)+1;
  const count=Number(installments);
  const invalidCount=installments!==''&&(!Number.isInteger(count)||count<1||count>maximum);
  const end=installments&&validStart&&!invalidCount
    ?new Date(Date.UTC(year,month-1+(count-1)*cadence,1)).toISOString().slice(0,7):manualEnd;

  return <>
    <FormControlLabel control={<Checkbox name="sem_termino" checked={withoutEnd} onChange={e=>setWithoutEnd(e.target.checked)}/>}
      label="Sem previsão de término"/>
    <FormRow columns={withoutEnd?1:3}>
      <TextField label="Mês/ano inicial" name="inicio" type="month" value={start} required
        onChange={e=>setStart(e.target.value)} slotProps={{inputLabel:{shrink:true},htmlInput:{min:'1000-01',max:'9999-12'}}}/>
      {!withoutEnd&&<>
        <TextField label="Nº de prestações" type="number" value={installments} error={invalidCount}
          helperText={invalidCount?`Informe um número inteiro de 1 a ${maximum}.`:'Opcional. Calcula o mês/ano final.'}
          onChange={e=>{
            const value=e.target.value;
            if(value==='')setManualEnd(end);
            setInstallments(value);
          }} slotProps={{htmlInput:{min:1,max:maximum,step:1}}}/>
        <TextField label="Mês/ano final" name="fim" type="month" value={end} required
          onChange={e=>{setManualEnd(e.target.value);setInstallments('');}}
          slotProps={{inputLabel:{shrink:true},htmlInput:{min:validStart?start:undefined,max:'9999-12'}}}/>
      </>}
    </FormRow>
  </>;
}

function RecurringFields({refs,base,occurrence,onLookupChange}){
  const [method,setMethod]=useState(base.pagamento_id??'');
  const changedMethods=useLookupChanges('tipos_pagamento');
  const credit=(changedMethods.get(method)??refs.tipos_pagamento.find(r=>r.id===method))?.exige_cartao;
  const creditor=useCategoriaCredor(refs,'Despesa',base.categoria_id??'',true);
  const options=(key,previous)=>refs[key].filter(r=>r.ativo||r.id===previous);
  return <>
    <TextField name="descricao" label="Descrição da despesa" required defaultValue={base.descricao??''} slotProps={{htmlInput:{maxLength:200}}}/>
    <FormRow>
      <MonettaLookup entity="contrapartes" allowCreate allowEdit createLabel="Novo credor" name="contraparte_id" label="Credor" defaultValue={base.contraparte_id??''}
        onChange={(value,option)=>{creditor.escolher(value,option);onLookupChange();}} options={options('contrapartes',base.contraparte_id)}/>
      <MonettaLookup entity="categorias" allowCreate allowEdit filters={r=>r.ativo&&r.natureza==='Despesa'} name="categoria_id" label="Categoria" required value={creditor.categoria} onChange={value=>{creditor.manual(value);onLookupChange();}}
        options={options('categorias',base.categoria_id).filter(r=>r.natureza==='Despesa')}/>
    </FormRow>
    <FormRow>
      <MonettaLookup entity="tipos_pagamento" allowCreate name="pagamento_id" label="Meio de pagamento" required value={method} onChange={value=>{setMethod(value);onLookupChange();}}
        options={options('tipos_pagamento',base.pagamento_id)}/>
      {credit?<MonettaLookup entity="cartoes_credito" allowCreate key="cartao" name="cartao_id" label="Cartão de crédito" required defaultValue={base.cartao_id??''}
        options={options('cartoes_credito',base.cartao_id)} onChange={onLookupChange}/>:<MonettaLookup entity="contas_financeiras" allowCreate key="conta" name="conta_id" label="Conta financeira" required
        defaultValue={base.conta_id??''} options={options('contas_financeiras',base.conta_id)} onChange={onLookupChange}/>}
    </FormRow>
    <FormRow columns={occurrence?2:3}>
      <TextField name="valor" label="Valor por ocorrência (R$)" required defaultValue={base.valor??''} slotProps={{htmlInput:{inputMode:'decimal'}}}/>
      <TextField name="dia_vencimento" label={credit?'Dia da cobrança no cartão':'Dia de vencimento'} type="number" required
        defaultValue={base.dia_vencimento??''} slotProps={{inputLabel:{shrink:true},htmlInput:{min:1,max:31}}}/>
      {!occurrence&&<Select name="periodicidade" label="Periodicidade" required defaultValue={base.periodicidade??1} options={cadences}/>}
    </FormRow>
    {credit?<Typography variant="body2" color="text.secondary">O vencimento será o da fatura em que a cobrança entrar.</Typography>:
      <FormControlLabel control={<Checkbox name="liquidar_automaticamente" defaultChecked={!!base.liquidar_automaticamente}/>}
        label="Pagar automaticamente no vencimento"/>}
    <TextField name="observacoes" label="Observações" multiline minRows={2} defaultValue={base.observacoes??''} slotProps={{htmlInput:{maxLength:1000}}}/>
  </>;
}

