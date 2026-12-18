import React,{useState} from 'react';
import {Box,ButtonBase,Menu,MenuItem,Paper,Stack,Typography} from '@mui/material';
import {dateBR,money} from './CamposFinanceiros.jsx';
import {centsMoney,decimalMoney} from './Financeiro.jsx';
import {MonettaGrid} from './shared/components/3TonDataGrid/MonettaGrid.jsx';
import {MonettaButton} from './ui/MonettaButton.jsx';
import {RecordDialog} from './ui/Page.jsx';

const currency=(key,label)=>({key,label,valueType:'currency',align:'right'});
const valueColor=value=>Number(value)<0?'error.main':Number(value)>0?'success.main':'text.primary';

export function IndicadoresCentral({saldos,projection,withForecast,periodEnd,onOpen,busy}){
  const active=projection&&!projection.historico;
  const cards=[
    ['Saldo patrimonial financeiro',saldos?.patrimonial,'patrimonial'],
    ['Saldo financeiro disponível',saldos?.disponivel,'disponivel',true],
    ['Receitas pendentes',active?projection.entradas:null,'receber'],
    ['Despesas pendentes',active?projection.saidas:null,'pagar'],
    ['Faturas no caixa até '+dateBR(periodEnd).slice(0,5),active?projection.faturas:null,'faturas'],
    ['Resultado financeiro pendente',active?projection.resultado:null,'resultado'],
    [projection?.historico?'Saldo realizado no fechamento':'Saldo projetado com obrigações',projection?.saldo_final,'projetado',true],
    [projection?.historico?'Menor saldo realizado':'Menor saldo projetado no período',projection?.menor_saldo_periodo,'menor'],
  ];
  if(active&&withForecast&&withForecast.compromissos.some(row=>row.previsao_id)){
    cards.push(['Receitas previstas',decimalMoney(centsMoney(withForecast.entradas)-centsMoney(projection.entradas)),'receitas-previstas'],
      ['Complemento das despesas previstas',decimalMoney(centsMoney(withForecast.saidas)-centsMoney(projection.saidas)),'despesas-previstas'],
      ['Saldo com previsões',withForecast.saldo_final,'com-previsoes',true]);
  }
  return <Box component="section" aria-label="Indicadores do período" aria-busy={busy}>
    <Box sx={{display:'grid',gap:1,gridTemplateColumns:{xs:'repeat(2,minmax(0,1fr))',sm:'repeat(4,minmax(0,1fr))',lg:'repeat(8,minmax(0,1fr))'}}}>
      {cards.map(([label,value,mode,featured])=><Paper key={mode} variant="outlined" sx={{display:'flex',bgcolor:featured?'action.hover':undefined}}>
        <ButtonBase disabled={busy||value==null} onClick={()=>onOpen(mode)} sx={{width:'100%',px:1.5,py:{xs:1,lg:0.5},textAlign:'left',gap:0.25,
          flexDirection:'column',alignItems:'flex-start',justifyContent:'space-between',borderRadius:1,'&.Mui-focusVisible':{outline:'2px solid',outlineColor:'primary.main'}}}>
          <Typography variant="caption" color="text.secondary">{label}</Typography>
          <Typography variant={featured?'body1':'body2'} fontWeight={featured?800:700} color={valueColor(value)}
            sx={{maxWidth:'100%',overflowWrap:'anywhere'}}>{value==null?'—':money(value)}</Typography>
        </ButtonBase>
      </Paper>)}
    </Box>
    {projection?.historico&&<Typography variant="caption" color="text.secondary">Saldos realizados em {dateBR(saldos.referencia)}. Pendências históricas indisponíveis.</Typography>}
    {projection?.desconhecidos>0&&<Typography variant="caption" color="warning.main">
      Projeção parcial · {projection.desconhecidos} sem valor completo
    </Typography>}
    {saldos&&!projection&&<Typography variant="caption" color="text.secondary">A projeção futura abrange até um ano a partir de hoje.</Typography>}
  </Box>;
}

