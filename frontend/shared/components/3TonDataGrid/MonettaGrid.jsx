import React, {useEffect,useRef,useState} from 'react';
import {ThreeTonDataGridWithSearch} from './3TonDataGridWithSearch';
import {GridRowActionButton} from './components/GridRowActionButton';
import {reconcileCheckboxSelection} from './utils/checkboxSelection';

const pageSizeOptions=[20,50,100];
const rowId=row=>row.id;
const rowLabel=row=>String(row.nome||row.descricao||row.competencia||row.id);
const dateKeys=new Set(['data','mes','competencia','ocorrencia','vencimento','inicio','fim',
  'proximo_vencimento','data_recebimento','data_inicial','processamento']);
const moneyKeys=new Set(['valor','saldo','saldo_atual','saldo_projetado','total','pago','pendente','baixado',
  'acumulado','valor_recebido','diferenca','proximo_valor','recorrentes','receitas','beneficios',
  'fluxo','fluxo_livre','fluxo_beneficio','anterior','novo']);

function toColumn({key,label,render,accessor=key,valueType,compact,sortable=true,...options}) {
  const type=valueType??(dateKeys.has(key)?'date':moneyKeys.has(key)?'currency':'text');
  return {
    id:key, header:label, accessor, valueType:type, sortable, ...options,
    ...(compact?{hideable:false}:{}),
    ...(render?{format:(_value,row)=>render(row)}:{}),
  };
}

export function useMonettaGridChange() {
  const [change,setChange]=useState();
  return [change,(type,rowId)=>setChange({type,rowId})];
}

export function useMonettaGridCheckRefresh(setSelection,{rows,loading,queryKey,complete=false,eligible,getRowId=rowId}) {
  const last=useRef(null);
  useEffect(()=>{
    if(loading||!rows) return;
    const previous=last.current;
    last.current={queryKey,rows};
    setSelection(ids=>reconcileCheckboxSelection(ids,rows,getRowId,eligible,complete,
      previous?.queryKey===queryKey?previous.rows:undefined));
  },[setSelection,rows,loading,queryKey,complete,eligible,getRowId]);
}

export function MonettaGrid({gridId,label,columns,searchFields=[],search,rows=[],actions,
  recordActions,error,fillHeight=true,defaultSorting,getRowId=rowId,...gridProps}) {
  const dataColumns=columns.map(toColumn);
  const fields=new Map(dataColumns.filter(column=>column.searchable!==false).map(column=>[column.id,column]));
  for(const field of searchFields)fields.set(field.key,toColumn(field));
  const availableFields=[...fields.values()];
  const calendarSuggestions=availableFields.some(field=>field.valueType==='date')?['HOJE','ONTEM']:[];
  const rowSuggestions=rows.slice(0,200).map(row=>row.nome??row.descricao)
    .filter(value=>typeof value==='string'&&value.length>0);
  const suggestions=[...new Set([...calendarSuggestions,...rowSuggestions])];
  const getRowActions=actions&&((row)=>actions(row).map(({id,label,run,...options})=>({
    id:id??label,label,onExecute:run,...options,
  })));
  if(getRowActions)dataColumns.push({
    id:'_acoes',header:'Ações',accessor:()=>'',valueType:'custom',align:'center',
    width:68,minWidth:68,maxWidth:68,hideable:false,reorderable:false,resizable:false,
    sortable:false,filterable:false,groupable:false,searchable:false,copyable:false,exportable:false,
    format:(_value,row)=>getRowActions(row).some(action=>action.visible?.(row)!==false)
      &&<GridRowActionButton id={getRowId(row)} label={rowLabel(row)}/>,
  });
  return <ThreeTonDataGridWithSearch key={gridId} gridId={gridId} ariaLabel={label} columns={dataColumns}
    searchColumns={availableFields} search={{placeholder:'Pesquisar · Enter para aplicar',suggestions,...search}}
    rows={rows} getRowId={getRowId} getRowLabel={rowLabel} getRowActions={getRowActions}
    recordActions={{...recordActions,shortcuts:{f2:true,...recordActions?.shortcuts}}}
    selectionMode="single" pageSizeOptions={pageSizeOptions} defaultPageSize={20} fillHeight={fillHeight}
    error={error?true:undefined} density="comfortable" defaultSorting={defaultSorting} responsive
    errorMessage={error?'Lista indisponível.':undefined}
    {...gridProps}/>;
}
