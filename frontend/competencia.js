const pad=value=>String(value).padStart(2,'0');

export const validMonth=value=>typeof value==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(value)
  &&value>='1000-01'&&value<='9999-12';

export function currentMonth(date=new Date()){
  return `${date.getFullYear()}-${pad(date.getMonth()+1)}`;
}

export function shiftMonth(month,step){
  const [year,index]=month.split('-').map(Number);
  const date=new Date(Date.UTC(year,index-1+step,1));
  return String(date.getUTCFullYear()).padStart(4,'0')+'-'+pad(date.getUTCMonth()+1);
}

export function monthSelection(month=currentMonth()){
  return {month,mode:'month'};
}

export function monthEnd(month){
  const [year,index]=month.split('-').map(Number);
  return month+'-'+pad(new Date(Date.UTC(year,index,0)).getUTCDate());
}

export function competencyParams(value){
  return periodParams(value,'competencia');
}

export function periodParams(value,prefix){
  if(value.mode==='all')return {};
  if(value.mode==='previous')return {[prefix+'Antes']:value.month+'-01',pendentes:'1'};
  if(value.mode==='range')return {
    ...(value.from&&{[prefix+'De']:value.from}),
    ...(value.until&&{[prefix+'Ate']:value.until}),
  };
  return {[prefix+'De']:value.month+'-01',[prefix+'Antes']:shiftMonth(value.month,1)+'-01'};
}

export function matchesCompetency(day,value){
  if(value.mode==='all')return true;
  if(!day)return false;
  if(value.mode==='range')return (!value.from||day>=value.from)&&(!value.until||day<=value.until);
  if(value.mode==='previous')return day<value.month+'-01';
  return day.slice(0,7)===value.month;
}

export function savedCompetencyMessage(message,day,value){
  if(!day||matchesCompetency(day,value))return message;
  const label=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'})
    .format(new Date(day.slice(0,7)+'-01T00:00:00Z'));
  return `Registro salvo na competência ${label}. O filtro atual oculta o registro.`;
}
