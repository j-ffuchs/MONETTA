import {useEffect,useState} from 'react';

const initialQuery={page:1,pageSize:20,sorting:[{columnId:'nome',direction:'asc'}],filters:[]};
const searchDelay=250;

export function useCatalogGrid(api,type){
  const [query,setQuery]=useState(initialQuery);
  const [status,setStatus]=useState('todos');
  const [tags,setTags]=useState([]);
  const [revision,setRevision]=useState(0);
  const [preferencesStatus,setPreferencesStatus]=useState('loading');
  const [result,setResult]=useState({key:'',rows:[],total:0,error:''});
  const encoded=JSON.stringify(tags);
  const [applied,setApplied]=useState(encoded);

  function requestParams(state,requestedTags){
    const ordering=state.sorting[0];
    return new URLSearchParams({
      situacao:status,pagina:state.page,tamanho:state.pageSize,
      ordenar:ordering?.columnId??'nome',ordem:ordering?.direction??'asc',
      ...(requestedTags!=='[]'?{tags:requestedTags}:{}),
    });
  }
  const params=requestParams(query,encoded).toString();
  const queryKey=JSON.stringify([type,params]);
  const key=JSON.stringify([queryKey,revision]);

  useEffect(()=>{
    if(encoded===applied)return;
    const timer=setTimeout(()=>setApplied(encoded),searchDelay);
    return ()=>clearTimeout(timer);
  },[encoded,applied]);

  useEffect(()=>{
    if(preferencesStatus==='loading'||encoded!==applied)return;
    const controller=new AbortController();
    const {signal}=controller;
    api('cadastros/'+type+'?'+params,'GET',undefined,{signal}).then(records=>{
      if(signal.aborted)return;
      const last=Math.max(1,Math.ceil(records.total/query.pageSize));
      if(query.page>last)setQuery(current=>({...current,page:last}));
      else setResult({...records,key,queryKey,error:''});
    }).catch(error=>{
      if(!signal.aborted)setResult({key,rows:[],total:0,error:error.message});
    });
    return ()=>controller.abort();
  },[api,type,params,encoded,applied,key,queryKey,query.page,query.pageSize,preferencesStatus]);

  function onSearch(next){
    setTags(next.filter(tag=>tag.tipo!=='*'));
    setQuery(current=>current.page===1?current:{...current,page:1});
  }
  function onStatus(next){
    setStatus(next);
    setQuery(current=>current.page===1?current:{...current,page:1});
  }
  async function loadAll({queryState,searchTags,signal,onProgress}){
    const serialized=JSON.stringify(searchTags.filter(tag=>tag.tipo!=='*'));
    const params=requestParams(queryState,serialized);
    params.set('integral','1');
    const {rows,total}=await api('cadastros/'+type+'?'+params,'GET',undefined,{signal});
    onProgress({loaded:rows.length,total});
    return rows;
  }
  const pending=result.key!==key;
  return {
    status,onStatus,onSearch,queryState:query,onQueryStateChange:setQuery,onPreferencesStatusChange:setPreferencesStatus,
    rows:result.queryKey===queryKey?result.rows:[],totalRows:result.total,error:pending?'':result.error,loading:pending,
    reload:()=>setRevision(current=>current+1),loadAll,groupingRefreshKey:JSON.stringify([type,status,encoded,revision]),
  };
}

