import {useMonettaActionState} from './ui/useMonettaActionState.js';
import React,{useEffect,useState} from 'react';
import {Alert,Paper,Stack,TextField,Typography} from '@mui/material';
import {useNavigate,useSearchParams} from 'react-router-dom';
import {MonettaGrid,useMonettaGridChange} from './shared/components/3TonDataGrid/MonettaGrid.jsx';
import {ConfirmDialog,Feedback,FormRow,Page,RecordDialog} from './ui/Page.jsx';
import {FilterDialog,useFilters} from './ui/FilterDialog.jsx';
import {MonettaLookup} from './ui/MonettaLookup.jsx';
import {Status} from './ui/Status.jsx';
import {dateBR,money,Select,today} from './CamposFinanceiros.jsx';
import {choices,DecisionSettings,Details,necessities,SaldoChart,StressFields} from './DecisionPanels.jsx';
import {MonettaButton} from './ui/MonettaButton.jsx';
import {formatInvoiceReference} from './invoiceReference.js';

const col=(key,label,valueType='text')=>({key,label,valueType});
const cash=(k,l)=>col(k,l,'currency'),date=(k,l)=>col(k,l,'date');
const status={...col('status','Situação'),render:r=><Status label={r.status}/>};
const fields={
  meta:[cash('reservado','Reservado'),cash('aporte','Aporte mensal sugerido'),col('conta','Conta')],
  divida:[cash('saldo','Em aberto'),date('proximo','Próxima parcela'),col('credor','Credor'),cash('encargos','Encargos'),col('conta','Conta')],
  desejo:[col('categoria','Categoria'),date('reavaliacao','Reavaliar em')],
  simulacao:[col('conta','Conta'),col('categoria','Categoria'),date('avaliacao','Avaliada em')]
};
const names={meta:'Nova meta',divida:'Registrar dívida',desejo:'Novo desejo',simulacao:'Simular compra'};
const hints={
  meta:'A reserva é virtual e reduz o saldo livre. Atualize o valor acumulado ao fazer aportes. Arquivar libera a reserva.',
  divida:'Informe o saldo a contratar, incluindo encargos. O registro cria parcelas em Contas a pagar, onde você pode liquidá-las.',
  desejo:'Compare uma compra no simulador antes de assumir o compromisso.',
  simulacao:'Monetta Decision compara os saldos diários. Salvar uma simulação não cria uma despesa.'
};
const fresh=()=>({descricao:'',valor:'',data:today(),quantidade:1,entrada:'0',encargos:'0',desconto:'0',reservado:'0'});
const empty={rows:[],accounts:[],categories:[],cards:[],parties:[],methods:[],settings:null,indicators:null};
const historyColumns={
  meta:[date('data','Data'),col('conta','Conta'),cash('valor','Variação'),cash('saldo','Acumulado')],
  divida:[col('numero','Parcela'),date('data','Vencimento'),cash('principal','Principal'),cash('encargos','Encargos'),cash('valor','Total'),cash('saldo','Em aberto')]
};

