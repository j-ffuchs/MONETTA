import React,{useState} from 'react';
import {Checkbox,FormControlLabel,Stack,TextField,Typography} from '@mui/material';
import {dateBR,money,Select} from '../CamposFinanceiros.jsx';
import {FormRow} from '../ui/Page.jsx';
import {MonettaLookup} from '../ui/MonettaLookup.jsx';
import {useCategoriaCredor} from '../useCategoriaCredor.js';

const options=values=>values.map(nome=>({id:nome,nome}));
const choices=items=>Object.entries(items).map(([id,nome])=>({id,nome}));
export const naturezas=options(['Financeira','Benefício']);
export const calculos=options(['Fixo','Dia útil','Estimado']);
export const regrasData={fixo:'Dia fixo',primeiro_util:'Primeiro dia útil',dia_util:'Enésimo dia útil',
  ultimo_util:'Último dia útil',ultimo_dia:'Último dia do mês'};
export const mesesRecebimento={'-1':'Mês anterior à competência',0:'Mesmo mês da competência',1:'Mês seguinte à competência'};

export function CamposReceita({refs,base,occurrence,scope,cadences,onLookupChange}){
  const [nature,setNature]=useState(base.natureza_receita??'Financeira');
  const [account,setAccount]=useState(base.conta_id??'');
  const [calculation,setCalculation]=useState(base.tipo_calculo??'Fixo');
  const [dateRule,setDateRule]=useState(base.regra_data??'fixo');
  const payer=useCategoriaCredor(refs,'Receita',base.categoria_id??'',true);
  const allowed=(key,prior)=>refs[key].filter(ref=>ref.ativo||ref.id===prior);
  const business=calculation==='Dia útil';
  const dateUsesCalendar=dateRule!=='ultimo_dia';
  return <>
    <TextField name="descricao" label="Descrição da receita" required defaultValue={base.descricao??''} slotProps={{htmlInput:{maxLength:200}}}/>
    <FormRow>
      <MonettaLookup entity="contrapartes" allowCreate allowEdit createLabel="Nova fonte pagadora"
        initialCreateValues={{papel:'Pagador'}} name="contraparte_id" label="Fonte pagadora" defaultValue={base.contraparte_id??''}
        onChange={(value,option)=>{payer.escolher(value,option);onLookupChange();}} options={allowed('contrapartes',base.contraparte_id)}/>
      <MonettaLookup entity="categorias" allowCreate allowEdit initialCreateValues={{natureza:'Receita'}}
        filters={r=>r.ativo&&r.natureza==='Receita'} name="categoria_id" label="Categoria" required value={payer.categoria} onChange={value=>{payer.manual(value);onLookupChange();}}
        options={allowed('categorias',base.categoria_id).filter(ref=>ref.natureza==='Receita')}/>
    </FormRow>
    <FormRow columns={3}>
      <Select name="natureza_receita" label="Natureza da receita" required options={naturezas}
        value={nature} onChange={e=>{setNature(e.target.value);setAccount('');}}/>
      <MonettaLookup entity="contas_financeiras" allowCreate filters={r=>r.ativo&&Boolean(r.beneficio)===(nature==='Benefício')} name="conta_id" label="Conta de destino" required options={allowed('contas_financeiras',base.conta_id)
        .filter(ref=>Boolean(ref.beneficio)===(nature==='Benefício'))} value={account} onChange={value=>{setAccount(value);onLookupChange();}}/>
      <MonettaLookup entity="tipos_pagamento" allowCreate filters={r=>r.ativo&&!r.exige_cartao} name="pagamento_id" label="Forma de recebimento" required defaultValue={base.pagamento_id??''} onChange={onLookupChange}
        options={allowed('tipos_pagamento',base.pagamento_id).filter(ref=>!ref.exige_cartao)}/>
    </FormRow>
    <FormControlLabel control={<Checkbox name="liquidar_automaticamente" defaultChecked={!!base.liquidar_automaticamente}/>}
      label="Registrar o recebimento automaticamente no vencimento"/>
    <FormRow columns={occurrence?2:3}>
      <Select name="tipo_calculo" label="Tipo de cálculo" options={calculos} required
        value={calculation} onChange={e=>setCalculation(e.target.value)}/>
      <TextField name="valor" label={business?'Valor por dia útil (R$)':calculation==='Estimado'?'Valor estimado (R$)':'Valor por ocorrência (R$)'}
        required defaultValue={base.valor??''} slotProps={{htmlInput:{inputMode:'decimal'}}}/>
      {!occurrence&&<Select name="periodicidade" label="Periodicidade" required defaultValue={base.periodicidade??1} options={cadences}/>}
    </FormRow>
    <FormRow columns={3}>
      <Select name="regra_data" label="Regra de recebimento" value={dateRule} onChange={e=>setDateRule(e.target.value)} required options={choices(regrasData)}/>
      {['fixo','dia_util'].includes(dateRule)&&<TextField name="dia_vencimento" label={dateRule==='fixo'?'Dia de recebimento':'Número do dia útil'}
        type="number" required defaultValue={base.dia_vencimento??''}
        slotProps={{inputLabel:{shrink:true},htmlInput:{min:1,max:dateRule==='fixo'?31:27}}}/>}
      <Select name="deslocamento" label="Mês de recebimento" defaultValue={base.deslocamento??0} required options={choices(mesesRecebimento)}/>
    </FormRow>
    {(business||dateUsesCalendar)&&<FormRow columns={3}>
      {dateRule==='fixo'&&<Select name="ajuste_data" label="Data em dia não útil" defaultValue={base.ajuste_data??'manter'}
        options={choices({manter:'Manter a data',antecipar:'Antecipar',postergar:'Postergar'})} required/>}
      <TextField label="UF" name="uf" defaultValue={base.uf??''} slotProps={{htmlInput:{maxLength:2}}}/>
      <TextField label="Município" name="municipio" defaultValue={base.municipio??''} slotProps={{htmlInput:{maxLength:100}}}/>
    </FormRow>}
    {dateUsesCalendar&&<FormControlLabel control={<Checkbox name="sabado_pagamento" defaultChecked={base.sabado_pagamento}/>}
      label="Considerar sábado útil para a data de recebimento"/>}
    {business&&<>
      <FormRow>
        <FormControlLabel control={<Checkbox name="descontar_feriados" defaultChecked={base.descontar_feriados??true}/>} label="Descontar feriados no cálculo"/>
        <FormControlLabel control={<Checkbox name="descontar_folgas" defaultChecked={base.descontar_folgas??true}/>} label="Descontar dias não trabalhados no cálculo"/>
      </FormRow>
      {scope==='individual'&&<TextField type="number" name="dias_manuais" label="Dias considerados manualmente"
        defaultValue={base.dias_manuais??''} helperText="Deixe em branco para usar o calendário."
        slotProps={{inputLabel:{shrink:true},htmlInput:{min:0,max:31}}}/>}
      <Typography variant="body2" color="text.secondary">Estimativa de segunda a sexta com as datas cadastradas no calendário da família.</Typography>
    </>}
  </>;
}

export function MemoriaReceita({data}){
  if(!data) return null;
  return <Stack spacing={1}>
    <Typography>Dias no mês {data.dias_mes} · Fim de semana {data.finais_de_semana} · Considerados {data.dias_considerados}</Typography>
    <Typography>Feriados descontados {data.feriados.length} · Dias não trabalhados descontados {data.folgas.length}</Typography>
    {[...data.feriados,...data.folgas].map(item=><Typography variant="body2" key={item.data}>{dateBR(item.data)} · {item.descricao}</Typography>)}
    {data.dias_manuais!=null&&<Typography>Quantidade manual · {data.dias_manuais} dias</Typography>}
    <Typography fontWeight={700}>{data.dias_considerados} × {money(data.valor_unitario)} = {money(data.valor_previsto)}</Typography>
  </Stack>;
}
