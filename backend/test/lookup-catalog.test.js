import assert from 'node:assert/strict';
import test from 'node:test';
import {catalogRoutes} from '../cadastros.js';
import {mergeLookupRecords,lookupDefinition} from '../../frontend/ui/lookupRegistry.js';

const routes=new Map();
catalogRoutes(Object.fromEntries(['get','post','put','delete'].map(method=>[
  method,(path,handler)=>routes.set(method+':'+path,handler),
])),handler=>handler);

test('O lookup integra registros elegíveis e preserva o vínculo histórico',()=>{
  const current={id:'1',nome:'Histórico',ativo:true,natureza:'Despesa'};
  const updated={id:'1',nome:'Mudou',ativo:true,natureza:'Receita'};
  const valid={id:'2',nome:'Material',ativo:true,natureza:'Despesa'};
  const changes=new Map([[updated.id,updated],[valid.id,valid]]);
  const eligible=row=>row.ativo&&row.natureza==='Despesa';
  assert.deepEqual(mergeLookupRecords([current],changes,eligible,[current.id]),[current,valid]);
  assert.deepEqual(mergeLookupRecords([current],changes,eligible,[]),[valid]);
  assert.equal(lookupDefinition('constructor'),null);
  assert.equal(lookupDefinition('contas_financeiras').edit,undefined);
});

test('A consulta por ID usa o catálogo previsto e delimita a família',async()=>{
  const get=routes.get('get:/cadastros/:tipo/:id');
  const user={grupo_id:'101'};
  const q=async(sql,params)=>{
    assert.match(sql,/FROM categorias WHERE grupo_id=\$1 AND id=\$2/);
    assert.deepEqual(params,['101','15']);
    return [];
  };
  await assert.rejects(get({req:{params:{tipo:'categorias',id:'15'}},user,q}),{status:404});
  await assert.rejects(get({req:{params:{tipo:'desconhecido',id:'15'}},user,q}),{status:404});
});

test('A inclusão integrada verifica a permissão e a categoria equivalente na hierarquia',async()=>{
  const save=routes.get('post:/cadastros/:tipo');
  const user={grupo_id:'101',perfil:'Financeiro'};
  const req={params:{tipo:'categorias'},body:{nome:' material   de escritório ',natureza:'Despesa',cadastro_integrado:true}};
  await assert.rejects(save({req,user,q:async(sql)=>{
    assert.match(sql,/perfis_permissoes/);
    return [];
  }}),{status:403});
  let locked=false;
  await assert.rejects(save({req,user,q:async(sql,params)=>{
    if(sql.includes('perfis_permissoes'))return [{}];
    if(sql.includes('pg_advisory_xact_lock')){locked=true;return [];}
    assert.equal(locked,true);
    assert.match(sql,/FROM categorias WHERE grupo_id=\$1 AND natureza=\$2 AND superior_id IS NOT DISTINCT FROM \$3/);
    assert.deepEqual(params,['101','Despesa',null]);
    return [{id:'15',nome:'Material de Escritorio'}];
  }}),{status:409,categoriaEquivalente:'15'});
});
