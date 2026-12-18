import {reject} from './services.js';
import {dia} from './valores.js';

export function lerCompetencia(query){
  return lerPeriodo(query,'competencia');
}

export function lerPeriodo(query,prefixo){
  const data=campo=>query[campo]===undefined?null:dia(query[campo]);
  const de=data(prefixo+'De'),ate=data(prefixo+'Ate');
  // A consulta de dezembro do último ano civil usa um limite exclusivo ainda representável no PostgreSQL.
  const antes=query[prefixo+'Antes']==='10000-01-01'?'10000-01-01':data(prefixo+'Antes');
  if((ate&&antes)||(de&&ate&&de>ate)||(de&&antes&&antes!=='10000-01-01'&&de>=antes)) reject(400,'Período inválido.');
  return {de,ate,antes};
}

// A coluna é escolhida pela consulta. Os valores do usuário entram apenas nos parâmetros.
export function condicaoPeriodo(column,params,{de,ate,antes}={}){
  let conditions='';
  for(const [operator,date] of [['>=',de],['<=',ate],['<',antes]]){
    if(date)conditions+=` AND ${column}${operator}$${params.push(date)}::date`;
  }
  return conditions;
}

export const condicaoCompetencia=condicaoPeriodo;
