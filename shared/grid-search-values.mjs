export const serverTagLimits={count:12,length:120};

export function normalizedSearchText(value){
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/\s+/g,' ').trim().toLowerCase();
}

export function searchNumberLiteral(text){
  const raw=text.trim().replace(/\s|R\$/gi,'');
  let normalized=raw;
  if(raw.includes(','))normalized=raw.replace(/\./g,'').replace(',','.');
  else if(/^-?\d{1,3}(\.\d{3})+$/.test(raw))normalized=raw.replace(/\./g,'');
  return /^-?\d*\.?\d+$/.test(normalized)?normalized:null;
}

export function searchDateKey(value){
  const pt=/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value);
  const iso=pt?`${pt[3]}-${pt[2].padStart(2,'0')}-${pt[1].padStart(2,'0')}`:value;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(iso))return null;
  const date=new Date(iso+'T12:00:00Z');
  return Number.isFinite(+date)&&date.toISOString().slice(0,10)===iso&&iso.slice(0,4)!=='0000'?iso:null;
}
