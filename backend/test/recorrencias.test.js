import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {setup} from '../setup.js';
import {database,repository} from '../config.js';
import {appFor} from '../server.js';
import {processarRecorrencias} from '../financeiro.js';
import {mes} from '../ciclos.js';
import {centavos} from '../valores.js';

const route='financeiro/recorrencias';
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
const month=value=>value.slice(0,7);

test('Despesas recorrentes em PostgreSQL e API HTTP',async t=>{
  process.env.ADMIN_PASSWORD='Teste-local-Monetta_test';
  process.env.RECORRENCIAS_JANELA_MESES='12';
  await setup('Monetta_test');
  const db=database('Monetta_test'),q=repository(db);
  t.after(()=>db.close());
  const server=appFor(db).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));

  async function login(role,group){
    const login=randomUUID().toUpperCase();
    const [u]=await q("INSERT INTO usuarios(login,nome,hash,trocar_senha) SELECT $1,$2,hash,false FROM usuarios WHERE login='ADMIN' RETURNING id",[login,role]);
    await q('INSERT INTO usuarios_grupos VALUES($1,$2,$3,true) RETURNING usuario_id',[u.id,group,role]);
    let cookie='';
    async function api(path,method='GET',body,status=200){
      const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/v1/'+path,{
        method,headers:{origin:process.env.WEB_ORIGIN,cookie,'content-type':'application/json'},body:body&&JSON.stringify(body),
      });
      const data=await r.json();
      assert.equal(r.status,status,`${method} ${path}: ${data.message??JSON.stringify(data)}`);
      cookie=r.headers.get('set-cookie')?.split(';')[0]??cookie;
      return data;
    }
    await api('login','POST',{login,senha:process.env.ADMIN_PASSWORD});
    return api;
  }

  const [group]=await q("INSERT INTO grupos_financeiros(nome) VALUES('Teste de recorrências') RETURNING id");
  const [otherGroup]=await q("INSERT INTO grupos_financeiros(nome) VALUES('Outra família de recorrências') RETURNING id");
  const admin=await login('Administrador',group.id);
  const reader=await login('Consulta',group.id);
  const operator=await login('Financeiro',group.id);
  const other=await login('Administrador',otherGroup.id);
  const accountKinds=await admin('cadastros/tipos_conta/opcoes');
  const account=await admin('cadastros/contas_financeiras','POST',{
    nome:'Conta recorrências',titular:'Teste',tipo_id:accountKinds[0].id,data_inicial:'2020-01-01',saldo_inicial:'10000.00',chave:randomUUID(),projetar:true,
  });
  const methods=await admin('cadastros/tipos_pagamento/opcoes');
  const categories=await admin('cadastros/categorias/opcoes');
  const method=methods.find(r=>r.ativo&&!r.exige_cartao);
  const credit=methods.find(r=>r.ativo&&r.exige_cartao);
  const category=categories.find(r=>r.ativo&&r.natureza==='Despesa');
  const incomeCategory=categories.find(r=>r.ativo&&r.natureza==='Receita');
  const party=await admin('cadastros/contrapartes','POST',{nome:'Credor de recorrências',papel:'Credor',categoria_id:category.id});
  const thisMonth=month(today()),start=mes(thisMonth,1);
  const at=offset=>mes(start,offset);
  const defaultInput={descricao:'Mensalidade escolar',valor:'850.00',dia_vencimento:31,periodicidade:1,
    categoria_id:category.id,conta_id:account.id,pagamento_id:method.id,contraparte_id:party.id,
    inicio:start,fim:at(11)};
  const get=id=>admin(route+'/'+id);
  const rows=id=>admin(route+'/'+id+'/lancamentos');
  const preview=(tipo,body,api=admin,status=200)=>api(route+'/previa','POST',{tipo,...body},status);
  const post=(tipo,body,previewData,api=admin,status=200)=>api('financeiro/'+tipo,'POST',{
    ...body,assinatura:previewData?.assinatura,chave:body.chave??randomUUID(),
  },status);
  async function add(input,api=admin){
    const body={...defaultInput,...input};
    const plan=await preview('recorrencia_incluir',body,api);
    return post('recorrencia_incluir',body,plan,api);
  }
  async function editInput(id,row,override){
    const series=await get(id),rule=series.vigencias.findLast(item=>item.vigencia<=month(row.competencia));
    return {...rule,...row,id,documento_id:row.id,versao:series.versao,versao_documento:row.versao,...override};
  }
  async function alter(body,status=200){
    const plan=await preview('recorrencia_alterar',body);
    const result=await post('recorrencia_alterar',body,plan,admin,status);
    return {plan,result};
  }
  async function change(id,acao,competencia,extra={}){
    const input={id,acao,competencia,versao:(await get(id)).versao,...extra};
    const plan=await preview('recorrencia_situacao',input);
    return post('recorrencia_situacao',input,plan);
  }
  const command=(type,body)=>admin('financeiro/'+type,'POST',{...body,chave:randomUUID()});
  const pay=(row,value)=>command('liquidar',{parcela_id:row.parcela_id,valor:value,data:today()});
  const indicator=()=>admin(route+'/indicadores');
  let id;

  await t.test('Gera 12 competências, limita o dia 31 e mantém origem e idempotência',async()=>{
    const leapYear=Number(thisMonth.slice(0,4))+4-Number(thisMonth.slice(0,4))%4;
    const leap=leapYear%100===0&&leapYear%400!==0?leapYear+4:leapYear;
    const input={...defaultInput,inicio:leap+'-01',fim:leap+'-12',chave:randomUUID()};
    const plan=await preview('recorrencia_incluir',input);
    assert.equal(plan.incluidos,12);
    assert.equal(plan.total_novo,'10200.00');
    assert.equal(plan.primeiro_vencimento,leap+'-01-31');
    assert.equal(plan.ultimo_vencimento,leap+'-12-31');
    const results=await Promise.all([post('recorrencia_incluir',input,plan),post('recorrencia_incluir',input,plan)]);
    assert.equal(results[0].id,results[1].id);
    id=results[0].id;
    const generated=await rows(id);
    assert.deepEqual(generated.slice(0,4).map(r=>r.vencimento),['01-31','02-29','03-31','04-30'].map(date=>leap+'-'+date));
    assert.ok(generated.every(r=>r.situacao==='Pendente'&&r.dia_vencimento===31));
    const expenses=await admin('financeiro/despesas');
    assert.equal(expenses.filter(r=>r.recorrencia_id===id&&r.origem==='Recorrente').length,12);
    assert.equal((await admin('financeiro/documentos/'+generated[0].id)).recorrencia_id,id);
    await admin('financeiro/alterar_documento','POST',{id:generated[0].id,versao:generated[0].versao,chave:randomUUID(),descricao:'Atalho'},409);
  });

  await t.test('Aplica os três alcances e protege baixas, cancelamentos e exceções',async()=>{
    let generated=await rows(id);
    await pay(generated[0],'850.00');
    await pay(generated[1],'100.00');
    await pay(generated[6],'850.00');
    await command('cancelar',{parcela_id:generated[5].parcela_id,justificativa:'Cancelamento individual'});
    const {plan:individual}=await alter(await editInput(id,generated[7],{alcance:'individual',valor:'875.00'}));
    assert.equal(individual.alterados,1);
    generated=await rows(id);
    assert.equal(generated[7].excecao,true);
    assert.equal((await get(id)).vigencias[0].valor,'850.00');
    const {plan:series}=await alter(await editInput(id,generated[4],{alcance:'a_partir',valor:'920.00'}));
    assert.equal(series.excecoes,1);
    generated=await rows(id);
    assert.deepEqual(generated.map(r=>r.valor),['850','850','850','850','920','850','850','875','920','920','920','920'].map(n=>n+'.00'));
    assert.equal(generated[0].situacao,'Paga');
    assert.equal(generated[1].situacao,'Parcialmente paga');
    assert.equal(generated[5].situacao,'Cancelada');
    assert.equal(generated[6].situacao,'Paga');
    await alter(await editInput(id,generated[8],{alcance:'proximos',valor:'960.00'}));
    generated=await rows(id);
    assert.deepEqual(generated.slice(8).map(r=>r.valor),['920.00','960.00','960.00','960.00']);
    const {plan:override}=await alter(await editInput(id,generated[4],{alcance:'a_partir',valor:'930.00',substituir_excecoes:true}));
    assert.equal(override.excecoes,1);
    generated=await rows(id);
    assert.equal(generated[7].valor,'930.00');
    assert.equal(generated[7].excecao,false);
    assert.equal(generated[9].valor,'960.00');
    assert.deepEqual((await get(id)).vigencias.map(r=>r.valor),['850.00','930.00','960.00']);
    const audit=await admin(route+'/'+id+'/historico');
    assert.ok(audit.some(a=>a.operacao==='recorrencia_alterar'&&a.detalhes.valor_anterior==='920.00'&&a.detalhes.valor_novo==='960.00'));
  });

  await t.test('Mantém janela aberta, preserva o calendário da suspensão e prorroga sem duplicar',async()=>{
    const open=await add({descricao:'Internet',sem_termino:true,inicio:start});
    assert.equal(open.incluidos,12);
    assert.equal(open.projecao_anual,'10200.00');
    const original=await rows(open.id);
    await alter(await editInput(open.id,original[3],{alcance:'individual',valor:'900.00'}));
    await change(open.id,'suspender',at(1),{cancelar_pendentes:true});
    assert.equal((await rows(open.id)).filter(r=>r.situacao==='Cancelada').length,11);
    await change(open.id,'reativar',at(3),{suspensao:at(1)});
    let generated=await rows(open.id);
    assert.deepEqual(generated.slice(0,4).map(r=>r.situacao),['Pendente','Cancelada','Cancelada','Pendente']);
    assert.equal(generated[3].id,original[3].id);
    assert.equal(generated[3].valor,'900.00');
    assert.equal(generated[3].excecao,true);
    await Promise.all([processarRecorrencias(db,at(2)),processarRecorrencias(db,at(2))]);
    generated=await rows(open.id);
    assert.equal(generated.length,14);
    assert.equal(new Set(generated.map(r=>r.competencia)).size,14);
    await change(open.id,'encerrar',at(4),{cancelar_pendentes:true});
    await processarRecorrencias(db,at(5));
    assert.equal((await rows(open.id)).length,14);
    assert.equal((await get(open.id)).motivo_interrupcao,'Encerrada');

    const finite=await add({descricao:'Seguro trimestral',periodicidade:3,fim:at(8)});
    assert.equal(finite.incluidos,3);
    assert.equal((await change(finite.id,'prorrogar',at(14))).incluidos,2);
    const cancellation=await change(finite.id,'cancelar',at(9),{cancelar_pendentes:false});
    assert.equal(cancellation.cancelados,0);
    assert.equal(cancellation.preservados,5);
    assert.equal((await get(finite.id)).motivo_interrupcao,'Cancelada');
    assert.equal((await rows(finite.id)).length,5);

    const endLater=await add({descricao:'Acordo com encerramento programado',sem_termino:true});
    assert.equal((await change(endLater.id,'encerrar',at(15))).incluidos,3);
    assert.equal((await rows(endLater.id)).at(-1).competencia,at(14)+'-01');
  });

  await t.test('Usa as faturas, projeta caixa uma vez e reverte falhas de edição em lote',async()=>{
    const card=await admin('cadastros/cartoes_credito','POST',{
      nome:'Cartão recorrências',titular:'Teste',final:'1256',fechamento:25,vencimento:5,limite:'100.00',conta_id:account.id,
    });
    const before=await indicator();
    const sub=await add({descricao:'Assinatura cartão',pagamento_id:credit.id,cartao_id:card.id,valor:'30.00',dia_vencimento:10,fim:at(10)});
    assert.equal(sub.incluidos,11);
    const generated=await rows(sub.id);
    assert.equal(new Set(generated.map(r=>r.fatura_id)).size,11);
    assert.equal(generated[0].ocorrencia,at(0)+'-10');
    assert.equal(generated[0].vencimento,at(1)+'-05');
    const panel=await admin('cartoes/'+card.id+'/painel');
    assert.equal(centavos(panel.utilizado),0n);
    assert.equal(panel.parcelado,'0.00');
    assert.equal(panel.faturas[0].total,'30.00');
    const summary=await indicator();
    assert.equal(centavos(summary.projecao_recorrente)-centavos(before.projecao_recorrente),33000n);
    assert.equal(centavos(summary.fluxo_liquido,true)-centavos(before.fluxo_liquido,true),-30000n);
    assert.equal(summary.comprometimento,null);
    await command('lancar',{natureza:'Receita',descricao:'Renda do mês',valor:'2000.00',conta_id:account.id,pagamento_id:method.id,
      ocorrencia:today(),competencia:today(),vencimento:today(),rateios:[{categoria_id:incomeCategory.id,valor:'2000.00'}]});
    assert.equal((await indicator()).comprometimento,'0.0');
    await command('estado_fatura',{fatura_id:generated[0].fatura_id,estado:'Fechada',total_conferido:'30.00',descricao:'Conferida'});
    await command('pagar_fatura',{fatura_id:generated[1].fatura_id,valor:'10.00',data:today()});
    await command('pagar_fatura',{fatura_id:generated[2].fatura_id,valor:'10.00',data:today()});
    const rollbackSeries=await add({descricao:'Rollback em lote',inicio:at(2),fim:at(3),valor:'10.00',dia_vencimento:10});
    const rollbackRows=await rows(rollbackSeries.id),rollbackRule=(await get(rollbackSeries.id)).vigencias[0];
    const rollbackCard=await admin('cadastros/cartoes_credito','POST',{
      nome:'Cartão rollback',titular:'Teste',final:'5621',fechamento:25,vencimento:5,limite:'100.00',conta_id:account.id,
    });
    const blocker=await add({descricao:'Fatura com pagamento',inicio:at(3),fim:at(3),valor:'15.00',
      dia_vencimento:10,pagamento_id:credit.id,cartao_id:rollbackCard.id});
    await command('pagar_fatura',{fatura_id:(await rows(blocker.id))[0].fatura_id,valor:'5.00',data:today()});
    // A primeira cobrança teria uma fatura nova. A segunda encontra uma fatura já paga em parte.
    const {plan}=await alter({...rollbackRule,id:rollbackSeries.id,versao:(await get(rollbackSeries.id)).versao,vigencia:at(2),
      pagamento_id:credit.id,cartao_id:rollbackCard.id},409);
    assert.equal(plan.alterados,2);
    assert.deepEqual(await rows(rollbackSeries.id),rollbackRows);
    assert.equal((await get(rollbackSeries.id)).vigencias[0].cartao_id,null);
    assert.equal((await admin('cartoes/'+rollbackCard.id+'/painel')).faturas.length,1);
    await change(sub.id,'suspender',at(0),{retomada:at(3),cancelar_pendentes:true});
    const afterPause=await rows(sub.id);
    assert.equal(afterPause[0].situacao,'Pendente');
    assert.equal(afterPause[1].situacao,'Parcialmente paga');
    assert.equal(afterPause[2].situacao,'Parcialmente paga');
    await change(sub.id,'suspender',at(4),{retomada:at(5),cancelar_pendentes:true});
    assert.equal((await rows(sub.id))[4].situacao,'Cancelada');
    assert.equal((await admin('cartoes/'+card.id+'/painel')).faturas[4].total,'0.00');
  });

  await t.test('Respeita consulta, perfis, família e integridade de exclusão física',async()=>{
    assert.ok((await reader(route)).some(series=>series.id===id));
    await preview('recorrencia_incluir',defaultInput,reader,403);
    await post('recorrencia_incluir',defaultInput,null,reader,403);
    await other(route+'/'+id,'GET',undefined,404);
    await admin(route+'/'+id,'DELETE',{versao:(await get(id)).versao},409);
    const disposable=await add({descricao:'Pendente para exclusão',fim:start},operator);
    const disposableDoc=(await rows(disposable.id))[0];
    await operator(route+'/'+disposable.id,'DELETE',{versao:1},403);
    await admin(route+'/'+disposable.id,'DELETE',{versao:1});
    await admin(route+'/'+disposable.id,'GET',undefined,404);
    await admin('financeiro/documentos/'+disposableDoc.id,'GET',undefined,404);
    assert.equal((await q("SELECT 1 FROM auditoria WHERE grupo_id=$1 AND alvo=$2 AND operacao='recorrencia_excluir'",[group.id,disposable.id])).length,1);
  });
});
