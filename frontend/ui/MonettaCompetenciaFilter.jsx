import React,{useState} from 'react';
import {ChevronLeft,ChevronRight} from '@mui/icons-material';
import {Checkbox,Chip,FormControlLabel,IconButton,Stack,TextField,Tooltip} from '@mui/material';
import {MonettaButton} from './MonettaButton.jsx';
import {dateBR} from '../CamposFinanceiros.jsx';
import {matchesCompetency,monthSelection,shiftMonth,validMonth} from '../competencia.js';

export function useCompetencia(user,screen,initialMonth,defaultMonth){
  const key=`monetta.competencia.${user.grupo_id}.${user.id}.${screen}`;
  const [value,setValue]=useState(()=>{
    if(validMonth(initialMonth))return monthSelection(initialMonth);
    try{
      const saved=JSON.parse(sessionStorage.getItem(key));
      if(validMonth(saved?.month)&&['month','range','all'].includes(saved.mode))return saved;
    }catch{/* Estado em memória quando o armazenamento está indisponível. */}
    return monthSelection(defaultMonth);
  });
  function change(next){
    setValue(next);
    try{
      sessionStorage.setItem(key,JSON.stringify(next.mode==='previous'?monthSelection(next.month):next));
    }catch{/* Estado em memória quando o armazenamento está indisponível. */}
  }
  return [value,change];
}

export function CompetenciaSavedNotice({message,day,value,onChange,label='Visualizar competência do registro'}){
  const month=day?.slice(0,7);
  if(!validMonth(month)||matchesCompetency(day,value))return message;
  return <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
    {message}
    <MonettaButton variant="text" color="inherit" onClick={()=>onChange(monthSelection(month))}>
      {label}
    </MonettaButton>
  </Stack>;
}

export function MonettaCompetenciaFilter({value,onChange,allowAll=true,showNavigation=true,showCurrentMonth=true,
  label='Competência',showLabel=label!=='Competência',minMonth='1000-01',maxMonth='9999-12',currentMonth}){
  const all=value.mode==='all';
  const withinRange=month=>validMonth(month)&&month>=minMonth&&month<=maxMonth;
  const select=month=>{if(withinRange(month))onChange(monthSelection(month));};
  const arrow=(step,title,Icon)=>{
    const target=shiftMonth(value.month,step);
    return <Tooltip title={title}><span><IconButton aria-label={title} disabled={all||!withinRange(target)}
      onClick={()=>select(target)}><Icon/></IconButton></span></Tooltip>;
  };
  return <Stack direction="row" role="group" aria-label={'Filtro rápido · '+label}
    alignItems="center" justifyContent={{xs:'flex-start',sm:'flex-end'}} flexWrap="wrap" gap={1}
    sx={{minWidth:0,maxWidth:'100%',px:2,outline:'1px solid',outlineColor:'divider',outlineOffset:-1,
      borderRadius:2,bgcolor:'background.paper'}}>
    <Stack direction="row" alignItems="center" sx={{minWidth:0}}>
      {showNavigation&&arrow(-1,'Mês anterior',ChevronLeft)}
      <TextField size="small" type="month" label={showLabel?label:undefined} value={value.month} disabled={all}
        sx={{minWidth:0,
          '& .MuiOutlinedInput-notchedOutline':{border:0},
          '& .MuiOutlinedInput-root.Mui-focused':{boxShadow:theme=>`inset 0 -2px ${theme.palette.primary.main}`},
        }}
        slotProps={{inputLabel:{shrink:true},htmlInput:{'aria-label':label,min:minMonth,max:maxMonth}}}
        onChange={e=>select(e.target.value)}/>
      {showNavigation&&arrow(1,'Próximo mês',ChevronRight)}
    </Stack>
    {showCurrentMonth&&<MonettaButton variant="text" disabled={all} onClick={()=>onChange(monthSelection(currentMonth))}>Mês atual</MonettaButton>}
    {allowAll&&<FormControlLabel sx={{m:0}} label="Todos "
      control={<Checkbox size="small" checked={all} slotProps={{input:{'aria-label':'Exibir todos os registros'}}} onChange={e=>onChange({...monthSelection(value.month),
        mode:e.target.checked?'all':'month'})}/>}/>}
    {value.mode==='range'&&<Chip size="small" sx={{maxWidth:'100%',height:'auto','& .MuiChip-label':{whiteSpace:'normal'}}} label={'Período personalizado · '+
      [value.from&&'de '+dateBR(value.from),value.until&&'até '+dateBR(value.until)].filter(Boolean).join(' ')}/>}
    {value.mode==='previous'&&<><Chip size="small" label={'Pendências anteriores a '+dateBR(value.month+'-01')}/>
      <MonettaButton onClick={()=>select(value.month)}>Voltar ao mês selecionado</MonettaButton></>}
  </Stack>;
}
