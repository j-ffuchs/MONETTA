import {catalogSearchFields,catalogSortFields} from '../shared/catalog-grid.mjs';
import {normalizedSearchText,searchDateKey,searchNumberLiteral,serverTagLimits} from '../shared/grid-search-values.mjs';
import {reject} from './services.js';
import {saldoContaAte} from './saldos-contas.js';

const opening=column=>`(SELECT ${column} FROM movimentacoes_conta m
  WHERE m.grupo_id=c.grupo_id AND m.conta_id=c.id AND m.natureza='abertura')`;
const accountValues={
  saldo_inicial:opening('valor'),
  data_inicial:opening('data_efetiva'),
  saldo_atual:saldoContaAte('c',"(now() AT TIME ZONE 'America/Sao_Paulo')::date"),
};

export function catalogDisplayColumns(type){
  if(type==='categorias')return ',(SELECT nome FROM categorias p WHERE p.grupo_id=c.grupo_id AND p.id=c.superior_id) AS superior_nome';
  if(type!=='contas_financeiras')return '';
  return Object.entries(accountValues).map(([key,expression])=>`,${expression}${key==='data_inicial'?'::text':''} AS ${key}`).join('');
}

const status="CASE WHEN c.ativo THEN 'Ativo' ELSE 'Inativo' END";

function fieldExpression({key,relation}){
  if(relation)return `(SELECT ref.nome FROM ${relation} ref WHERE ref.grupo_id=c.grupo_id AND ref.id=c.${key})`;
  if(key==='ativo')return status;
  return Object.hasOwn(accountValues,key)?accountValues[key]:'c.'+key;
}

function textExpression(field){
  const value=fieldExpression(field);
  if(field.valueType==='date')return `to_char(${value},'DD/MM/YYYY')`;
  if(field.valueType==='boolean')return `CASE WHEN ${value} THEN 'Sim' ELSE 'Não' END`;
  return `(${value})::text`;
}

const textKey=value=>`btrim(regexp_replace(regexp_replace(normalize(lower(translate(coalesce(${value},''),chr(160)||chr(8239),'  ')), NFD),
  '['||chr(768)||'-'||chr(879)||']','','g'),'[[:space:]]+',' ','g'))`;
const numeric=field=>['currency','integer'].includes(field.valueType);
const relational=new Set(['>','<','>=','<=']);

function tagPredicate(tag,fields,parameter){
  const {tipo,operador,valor}=tag;
  const numbers=fields.filter(numeric);
  const dates=fields.filter(field=>field.valueType==='date');
  const number=['I','F','A'].includes(tipo)?searchNumberLiteral(valor):null;
  const day=tipo==='D'?searchDateKey(valor):null;
  if(relational.has(operador)){
    if(day&&dates.length){
      const bind=parameter(day)+'::date';
      return dates.map(field=>`${fieldExpression(field)} ${operador} ${bind}`).join(' OR ');
    }
    if(number!==null&&numbers.length){
      const preferred=numbers.filter(field=>field.valueType==='currency');
      const bind=parameter(number)+'::numeric';
      return (preferred.length?preferred:numbers).map(field=>`${fieldExpression(field)} ${operador} ${bind}`).join(' OR ');
    }
    return 'FALSE';
  }
  const text=parameter(normalizedSearchText(valor));
  const hits=fields.map(field=>`strpos(${textKey(textExpression(field))},${text})>0`);
  if(number!==null&&numbers.length){
    const bind=parameter(number)+'::numeric';
    hits.push(...numbers.map(field=>`${fieldExpression(field)}=${bind}`));
  }
  if(day&&dates.length){
    const bind=parameter(day)+'::date';
    hits.push(...dates.map(field=>`${fieldExpression(field)}=${bind}`));
  }
  const month=tipo==='M'?/^(0?[1-9]|1[0-2])\/(\d{4})$/.exec(valor):null;
  const year=tipo==='A'&&/^\d{4}$/.test(valor)?valor:month?.[2];
  if(year&&dates.length){
    const bind=parameter(month?year+'-'+month[1].padStart(2,'0'):year);
    hits.push(...dates.map(field=>`to_char(${fieldExpression(field)},'${month?'YYYY-MM':'YYYY'}')=${bind}`));
  }
  return `${operador==='<>'?'NOT ':''}coalesce((${hits.join(' OR ')}),false)`;
}

export function catalogSearch(type,raw,bind){
  if(raw===undefined)return [];
  if(typeof raw!=='string'||raw.length>4500)reject(400,'Pesquisa inválida.');
  let tags;
  try{tags=JSON.parse(raw);}catch{reject(400,'Pesquisa inválida.');}
  if(!Array.isArray(tags)||tags.length>serverTagLimits.count)reject(400,'Quantidade de termos inválida.');
  const fields=catalogSearchFields(type);
  const parameter=value=>{bind.push(value);return '$'+bind.length;};
  return tags.map(tag=>{
    if(!tag||typeof tag.valor!=='string'||tag.valor.length>serverTagLimits.length||!normalizedSearchText(tag.valor)||
      tag.valor.includes('\0')||!['I','F','D','M','A','S'].includes(tag.tipo)||
      (!relational.has(tag.operador)&&!['=','<>'].includes(tag.operador))){
      reject(400,'Termo ou operador de pesquisa inválido.');
    }
    const scoped=tag.columnId===undefined?fields:fields.filter(field=>field.key===tag.columnId);
    if(!scoped.length)reject(400,'Campo de pesquisa inválido.');
    return '('+tagPredicate(tag,scoped,parameter)+')';
  });
}

export function catalogOrder(type,key,direction){
  if(key===undefined||key==='nome')return 'lower(c.nome) '+direction;
  if(key==='ativo')return `${status} ${direction}`;
  if(key!==catalogSortFields[type])reject(400,'Coluna de ordenação inválida.');
  const field=catalogSearchFields(type).find(field=>field.key===key);
  const expression=fieldExpression(field);
  return `${expression} ${direction} NULLS LAST,lower(c.nome) ASC`;
}