function Comparison({report:r,choose}){
  const p=r.premissas;
  const balance=[cash('antes','Base'),cash('depois','Com compra'),cash('diferenca','Diferença')];
  const tables=[
    ['alternativas','Alternativas',[col('descricao','Condição'),status,date('compra','Data da compra'),cash('total','Custo final'),cash('parcela','Maior parcela'),cash('minimo','Menor saldo'),cash('limite_restante','Limite restante'),date('primeiro','Primeiro vencimento'),date('data','Último vencimento'),col('motivo','Justificativa')]],
    ['parcelas','Vencimentos',[{...col('numero','Parcela'),render:x=>x.numero||'Entrada'},date('vencimento','Vencimento'),...(p.cartao_id?[{...col('mes_referencia','Mês de referência'),textValue:formatInvoiceReference,render:row=>formatInvoiceReference(row.mes_referencia)}]:[]),cash('valor','Valor')]],
    ['meses','Fechamentos mensais',[col('mes','Mês'),...balance,cash('minimo','Mínimo no mês')]],
    ['dias','Comparação diária',[date('data','Dia'),...balance,cash('conta','Livre na conta')]]
  ];
  const [tab,select]=useState('alternativas');
  const [id,label,columns]=tables.find(([k])=>k===tab);
  if(!r.dias)return <Alert severity="info">{r.status}. {r.motivos.join(' ')}</Alert>;
  const displayed=id==='alternativas'?[{id:'base',descricao:'Sem compra',total:'0.00',minimo:r.anterior,status:'Cenário-base'},
    ...(r.alternativas??[]).map(row=>({...row,compra:row.premissas.data,motivo:row.motivos?.join(' ')}))]:r[id];
  return <Stack gap={3}>
    <Alert severity={r.status==='Compatível'?'success':r.status==='Não recomendada'?'error':r.status==='Dados insuficientes'?'info':'warning'}>
      <strong>{r.status==='Compatível'?'Compra recomendada':r.status==='Atenção'?'Compra com ressalvas':r.status}</strong> {r.motivos.join(' ')}
    </Alert>
    {r.reflexao&&<Typography>{r.reflexao}</Typography>}
    <Typography>{p.descricao} · {dateBR(p.data)} · {money(p.valor)} + {money(p.encargos)} de encargos − {money(p.desconto)} de desconto.
      Entrada de {money(p.entrada)} e {p.quantidade} parcela(s). {r.limite!=null&&'Limite disponível de '+money(r.limite)+'.'}</Typography>
    <FormRow columns={3}>{[
      ['Preço final',money(p.total)],['Menor saldo livre',money(r.anterior)+' → '+money(r.minimo)],
      ['Primeiro déficit',r.primeiro?dateBR(r.primeiro.data)+' · '+money(r.primeiro.valor):'Nenhum'],
      ['Entradas',money(r.entradas)],['Saídas',money(r.saidas_base)+' → '+money(r.saidas)],
      ['Saídas sobre entradas',r.comprometimento_base+' → '+r.comprometimento],
      ['Preço compatível até o informado',r.maximo?money(r.maximo):'Não encontrado'],
      ['Poupança prévia adicional',r.poupanca?money(r.poupanca):'Não encontrada'],
      ['Horizonte',dateBR(r.dias.at(-1).data)],
      ...(r.versao_motor===2?[
        ['Saldo atual da conta',money(r.saldo_atual)],
        ...(r.saldo_final_sem_previsoes==null?[]:[['Saldo com obrigações conhecidas',money(r.saldo_final_sem_previsoes)],
          ['Compra coberta por previsões',money(r.coberto_por_previsao)]]),
        ['Saldo projetado antes da compra',money(r.saldo_final_base)],['Saldo projetado após a compra',money(r.saldo_final)],
        ...(r.saldo_final_conservador==null?[]:[['Saldo conservador após a compra',money(r.saldo_final_conservador)]]),
        ['Reserva virtual ao fim do período',money(r.reserva)],['Menor fechamento mensal',money(r.minimo_mensal)],['Meses com insuficiência',r.meses_insuficientes],
        ['Meses com parcelas',r.meses_afetados],['Primeira data viável avaliada',dateBR(r.datas?.primeira)||'Nenhuma'],
        ['Data mais favorável avaliada',dateBR(r.datas?.melhor)||'Nenhuma'],
        ...(r.limite_restante==null?[]:[['Limite após a compra',money(r.limite_restante)]])
      ]:[])
    ].map(([name,value])=><Paper key={name} variant="outlined" sx={{p:3,overflowWrap:'anywhere'}}>
      <Typography variant="body2" color="text.secondary">{name}</Typography><Typography fontWeight={700}>{value}</Typography>
    </Paper>)}</FormRow>
    {r.score&&<Details title={'Score da Decisão Financeira · '+r.score.valor+'/100 · '+r.score.faixa+' · Entenda esta avaliação'}>
      {r.score.fatores.map(x=><Typography key={x.fator}>{x.fator} · {x.pontos==null?'Sem dados':x.pontos+' / '+x.peso}</Typography>)}
      {r.score.limitado_por&&<Typography>O diagnóstico financeiro limita a pontuação.</Typography>}
    </Details>}
    {r.oportunidade&&<Details title="Metas e custo de oportunidade">
      <Typography>{money(r.oportunidade.aporte_alternativo)} poderiam ser destinados a uma reserva ou objetivo financeiro.</Typography>
      {Number(r.oportunidade.economia_vista)>0&&<Typography>O pagamento à vista economiza {money(r.oportunidade.economia_vista)}.</Typography>}
      {r.oportunidade.valor_futuro&&<Typography>Valor futuro estimado após um período à taxa informada: {money(r.oportunidade.valor_futuro)}.</Typography>}
      {r.metas?.map(goal=><Typography key={goal.id}>{goal.descricao} · redução de até {money(goal.reducao)} na disponibilidade. Prazo indeterminado.</Typography>)}
    </Details>}
    {r.imprevistos&&<Details title="Resultado do teste de imprevistos">
      {Object.entries(r.imprevistos).map(([key,x])=><Typography key={key}>
        {{normal:'Sem compra ou imprevisto',compra:'Com compra',imprevisto:'Com imprevisto',compra_imprevisto:'Com compra e imprevisto'}[key]} ·
        mínimo de {money(x.minimo)}, {x.dias_insuficientes} dias com insuficiência e {money(x.credito_adicional)} de crédito adicional estimado.
        {x.recuperacao&&' Recuperação em '+dateBR(x.recuperacao)+'.'} Reserva virtual final de {money(x.reserva)}.
      </Typography>)}
      {r.imprevistos.compra_imprevisto.compromissos_expostos?.map((row,i)=><Typography key={i} variant="body2">
        {dateBR(row.data)} · {row.descricao} · {money(row.valor)} em dia com insuficiência.
      </Typography>)}
    </Details>}
    <Details title="Evolução mensal"><SaldoChart meses={r.meses}/></Details>
    <Stack direction="row" flexWrap="wrap" gap={1}>{tables.map(([k,l])=>
      <MonettaButton key={k} action="view" label={l} variant={tab===k?'contained':'outlined'} aria-pressed={tab===k} onClick={()=>select(k)}/>)}</Stack>
    <MonettaGrid key={id} gridId={'decision-'+id} label={label} rows={displayed} columns={columns} searchFields={columns}
      fillHeight={false} getRowId={row=>row.id??String(row.numero)}
      actions={id==='alternativas'?row=>row.premissas?[{label:'Usar condições',run:()=>choose(row.premissas)}]:[]:undefined}/>
  </Stack>;
}