export function ComposicaoSaldos({mode,saldos,projection,accounts,periodStart,periodEnd,close,openOrigin,openAccount,openBalance}){
  const [filter,setFilter]=useState(['receber','pagar','faturas','receitas-previstas','despesas-previstas'].includes(mode)?mode:'todos');
  if(['patrimonial','disponivel','inicial'].includes(mode)){
    const opening=mode==='inicial';
    const property=mode==='patrimonial'?'consolidar':'disponivel';
    const title=opening?'Saldo financeiro inicial':mode==='patrimonial'?'Saldo patrimonial financeiro':'Saldo financeiro disponível';
    const reference=opening?saldos.referencia_inicial:saldos.referencia;
    const total=opening?saldos.disponivel_inicial:saldos[mode];
    return <RecordDialog title={title} maxWidth="lg" onClose={close}
      info={<Typography fontWeight={700}>Total consolidado em {dateBR(reference)} · {money(total)}</Typography>}>
      <MonettaGrid gridId="central-composicao-saldos" label="Composição do saldo por conta" fillHeight={false}
        rows={saldos.contas} columns={[
          {key:'nome',label:'Conta financeira'},{key:'instituicao',label:'Instituição financeira'},{key:'tipo',label:'Tipo de conta'},
          currency(opening?'saldo_inicial':'saldo','Saldo na referência'),currency('minimo','Saldo mínimo desejado'),
          {key:'disponivel',label:'Incluída no disponível',accessor:row=>row.disponivel?'Sim':'Não'},
          {key:'total',label:'Incluída neste saldo',accessor:row=>row[property]?'Sim':'Não'},
          ...(!opening?[{key:'atencao',label:'Atenção',render:row=><Typography variant="body2"
            color={row.saldo.startsWith('-')?'error.main':'warning.main'}>{row.atencao}</Typography>}]:[]),
        ]}/>
    </RecordDialog>;
  }
  if(mode==='contas'){
    return <RecordDialog title="Projeção por conta financeira" maxWidth="lg" onClose={close}>
      <Stack gap={2}>
        <Typography color="text.secondary">Compromissos sem conta definida · {projection.nao_alocados}</Typography>
        <MonettaGrid gridId="central-projecoes-contas" label="Projeções por conta" fillHeight={false} rows={accounts}
          columns={[{key:'nome',label:'Conta'},currency('saldo','Saldo na referência'),currency('entradas','Entradas previstas'),
            currency('saidas_totais','Saídas previstas'),currency('faturas','Faturas nas saídas'),currency('saldo_final','Saldo projetado'),
            currency('minimo','Saldo mínimo desejado'),currency('menor_saldo_periodo','Menor saldo no período'),
            {key:'insuficiencia',label:'Atenção',accessor:row=>row.insuficiencia?'Risco de insuficiência':''}]}
          actions={row=>[{id:'view',label:'Consultar fluxo diário',run:()=>openAccount(row.id)}]}/>
      </Stack>
    </RecordDialog>;
  }
  const items=projection.compromissos.filter(row=>filter==='todos'||(filter==='atrasos'?row.vencido_anterior:
    filter==='intervalo'?row.vencimento>=periodStart:filter==='sem-conta'?!row.conta_id:
    filter==='receitas-previstas'?row.previsao_id&&row.natureza==='Receita':
    filter==='despesas-previstas'?row.previsao_id&&row.natureza==='Despesa':row.grupo_pendente===filter));
  const metrics=projection.historico?[]:[['Receitas pendentes',projection.entradas,'receber'],
    ['Despesas pendentes',projection.saidas,'pagar'],['Faturas na projeção até '+dateBR(periodEnd),projection.faturas,'faturas'],
    ['Obrigações vencidas de períodos anteriores (já incluídas)',projection.vencido_anterior,'atrasos'],
    ['Resultado pendente acumulado',projection.resultado,'todos'],['Resultado pendente do intervalo selecionado',projection.resultado_periodo,'intervalo']];
  return <RecordDialog title={projection.historico?'Composição do saldo realizado':'Composição do saldo projetado'} maxWidth="lg" onClose={close}
    info={<Typography fontWeight={700}>{projection.historico?'Saldo final realizado':'Saldo final projetado'} · {money(projection.saldo_final)}</Typography>}>
    <Stack gap={2}>
      <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
        <MonettaButton onClick={()=>openBalance('inicial')}>Saldo financeiro inicial · {money(projection.saldo_inicial)}</MonettaButton>
        {metrics.map(([label,value,key])=><MonettaButton key={label} aria-pressed={filter===key} onClick={()=>setFilter(key)}>
          {label} · {money(value)}</MonettaButton>)}
      </Stack>
      {filter==='faturas'&&<Typography variant="body2" color="text.secondary">
        A projeção de caixa considera as faturas pelo vencimento até {dateBR(periodEnd)}.
      </Typography>}
      <Typography color={valueColor(projection.menor_saldo_periodo)}>
        Menor saldo no período · {money(projection.menor_saldo_periodo)} em {dateBR(projection.data_menor_saldo_periodo)}</Typography>
      {(projection.estimativas>0||projection.desconhecidos>0)&&<Typography color="warning.main">
        {projection.desconhecidos} compromisso(s) sem valor completo e {projection.estimativas} com estimativa.</Typography>}
      {projection.historico?<MonettaGrid gridId="central-composicao-realizada" label="Saldos realizados por dia" fillHeight={false} rows={projection.dias}
        columns={[{key:'data',label:'Data'},currency('variacao','Variação'),currency('saldo','Saldo realizado')]}/>:
        <>
          <Stack direction="row" flexWrap="wrap" gap={1}>
            <MonettaButton aria-pressed={filter==='todos'} onClick={()=>setFilter('todos')}>Todos os compromissos</MonettaButton>
            <MonettaButton aria-pressed={filter==='sem-conta'} onClick={()=>setFilter('sem-conta')}>Sem conta definida ({projection.nao_alocados})</MonettaButton>
          </Stack>
          <MonettaGrid gridId="central-composicao-projetada" label="Compromissos da projeção" fillHeight={false} rows={items}
            columns={[{key:'descricao',label:'Descrição'},{key:'origem',label:'Tipo'},{key:'vencimento',label:'Vencimento'},
              {key:'conta',label:'Conta prevista',accessor:row=>row.conta??'Sem conta definida'},currency('valor_projetado','Valor na projeção'),
              {key:'atencao',label:'Atenção',accessor:row=>[row.nao_informado&&'Valor incompleto',row.estimado&&'Estimado',
                row.erro_geracao&&'Falha na previsão'].filter(Boolean).join(' · ')}]}
            actions={row=>[{id:'view',label:'Consultar origem',run:()=>openOrigin(row)}]}/>
        </>}
    </Stack>
  </RecordDialog>;
}

