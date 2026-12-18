import test from 'node:test';
import {testarFinanceiro} from './cenarios-financeiros.js';
import {testarCartoes} from './cenarios-cartoes.js';
import {testarManutencao} from './cenarios-manutencao.js';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {setup} from '../setup.js';
import {database,repository} from '../config.js';
import {appFor} from '../server.js';

test('Fundação em PostgreSQL isolado',async t=>{
  const name='Monetta_test';
  // A senha inicial da base de teste deve permanecer estável entre execuções.
  process.env.ADMIN_PASSWORD='Teste-local-'+name;
  await setup(name);
  await setup(name);
  const db=database(name), q=repository(db);
  t.after(()=>db.close());
  assert.equal((await q("SELECT id FROM usuarios WHERE login='ADMIN'")).length,1);
  const server=appFor(db).listen(0,'127.0.0.1');
  await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));
  const address='http://127.0.0.1:'+server.address().port+'/api/v1/';
  function client(){
    let cookie='';
    return async(path,method='GET',body,status=200,headers={})=>{
      const r=await fetch(address+path,{method,headers:{origin:process.env.WEB_ORIGIN,cookie,'content-type':'application/json',...headers},body:body&&JSON.stringify(body)});
      const data=await r.json();
      assert.ok((Array.isArray(status)?status:[status]).includes(r.status),`HTTP ${r.status}: ${data.message}`);
      if(r.headers.has('set-cookie')) cookie=r.headers.get('set-cookie').split(';')[0];
      return Array.isArray(status)?r.status:data;
    };
  }
  const id=randomUUID(), admin=client(), member=client();
  const [group]=await q("INSERT INTO grupos_financeiros(nome) VALUES('Família de teste') RETURNING id");
  const [u]=await q("INSERT INTO usuarios(login,nome,hash) SELECT $1,'Administrador teste',hash FROM usuarios WHERE login='ADMIN' RETURNING id",[id.toUpperCase()]);
  await q("INSERT INTO usuarios_grupos VALUES($1,$2,'Administrador',true) RETURNING perfil",[u.id,group.id]);
  await admin('login','POST',{login:id,senha:process.env.ADMIN_PASSWORD});
  await admin('membros','GET',undefined,403);
  await admin('senha','POST',{atual:process.env.ADMIN_PASSWORD,nova:id});
  const catalog=(t,method,body,status)=>admin('cadastros/'+t,method,body,status);
  for(const [table,total] of Object.entries({bancos:18,tipos_conta:15,tipos_pagamento:13,categorias:117})){
    assert.equal((await catalog(table)).total,total);
  }
  await q('SELECT popular_cadastros($1)',[group.id]);
  assert.equal((await catalog('categorias')).total,117);
  const tags=items=>'tags='+encodeURIComponent(JSON.stringify(items));
  const secondPage=(await catalog('categorias?pagina=2')).rows;
  const distant=secondPage[0];
  const byName={columnId:'nome',tipo:'S',operador:'=',valor:distant.nome};
  const byNature={columnId:'natureza',tipo:'S',operador:'=',valor:distant.natureza};
  const found=await catalog('categorias?situacao=ativo&ordem=desc&tamanho=50&'+tags([byName,byNature]));
  assert.ok(found.rows.some(row=>row.id===distant.id),'Pesquisa servidor alcança registros fora da primeira página');
  assert.ok(found.rows.every(row=>row.ativo&&row.natureza===distant.natureza));
  assert.equal((await catalog('categorias?situacao=inativo&'+tags([byName,byNature]))).total,0);
  const all=await catalog('categorias?integral=1&'+tags([byNature]));
  assert.ok(all.total>20);
  assert.equal(all.rows.length,all.total);
  assert.ok(all.rows.every(row=>row.natureza===distant.natureza&&row.grupo_id===group.id));
  await catalog('categorias?'+tags([{...byName,columnId:'campo_inexistente'}]),'GET',undefined,400);
  await catalog('categorias?'+tags([{...byName,operador:'contém'}]),'GET',undefined,400);
  const [kind]=await catalog('tipos_conta/opcoes');
  await admin('financeiro/transferir','POST',{chave:randomUUID()},412,{'X-Monetta-Operation-Scope':'0:0'});
  const opening={nome:'Conta de teste',titular:'Teste',tipo_id:kind.id,data_inicial:'2020-02-29',saldo_inicial:'-123.45',chave:randomUUID()};
  await catalog('contas_financeiras','POST',{...opening,data_inicial:'2021-02-29'},400);
  const account=await catalog('contas_financeiras','POST',opening);
  const accountTags=[
    {columnId:'titular',tipo:'S',operador:'=',valor:'teste'},
    {columnId:'saldo_inicial',tipo:'F',operador:'<',valor:'-100,00'},
    {columnId:'data_inicial',tipo:'D',operador:'=',valor:'29/02/2020'},
    {columnId:'tipo_id',tipo:'S',operador:'=',valor:kind.nome},
    {columnId:'consolidar',tipo:'S',operador:'=',valor:'sim'},
  ];
  const filteredAccounts=await catalog('contas_financeiras?'+tags(accountTags));
  assert.deepEqual(filteredAccounts.rows.map(row=>row.id),[account.id]);
  assert.equal((await catalog('contas_financeiras','POST',opening)).id,account.id);
  const [balance]=(await catalog('contas_financeiras')).rows;
  assert.equal(balance.saldo_atual,'-123.45');
  await catalog('contas_financeiras/'+account.id,'PUT',{versao:1,ativo:false});
  await catalog('contas_financeiras/'+account.id,'PUT',{versao:1,ativo:true},409);
  assert.equal((await catalog('contas_financeiras?situacao=inativo')).rows[0].saldo_inicial,'-123.45');
  const [foreign]=await q('SELECT id FROM tipos_conta WHERE grupo_id<>$1 LIMIT 1',[group.id]);
  await catalog('contas_financeiras','POST',{...opening,tipo_id:foreign.id,chave:randomUUID()},400);
  const parent=await catalog('categorias','POST',{nome:'Geral'});
  const child=await catalog('categorias','POST',{nome:'Detalhe',superior_id:parent.id});
  await catalog('categorias/'+parent.id,'PUT',{versao:1,superior_id:child.id},400);
  assert.equal((await catalog('categorias/'+child.id)).superior_id,parent.id);
  const integrated={nome:'Insúmos de escritório',natureza:'Despesa',cadastro_integrado:true};
  const created=await catalog('categorias','POST',integrated);
  const duplicate=await catalog('categorias','POST',{...integrated,nome:' INSUMOS  de escritorio '},409);
  assert.equal(duplicate.categoriaEquivalente,created.id);
  const scoped=await catalog('categorias','POST',{...integrated,superior_id:parent.id});
  assert.notEqual(scoped.id,created.id);
  const simultaneous=await Promise.all([
    catalog('categorias','POST',{...integrated,nome:'Inclusão simultânea'},[200,409]),
    catalog('categorias','POST',{...integrated,nome:'Inclusao  simultanea'},[200,409]),
  ]);
  assert.deepEqual(simultaneous.sort((a,b)=>a-b),[200,409]);
  for(const [table,extra] of Object.entries({tags:{},centros_custo:{},contrapartes:{},cartoes_credito:{titular:'Teste',final:'0023',fechamento:25,vencimento:5,limite:'1000.00'}})){
    const record=await catalog(table,'POST',{nome:'Teste',...extra});
    assert.equal(record.nome,'Teste');
  }
  await admin('tema','PUT',{tema:'dark'});
  await testarFinanceiro(admin,catalog,q,group.id);
  await testarCartoes(admin,catalog,q,group.id);
  const operador=client(), loginOperador=randomUUID();
  const [financeiro]=await q("INSERT INTO usuarios(login,nome,hash,trocar_senha) SELECT $1,'Operador teste',hash,false FROM usuarios WHERE login='ADMIN' RETURNING id",[loginOperador.toUpperCase()]);
  await q("INSERT INTO usuarios_grupos VALUES($1,$2,'Financeiro',true) RETURNING perfil",[financeiro.id,group.id]);
  await operador('login','POST',{login:loginOperador,senha:process.env.ADMIN_PASSWORD});
  await testarManutencao(admin,operador,catalog,q,group.id);
  assert.equal((await admin('me')).tema,'dark');
  await admin('membros','POST',{nome:'Membro',login:'m'+id,perfil:'Consulta',senha:id});
  const rows=await admin('membros');assert.equal(rows.length,3);
  const target=rows.find(r=>r.perfil==='Consulta');
  await member('login','POST',{login:'m'+id,senha:id});
  await member('senha','POST',{atual:id,nova:id+'!' });
  await member('membros','GET',undefined,403);
  await member('cadastros/bancos','GET');
  await member('financeiro/parcelas','GET');
  await member('financeiro/ajustar','POST',{chave:randomUUID()},403);
  await member('cadastros/bancos','POST',{nome:'Bloqueado'},403);
  await member('cadastros/categorias','POST',integrated,403);
  await member('cadastros/categorias/'+created.id,'PUT',{versao:created.versao,nome:'Outro nome'},403);
  const [other]=await q("SELECT grupo_id FROM usuarios_grupos JOIN usuarios ON id=usuario_id WHERE login='ADMIN'");
  await admin('grupo','PUT',{id:other.grupo_id},403);
  await admin('membros/'+target.id,'PUT',{ativo:false,perfil:'Consulta'});
  await member('me','GET',undefined,401);
  await q("INSERT INTO usuarios_grupos VALUES($1,$2,'Consulta',true) RETURNING perfil",[u.id,other.grupo_id]);
  await admin('grupo','PUT',{id:other.grupo_id});
  assert.equal((await admin('me')).grupo_id,other.grupo_id);
  await catalog('categorias/'+created.id,'GET',undefined,404);
  await admin('membros','GET',undefined,403);
  await admin('logout','POST');
  await admin('me','GET',undefined,401);
});
