const ambiguousOperations=new Map();
let scope;
const uncertainMessage='A resposta da operação foi interrompida. Repita com os mesmos dados neste formulário para recuperar o resultado. Se sair, confira o histórico antes de registrar novamente.';

function uncertain(){
  return Object.assign(Error(uncertainMessage),{uncertain:true});
}

function replayable(path,method,body){
  return method==='POST'&&body?.chave&&(
    /^financeiro\/[^/]+$/.test(path)||path==='cadastros/contas_financeiras');
}

async function request(path,method,encoded,signal,operationScope){
  const response=await fetch('/api/v1/'+path,{method,signal,headers:{'Content-Type':'application/json',...(operationScope&&{'X-Monetta-Operation-Scope':operationScope})},body:encoded});
  if(response.status===401&&path!=='login')window.dispatchEvent(new Event('sessao-encerrada'));
  const payload=await response.json();
  if(!response.ok)throw Object.assign(Error(payload.message),
    {status:response.status,categoriaEquivalente:payload.categoriaEquivalente});
  return payload;
}

export async function api(path,method='GET',body,{signal}={}){
  const encoded=body&&JSON.stringify(body);
  if(!replayable(path,method,body)||!scope){
    let result;
    try{result=await request(path,method,encoded,signal);}
    catch(error){
      if(signal?.aborted||error.status)throw error;
      throw Error(method==='GET'?'Não foi possível carregar os dados. Verifique a conexão e tente novamente.':
        'Não foi possível confirmar a resposta. Confira o resultado antes de repetir a operação.');
    }
    if(path==='me'||path==='login')scope=result.id+':'+result.grupo_id;
    if(path==='logout'){scope=undefined;ambiguousOperations.clear();}
    return result;
  }

  const operationScope=scope;
  const operation=operationScope+':'+path+':'+body.chave;
  const pending=ambiguousOperations.get(operation);
  if(pending&&pending!==encoded)throw uncertain();

  // The command returns the persisted result for this key or executes the original request once.
  for(let attempt=0;attempt<2;attempt++){
    const timeout=AbortSignal.timeout(20000);
    try{
      const result=await request(path,method,encoded,signal?AbortSignal.any([signal,timeout]):timeout,operationScope);
      ambiguousOperations.delete(operation);
      return result;
    }catch(error){
      if(error.status&&error.status<500){
        if(ambiguousOperations.has(operation)&&[401,403,412].includes(error.status))throw uncertain();
        ambiguousOperations.delete(operation);
        throw error;
      }
      ambiguousOperations.set(operation,encoded);
      if(attempt===1||signal?.aborted)throw uncertain();
    }
  }
}