export default function Inteligencia({api,user,tipo,title,historyOnly=false}){
  const navigate=useNavigate(),[params,setParams]=useSearchParams();
  const sim=tipo==='simulacao',debt=tipo==='divida',goal=tipo==='meta',write=user.perfil!=='Consulta';
  const [info,set]=useState(empty),[loading,load]=useState(true),[revision,refresh]=useState(0);
  const [draft,edit]=useState(null),[report,show]=useState(null),[confirm,ask]=useState(null);
  const [history,setHistory]=useState(null),[joint,setJoint]=useState(null);
  const [error,fail]=useState(''),[notice,notify]=useState(''),[dirty,mark]=useState(false);
  const {filters,applyFilters,pageResetKey}=useFilters();
  const [listError,setListError]=useState(''),[optionsError,setOptionsError]=useState('');
  const modern=info.settings!==null;
  useEffect(()=>{
    const controller=new AbortController();
    const {signal}=controller;
    const read=path=>api(path,'GET',undefined,{signal});
    const optional=async path=>{
      try{return await read(path);}
      catch(e){if(e.status===404)return null;throw e;}
    };
    load(true);setListError('');setOptionsError('');
    const list=read('financeiro/objetivos').then(rows=>{
      if(!signal.aborted)set(info=>({...info,rows:rows.map(row=>({...row,reavaliacao:row.reavaliar?.slice(0,10)}))}));
    }).catch(e=>{if(!signal.aborted)setListError('Falha ao carregar os registros. '+e.message);});
    const options=Promise.all([
      read('financeiro/planejamento'),read('cadastros/categorias/opcoes'),read('cadastros/cartoes_credito/opcoes'),
      read('cadastros/contrapartes/opcoes'),read('cadastros/tipos_pagamento/opcoes'),
      ['simulacao','desejo'].includes(tipo)?optional('financeiro/decision/configuracao'):null
    ]).then(([plan,categories,cards,parties,methods,settings])=>{
      if(signal.aborted)return;
      set(info=>({...info,settings,methods:methods.filter(m=>m.ativo),accounts:plan.contas.filter(a=>a.ativo&&!a.beneficio),
        categories:categories.filter(c=>c.ativo&&c.natureza==='Despesa'),cards:cards.filter(c=>c.ativo),parties:parties.filter(c=>c.ativo)}));
    }).catch(e=>{if(!signal.aborted)setOptionsError('Falha ao preparar o formulário. '+e.message);});
    Promise.all([list,options]).then(()=>{if(!signal.aborted)load(false);});
    if(tipo==='desejo')optional('financeiro/decision/indicadores').then(indicators=>{
      if(!signal.aborted)set(info=>({...info,indicators}));
    }).catch(()=>{if(!signal.aborted)set(info=>({...info,indicators:null}));});
    return ()=>controller.abort();
  },[api,revision,tipo]);
  function start(values={}){
    edit({...fresh(),configuracao:info.settings??undefined,reflexao:info.settings?.reflexao_padrao??0,...values.detalhes_decision,...values,chave:crypto.randomUUID()});mark(false);show(null);fail('');
  }
  useEffect(()=>{
    if(sim&&!loading&&!listError&&!optionsError&&params.has('desejo')){
      const row=info.rows.find(r=>r.tipo==='desejo'&&r.id===params.get('desejo')&&!r.encerrado);
      if(row)start({origem_id:row.id,descricao:row.descricao,valor:row.valor,categoria_id:row.categoria_id,data:row.data<today()?today():row.data,...row.detalhes_decision});
      else fail('Desejo indisponível.');
      setParams({},{replace:true});
    }
  },[sim,loading,listError,optionsError,params,info,setParams]);
  function close(){edit(null);show(null);ask(null);fail('');mark(false);}
  const {busy,begin,end}=useMonettaActionState();
  const [recordChange,reportChange]=useMonettaGridChange();
  async function run(fn){
    if(!begin())return;fail('');
    try{await fn();}catch(e){fail(e.message);}finally{end();}
  }
  function save(type,body){
    return run(async()=>{
      const result=await api('financeiro/'+type,'POST',body);
      if(type==='objetivo')reportChange(body.id?'edit':'insert',result?.id);
      close();notify(type==='converter'?'Despesa registrada. Consulte Movimentações.':'Registro salvo.');load(true);refresh(x=>x+1);
    });
  }
  function request(action,row){fail('');ask({action,row,chave:crypto.randomUUID()});}
  function actions(row){
    const items=[];
    if(goal||debt)items.push({label:goal?'Histórico de aportes':'Cronograma',run:()=>run(async()=>{
      setHistory({title:row.descricao,rows:await api('financeiro/objetivos?historico='+row.id)});
    })});
    if(sim)items.push({id:'view',label:'Consultar simulação',run:()=>run(async()=>{
      const result=await api('financeiro/objetivos?id='+row.id);
      start(row);show(result);
    })});
    if(debt&&row.titulo)items.push({label:'Consultar próxima parcela',run:()=>navigate('/movimentacoes/contas-a-pagar?titulo='+row.titulo)});
    if(!row.encerrado&&!debt){
      if(tipo==='desejo'&&!loading&&!optionsError)items.push({label:'Simular compra',run:()=>navigate('/planejamento/simulador-compras?desejo='+row.id)});
      if(write&&!sim&&!loading&&!optionsError)items.push({id:'edit',label:'Editar',run:()=>start(row)});
      if(write)items.push({label:'Arquivar',run:()=>request('arquivar',row)});
    }
    return items;
  }
  const columns=[col('descricao','Descrição'),status,cash('valor','Valor'),...fields[tipo],date('data',goal?'Prazo':tipo==='desejo'?'Compra desejada':'Data')];
  const source=info.rows.filter(r=>r.tipo===tipo);
  const rows=source.filter(r=>(!filters.status||r.status===filters.status)&&(!filters.de||r.data>=filters.de)&&(!filters.ate||r.data<=filters.ate));
  const toolbar=<FilterDialog values={filters} onApply={applyFilters} validate={d=>d.de&&d.ate&&d.de>d.ate?'Confira o intervalo.':''}>
    {(d,change)=><>
      <Select label="Situação" emptyLabel="Todas" value={d.status||''} onChange={e=>change('status',e.target.value)}
        options={[...new Set(source.map(r=>r.status))].map(id=>({id,nome:id}))}/>
      <FormRow>{['de','ate'].map((k,i)=><TextField key={k} type="date" label={i?'Até':'De'} slotProps={{inputLabel:{shrink:true}}}
        value={d[k]||''} onChange={e=>change(k,e.target.value)}/>)}</FormRow>
    </>}
  </FilterDialog>;
  function change(k,value){
    mark(true);edit({...draft,[k]:value,chave:crypto.randomUUID()});
  }
  const field=k=>({value:draft?.[k]??'',onChange:e=>change(k,e.target.value)});
  const lookup=k=>({value:draft?.[k]??'',onChange:v=>change(k,v)});
  const number=(k,label)=><TextField required type="number" label={label} {...field(k)}
    slotProps={{htmlInput:{min:k==='quantidade'?1:0,step:k==='quantidade'?1:'0.01'}}}/>;
  const time=(k,label,required=false)=><TextField required={required} type="date" label={label} {...field(k)} slotProps={{inputLabel:{shrink:true}}}/>;
  function submit(e){
    e.preventDefault();
    if(sim)return run(async()=>{show(await api('financeiro/decision/simular','POST',draft));mark(true);});
    if(debt)return request('divida',draft);
    return save('objetivo',{...draft,tipo});
  }
  const archive=confirm?.action==='arquivar';
  return <Page title={title} actions={tipo==='desejo'&&modern&&<MonettaButton action="view" label="Simular desejos juntos"
    disabled={loading||Boolean(optionsError)||source.filter(row=>!row.encerrado&&!['Desistência','Cancelada'].includes(row.status)).length<2}
    onClick={()=>{fail('');setJoint({ids:[],data:today()});}}/>}>
    {joint&&<RecordDialog title="Simulação conjunta à vista" busy={busy} onClose={()=>{setJoint(null);fail('');}}
      actions={(form,exit)=>[{action:'view',label:'Simular',type:'submit',form,loading:busy,disabled:joint.ids.length<2},
        {action:'close',onClick:exit}]}>
      {(_,formId)=><Stack component="form" id={formId} gap={3} onSubmit={e=>{
        e.preventDefault();
        run(async()=>setJoint({...joint,result:await api('financeiro/decision/desejos','POST',joint)}));
      }}>
        <Feedback error={error}/>
        <MonettaLookup label="Desejos da simulação" multiple value={joint.ids}
          options={source.filter(row=>!row.encerrado&&!['Desistência','Cancelada'].includes(row.status)).map(row=>({...row,nome:row.descricao}))}
          onChange={ids=>setJoint({...joint,ids:ids.slice(0,20),result:null})}/>
        <MonettaLookup entity="contas_financeiras" label="Conta da compra" options={info.accounts} required value={joint.conta_id||''}
          onChange={conta_id=>setJoint({...joint,conta_id,result:null})}/>
        <TextField type="date" label="Data da compra" required slotProps={{inputLabel:{shrink:true}}} value={joint.data}
          onChange={e=>setJoint({...joint,data:e.target.value,result:null})}/>
        {joint.result&&<Alert severity={joint.result.status==='Compatível'?'success':'warning'}>
          {joint.result.status} · {money(joint.result.premissas.total)}.
          {joint.result.minimo&&' Menor saldo livre: '+money(joint.result.minimo)+'.'} {joint.result.motivos.join(' ')}
        </Alert>}
      </Stack>}
    </RecordDialog>}
    <Typography color="text.secondary">{hints[tipo]}</Typography>
    {info.indicators&&<Details title="Indicadores da lista de desejos">
      <FormRow columns={3}>{[
        ['Intenções registradas',info.indicators.intencoes,money(info.indicators.total_intencoes)],
        ['Compras registradas',info.indicators.compradas,money(info.indicators.total_compras)],
        ['Aguardando oportunidade',info.indicators.adiadas,null],
        ['Intenções abandonadas',info.indicators.desistencias,money(info.indicators.total_desistencias)+' em valores estimados']
      ].map(([label,count,value])=><Paper key={label} variant="outlined" sx={{p:3}}>
        <Typography color="text.secondary">{label}</Typography>
        <Typography fontWeight={700}>{count}{value?' · '+value:''}</Typography>
      </Paper>)}</FormRow>
    </Details>}
    <Feedback notice={notice} clear={()=>notify('')} error={!draft&&!confirm&&!joint&&(error||optionsError)}/>
    <MonettaGrid gridId={'objetivos-'+tipo} label={title} rows={rows} columns={columns} searchFields={columns} toolbar={toolbar}
      onAdd={!historyOnly&&(write||sim)?()=>start():undefined} recordChange={recordChange}
      recordActions={{addLabel:names[tipo],addDisabledReason:busy||loading?'Aguarde o carregamento.':optionsError?'Atualize os dados antes de abrir o formulário.':undefined,
        edit:write&&!sim&&!debt?()=> 'Este registro está arquivado.':false,defaultAction:sim?'view':undefined}}
      actions={actions} pageResetKey={pageResetKey} loading={loading} error={listError} errorMessage={listError||undefined} onRefresh={()=>refresh(x=>x+1)}/>
    {history&&<RecordDialog title={history.title} maxWidth="md" showClose onClose={()=>setHistory(null)}>
      <MonettaGrid gridId={'historico-'+tipo} label={history.title} rows={history.rows} columns={historyColumns[tipo]}
        searchFields={historyColumns[tipo]} fillHeight={false}/>
    </RecordDialog>}
    {draft&&<RecordDialog title={report?'Monetta Decision':draft.id?'Editar registro':names[tipo]} maxWidth={report?'lg':'sm'}
      busy={busy} dirty={dirty} onClose={close} shortcuts={!report&&!sim&&!debt}
      actions={(form,exit)=>report?[
        {action:'edit',label:'Revisar condições',variant:'outlined',onClick:()=>start({...report.premissas,data:report.premissas.data<today()?today():report.premissas.data,
          vencimento:report.premissas.vencimento<today()?today():report.premissas.vencimento,origem_id:draft.encerrado?null:report.premissas.origem_id,
          imprevistos:report.premissas.imprevistos?.filter(x=>x.data>=today())})},
        write&&!draft.id&&report.assinatura&&report.premissas.categoria_id&&{action:'save',label:'Salvar simulação',loading:busy,onClick:()=>save('objetivo',{...report.premissas,tipo,assinatura:report.assinatura,chave:draft.chave})},
        write&&draft.id&&!draft.encerrado&&(report.versao_motor===2||!modern&&report.versao_motor===1)&&{action:'next',label:'Registrar compra',onClick:()=>run(async()=>{
          const updated=await api('financeiro/decision/simular','POST',report.premissas);
          if(updated.assinatura!==report.assinatura)throw new Error('As condições mudaram. Revise e salve uma nova avaliação.');
          if(!['Compatível','Atenção'].includes(updated.status))throw new Error('Revise os riscos antes de registrar a compra.');
          request('converter',draft);
        })},
        {action:'close',onClick:exit},
      ]:[
        {action:sim?'view':debt?'next':'save',label:sim?'Comparar cenários':undefined,type:'submit',form,loading:busy,'data-save-shortcut':'save'},
        {action:'cancel',onClick:exit},
      ]}>
      {(_,formId)=><Stack gap={3}>
        <Feedback error={!confirm&&error}/>
        {report&&!draft.id&&!report.premissas.categoria_id&&<Alert severity="info">Selecione uma categoria ao revisar as condições para salvar a avaliação.</Alert>}
        {report?<Comparison report={report} choose={p=>start(p)}/>:<Stack component="form" id={formId} onSubmit={submit} gap={3}>
          <TextField required={!sim||!modern} label="Descrição" {...field('descricao')}/>
          <FormRow>{number('valor',sim?'Preço (R$)':'Valor total (R$)')}{time('data',goal?'Prazo':sim?'Data da compra':'Data',true)}</FormRow>
          {goal&&number('reservado','Acumulado em reserva virtual (R$)')}
          {debt&&<FormRow><MonettaLookup entity="contrapartes" allowCreate allowEdit label="Credor" options={info.parties} {...lookup('contraparte_id')}/>
            {number('encargos','Encargos incluídos (R$)')}</FormRow>}
          {!goal&&<MonettaLookup entity="categorias" allowCreate allowEdit filters={r=>r.ativo&&r.natureza==='Despesa'} required={!sim||!modern} label="Categoria de despesa" options={info.categories} {...lookup('categoria_id')}/>}
          {sim&&modern&&<FormRow>
            <MonettaLookup entity="contrapartes" allowCreate allowEdit label="Estabelecimento" options={info.parties} {...lookup('contraparte_id')}/>
            <MonettaLookup entity="tipos_pagamento" allowCreate label="Forma de pagamento" options={info.methods}
              filters={m=>m.ativo} value={draft.pagamento_id||''} onChange={(v,option)=>{mark(true);edit({...draft,pagamento_id:v,
                cartao_id:option&&!option.exige_cartao?null:draft.cartao_id,chave:crypto.randomUUID()});}}/>
          </FormRow>}
          {sim&&(!modern||!draft.pagamento_id||info.methods.find(m=>m.id===draft.pagamento_id)?.exige_cartao)&&<MonettaLookup entity="cartoes_credito" allowCreate label="Cartão de crédito (opcional)" options={info.cards} {...lookup('cartao_id')}/>}
          {tipo!=='desejo'&&!draft.cartao_id&&<MonettaLookup entity="contas_financeiras" allowCreate
            filters={r=>r.ativo&&!r.beneficio} required={!sim||!modern} label="Conta financeira" options={info.accounts} {...lookup('conta_id')}/>}
          {sim&&<Details title="Condições comerciais e preferências">
            <FormRow>{number('entrada','Entrada (R$)')}{number('encargos','Encargos totais (R$)')}{number('desconto','Desconto (R$)')}
            {modern&&<><TextField label="Juros simples mensais (%)" type="number" slotProps={{htmlInput:{min:0,max:100,step:'0.01'}}} {...field('taxa')}/>
            <TextField label="Total parcelado sem a entrada (R$)" type="number" slotProps={{htmlInput:{min:'0.01',step:'0.01'}}} {...field('total_parcelado')}/></>}
            <TextField label="Desconto alternativo à vista (R$)" type="number" slotProps={{htmlInput:{min:0,step:'0.01'}}} {...field('desconto_vista')}/>
            {time('final','Projetar até')}
            {modern&&<TextField label="Rendimento estimado em um período (%)" type="number" slotProps={{htmlInput:{min:0,step:'0.01'}}} {...field('rendimento')}/>}
            </FormRow>
            {modern&&<DecisionSettings values={draft.configuracao} onChange={v=>change('configuracao',v)} accounts={info.accounts}/>}
          </Details>}
          {(sim||debt)&&<FormRow>{number('quantidade','Parcelas')}{!draft.cartao_id&&time('vencimento','Primeiro vencimento',debt)}</FormRow>}
          {modern&&(sim||tipo==='desejo')&&<>
            <FormRow>
              <Select label="Grau de necessidade" options={necessities} {...field('necessidade')}/>
              <Select label="Prioridade" options={choices([1,2,3,4,5])} value={draft.prioridade??3} onChange={e=>change('prioridade',e.target.value)}/>
            </FormRow>
            <TextField label="Observações" multiline slotProps={{htmlInput:{maxLength:500}}} {...field('observacoes')}/>
          </>}
          {tipo==='desejo'&&modern&&<FormRow>
            <MonettaLookup entity="contrapartes" allowCreate allowEdit label="Estabelecimento" options={info.parties} {...lookup('contraparte_id')}/>
            <MonettaLookup entity="tipos_pagamento" allowCreate label="Forma de pagamento pretendida" options={info.methods} {...lookup('pagamento_id')}/>
            {number('quantidade','Parcelas pretendidas')}
            <TextField label="URL do produto" type="url" {...field('url')}/>
            <TextField label="Período de reflexão (dias)" type="number" value={draft.reflexao??0} onChange={e=>change('reflexao',e.target.value)}
              slotProps={{htmlInput:{min:0,max:366,step:1}}}/>
            <Select label="Situação" options={choices(['Em análise','Aguardando oportunidade financeira','Compra planejada','Desistência','Cancelada'])}
              value={draft.situacao??'Em análise'} onChange={e=>change('situacao',e.target.value)}/>
          </FormRow>}
          {sim&&modern&&<StressFields events={draft.imprevistos} defaultValue={draft.configuracao?.imprevisto_padrao} onChange={v=>change('imprevistos',v)}/>}
          {sim&&<Typography variant="body2">{draft.cartao_id?'O cartão define os ciclos e a conta da entrada.':'Sem vencimento, a primeira parcela vence na compra.'} A alternativa à vista usa o desconto da compra se o campo alternativo ficar vazio.</Typography>}
        </Stack>}
      </Stack>}
    </RecordDialog>}
    {confirm&&<ConfirmDialog variant={archive?'attention':'confirmation'} title={archive?'Arquivar registro?':debt?'Registrar dívida?':'Converter em despesa?'} busy={busy} error={error}
      onCancel={()=>{ask(null);fail('');}} onConfirm={()=>save(confirm.action==='converter'?'converter':'objetivo',
        {...confirm.row,tipo,chave:confirm.chave,arquivar:archive,confirmar:true})}>
      {confirm.row.descricao} · {money(confirm.row.valor)}. {archive?'O registro ficará no histórico.':'A operação cria compromissos financeiros sem efetuar a baixa.'}
      {confirm.action==='converter'&&report?.parcelas?.length>0&&<Typography sx={{mt:2}}>
        {report.premissas.quantidade} parcela(s) · primeiro vencimento {dateBR(report.parcelas[0].vencimento)} · último vencimento {dateBR(report.parcelas.at(-1).vencimento)}.
        {Number(report.premissas.entrada)>0&&' Entrada de '+money(report.premissas.entrada)+'.'}
      </Typography>}
    </ConfirmDialog>}
  </Page>;
}
