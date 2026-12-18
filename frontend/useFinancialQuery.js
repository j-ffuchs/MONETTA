import {useEffect,useState} from 'react';

export function useFinancialQuery(api,path,revision){
  const [result,setResult]=useState(null);
  useEffect(()=>{
    if(!path)return;
    let live=true;
    api(path).then(data=>{if(live)setResult({path,revision,data,error:''});})
      .catch(error=>{if(live)setResult({path,revision,data:null,error:error.message});});
    return ()=>{live=false;};
  },[api,path,revision]);
  const current=result?.path===path?result:null;
  return {
    data:current?.data??null,
    loading:Boolean(path)&&(!current||current.revision!==revision),
    error:current?.revision===revision?current.error:'',
  };
}