const selectionModes=[['pagar','Selecionar somente despesas'],['receber','Selecionar somente receitas'],
  ['faturas','Selecionar somente faturas'],['late','Selecionar somente vencidos']];

function sumRows(rows){
  const amounts={receber:0n,pagar:0n,faturas:0n,count:0};
  for(const row of rows){
    if(row.saldo_simulavel==null)continue;
    amounts.count++;
    amounts[row.grupo_pendente]+=centsMoney(row.saldo_simulavel);
  }
  return {...amounts,result:amounts.receber-amounts.pagar-amounts.faturas};
}

export function ResumoSimulacao({rows,ids,select,saldo}){
  const [anchor,setAnchor]=useState(null);
  const selected=sumRows(rows.filter(row=>ids.has(row.id)));
  const outside=ids.size-selected.count;
  const options=outside>0?[...selectionModes,['all','Selecionar somente pendências filtradas'],
    ['clear','Limpar seleção em todos os filtros']]:selectionModes;
  const simulated=centsMoney(saldo)+selected.result;
  const format=value=>money(decimalMoney(value));
  const summary=t=>`Receitas ${format(t.receber)} · Despesas ${format(t.pagar)} · Faturas ${format(t.faturas)} · Resultado ${format(t.result)}`;
  return <Stack direction={{xs:'column',sm:'row'}} alignItems={{sm:'center'}} justifyContent="space-between" gap={1}
    sx={{px:2,py:1,borderTop:1,borderColor:'divider'}}>
    <Box role="status">
      <Typography variant="body2" fontWeight={700}>Simulação de liquidações · {selected.count} selecionado(s)</Typography>
      {outside>0&&<Typography variant="caption" component="div">{outside} marcado(s) fora do filtro atual</Typography>}
      <Typography variant="caption" component="div">{summary(selected)}</Typography>
      <Typography variant="caption" component="div">Saldo disponível hoje · {money(saldo)}</Typography>
      <Typography variant="body2" color={simulated<0n?'error.main':'text.primary'}>
        Saldo após simulação · {format(simulated)}{simulated<0n?' · Saldo negativo':''}
      </Typography>
    </Box>
    <MonettaButton aria-haspopup="menu" aria-expanded={Boolean(anchor)} onClick={event=>setAnchor(event.currentTarget)}>Selecionar para simulação</MonettaButton>
    <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={()=>setAnchor(null)}>
      {options.map(([mode,label])=><MenuItem key={mode} onClick={()=>{
        select(new Set(rows.filter(row=>row.saldo_simulavel!=null&&(mode==='all'||mode===row.grupo_pendente||mode==='late'&&row.vencido)).map(row=>row.id)));
        setAnchor(null);
      }}>{label}</MenuItem>)}
    </Menu>
  </Stack>;
}
