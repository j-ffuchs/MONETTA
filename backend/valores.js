import {reject} from './services.js';
export function centavos(value,signed=false,maxInteiros=16){
  if(typeof value!=='string'||!(/^-?\d+(\.\d{1,2})?$/.test(value))||(!signed&&value.startsWith('-'))) reject(400,'Informe um valor monetário válido.');
  const [whole,part='']=value.replace('-','').split('.');
  if(whole.length>maxInteiros) reject(400,'Informe um valor monetário válido.');
  const result=BigInt(whole)*100n+BigInt(part.padEnd(2,'0'));
  return value.startsWith('-')?-result:result;
}
export function decimal(value){
  const abs=value<0n?-value:value;
  return (value<0n?'-':'')+String(abs/100n)+'.'+String(abs%100n).padStart(2,'0');
}
export function dataCivilValida(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'1000-01-01') return false;
  const d=new Date(value+'T00:00:00Z');
  return Number.isFinite(+d)&&d.toISOString().slice(0,10)===value;
}
export function dia(value){
  if(!dataCivilValida(value)) reject(400,'Data inválida.');
  return value;
}
export function parcelar(total,count,first){
  dia(first);
  if(!Number.isInteger(count)||count<1||count>600||total<BigInt(count)) reject(400,'Quantidade de parcelas inválida para o valor informado.');
  const [y,m,d]=first.split('-').map(Number),part=total/BigInt(count);
  return Array.from({length:count},(_,i)=>{
    const due=new Date(Date.UTC(y,m+i,0));
    due.setUTCDate(Math.min(d,due.getUTCDate()));
    if(due.getUTCFullYear()>9999) reject(400,'Último vencimento fora do período permitido.');
    return {numero:i+1,valor:decimal(part+(i===count-1?total%BigInt(count):0n)),vencimento:due.toISOString().slice(0,10)};
  });
}
