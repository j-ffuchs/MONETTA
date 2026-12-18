import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { api } from '../../frontend/monettaApi.js';

test('Repete a operação com o corpo original e a mesma família após perder a resposta',async t=>{
  const result={id:'42'};
  const requests=[];
  t.mock.method(globalThis,'fetch',async(path,options)=>{
    if(path.endsWith('/me'))return Response.json({id:'7',grupo_id:'8'});
    requests.push(options);
    if(requests.length===1)throw Error('Conexão interrompida');
    return Response.json(result);
  });
  await api('me');
  const body={chave:randomUUID(),valor:'5.00'};
  assert.deepEqual(await api('financeiro/liquidar','POST',body),result);
  assert.equal(requests.length,2);
  for(const request of requests){
    assert.equal(request.body,JSON.stringify(body));
    assert.equal(request.headers['X-Monetta-Operation-Scope'],'7:8');
  }
});

test('Em caso de resultado incerto, bloqueia mudanças no pedido e permite consultar reenviando o original',async t=>{
  const body={chave:randomUUID(),valor:'5.00'};
  let requests=0;
  t.mock.method(globalThis,'fetch',async(path,options)=>{
    requests++;
    assert.equal(options.body,JSON.stringify(body));
    if(requests<3)return Response.json({message:'Erro temporário'},{status:503});
    return Response.json({id:'9'});
  });
  await assert.rejects(api('financeiro/liquidar','POST',body),{uncertain:true});
  await assert.rejects(api('financeiro/liquidar','POST',{...body,valor:'6.00'}),{uncertain:true});
  assert.equal(requests,2);
  assert.deepEqual(await api('financeiro/liquidar','POST',body),{id:'9'});
  assert.equal(requests,3);
});

