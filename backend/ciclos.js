import {dataCivilValida,dia,parcelar,centavos} from './valores.js';
import {reject} from './services.js';

export function mes(value,offset=0){
  const match=/^(\d{4})-(0[1-9]|1[012])$/.exec(value);
  if(!match) reject(400,'Competência inválida.');
  const d=new Date(Date.UTC(Number(match[1]),Number(match[2])-1+offset,1));
  if(d.getUTCFullYear()<1000||d.getUTCFullYear()>9999) reject(400,'Competência fora do intervalo.');
  return d.toISOString().slice(0,7);
}
export function dataDoMes(month,day){
  const [year,m]=month.split('-').map(Number);
  return month+'-'+String(Math.min(day,new Date(Date.UTC(year,m,0)).getUTCDate())).padStart(2,'0');
}
export const mesReferenciaFatura=vencimento=>dataCivilValida(vencimento)?vencimento.slice(0,7):null;
export const referenciaFaturaSql=column=>`CASE WHEN ${column} BETWEEN DATE '1000-01-01' AND DATE '9999-12-31'
  THEN to_char(${column},'YYYY-MM') END`;

function seguinte(value){
  const d=new Date(value+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);
}
export async function calendario(q,group,card){
  const stored=await q(`SELECT f.id,f.competencia::text,f.fechamento::text,f.vencimento::text,f.inicio::text,f.estado,f.regra_dia,
    f.valor_confirmado,CASE WHEN f.valor_confirmado IS NOT NULL THEN
      (SELECT coalesce(sum(e.valor),0)<0 FROM eventos_fatura e WHERE e.fatura_id=f.id AND e.tipo IN ('Pagamento','Reversão de pagamento'))
      ELSE false END AS bloqueada_por_pagamento
    FROM faturas_cartao f WHERE f.grupo_id=$1 AND f.cartao_id=$2`,[group,card.id]);
  const cycles=new Map(stored.map(f=>[f.competencia.slice(0,7),f]));
  const limits=month=>cycles.get(month)??{fechamento:dataDoMes(month,card.fechamento),regra_dia:card.no_fechamento};
  function ciclo(month){
    mes(month);
    const existing=cycles.get(month);if(existing)return existing;
    const previous=limits(mes(month,-1));
    return {competencia:month+'-01',inicio:previous.regra_dia==='Ciclo atual'?seguinte(previous.fechamento):previous.fechamento,
      fechamento:dataDoMes(month,card.fechamento),vencimento:dataDoMes(mes(month,card.vencimento<=card.fechamento?1:0),card.vencimento),
      regra_dia:card.no_fechamento,estado:'Aberta'};
  }
  function competencia(date){
    dia(date);
    const month=date.slice(0,7),closing=limits(month);
    return date>closing.fechamento||(date===closing.fechamento&&closing.regra_dia==='Próximo ciclo')?mes(month,1):month;
  }
  function porReferencia(value){
    const month=mes(value);
    const matches=stored.filter(row=>mesReferenciaFatura(row.vencimento)===month);
    if(matches.length>1) reject(409,'Há mais de uma fatura nesse mês de referência. Abra o ciclo pela lista de faturas.');
    if(matches.length) return matches[0];
    const cycle=ciclo(mes(month,card.vencimento<=card.fechamento?-1:0));
    if(cycle.id) reject(409,'O ciclo correspondente já existe com vencimento em outro mês. Consulte a fatura pela lista.');
    return cycle;
  }
  return {ciclo,competencia,porReferencia};
}
export async function planoCompra(q,group,card,b,calendarioLido){
  const date=dia(b.ocorrencia),processed=b.processamento?dia(b.processamento):date;
  if(processed<date) reject(400,'O processamento deve ocorrer a partir da compra.');
  const cal=calendarioLido??await calendario(q,group,card);
  const first=b.primeira_competencia?mes(b.primeira_competencia):cal.competencia(processed);
  const parts=parcelar(centavos(b.valor),b.quantidade??1,first+'-01');
  return parts.map((part,i)=>{
    const cycle=cal.ciclo(mes(first,i));
    if(cycle.estado!=='Aberta'||cycle.bloqueada_por_pagamento) reject(409,'O ciclo '+cycle.competencia.slice(0,7)+' está encerrado ou possui baixa.');
    return {...part,...cycle,mes_referencia:mesReferenciaFatura(cycle.vencimento)};
  });
}
export async function materializar(ctx,card,cycle){
  if(cycle.bloqueada_por_pagamento) reject(409,'Estorne os pagamentos antes de alterar a composição da fatura.');
  const [row]=await ctx.q(`INSERT INTO faturas_cartao(grupo_id,cartao_id,competencia,inicio,fechamento,vencimento,regra_dia)
    VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(cartao_id,competencia) DO UPDATE SET competencia=excluded.competencia
    WHERE faturas_cartao.estado='Aberta' RETURNING id`,[ctx.group,card.id,cycle.competencia,cycle.inicio,cycle.fechamento,cycle.vencimento,cycle.regra_dia]);
  if(!row) reject(409,'Fatura encerrada.');
  return row.id;
}
