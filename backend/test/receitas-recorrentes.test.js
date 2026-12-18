import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {setup} from '../setup.js';
import {database,repository} from '../config.js';
import {appFor} from '../server.js';
import {processarRecorrencias} from '../financeiro.js';
import {calcularReceita} from '../receitas-recorrentes.js';
import {mes} from '../ciclos.js';

const route='financeiro/receitas-recorrentes';
const fixed={natureza_receita:'Financeira',tipo_calculo:'Fixo',regra_data:'fixo',dia_vencimento:31,
  deslocamento:0,ajuste_data:'manter',valor:'7500.00',periodicidade:1};

test('Datas e memória de receitas usam o calendário civil e as regras da competência',()=>{
  const calculate=(rule,month,calendar=[])=>calcularReceita({...fixed,...rule},month,calendar);
  assert.equal(calculate({},'2028-02').vencimento,'2028-02-29');
  assert.equal(calculate({regra_data:'dia_util',dia_vencimento:5,deslocamento:1},'2027-01').vencimento,'2027-02-05');
  assert.equal(calculate({regra_data:'ultimo_util'},'2027-01').vencimento,'2027-01-29');
  assert.equal(calculate({regra_data:'ultimo_dia'},'2027-01').vencimento,'2027-01-31');
  assert.equal(calculate({ajuste_data:'antecipar'},'2027-01').vencimento,'2027-01-29');
  assert.equal(calculate({ajuste_data:'postergar'},'2027-01').vencimento,'2027-02-01');
  assert.equal(calculate({regra_data:'ultimo_util',sabado_pagamento:true},'2027-01').vencimento,'2027-01-30');
  const entries=[
    {data:'2027-03-01',tipo:'Nacional',descricao:'Feriado nacional de teste'},
    {data:'2027-03-01',tipo:'Não trabalhado',descricao:'Coincidência'},
    {data:'2027-03-02',tipo:'Estadual',uf:'SP',descricao:'Feriado estadual de teste'},
    {data:'2027-03-03',tipo:'Municipal',uf:'SP',municipio:'campinas',descricao:'Feriado municipal de teste'},
    {data:'2027-03-04',tipo:'Não trabalhado',descricao:'Folga'},
    {data:'2027-03-06',tipo:'Nacional',descricao:'Feriado no sábado'},
  ];
  const rule={tipo_calculo:'Dia útil',regra_data:'primeiro_util',valor:'45.00',uf:'SP',municipio:'campinas',
    descontar_feriados:true,descontar_folgas:true};
  const result=calculate(rule,'2027-03',entries);
  assert.equal(result.vencimento,'2027-03-05');
  assert.deepEqual([result.memoria.dias_mes,result.memoria.finais_de_semana,result.memoria.feriados.length,result.memoria.folgas.length,
    result.memoria.dias_considerados,result.valor],[31,8,3,1,19,'855.00']);
  assert.equal(calculate({...rule,dias_manuais:0},'2027-03',entries).valor,'0.00');
  assert.equal(calculate({...rule,descontar_feriados:false,descontar_folgas:false},'2027-03',entries).valor,'1035.00');
  assert.equal(calculate({...rule,municipio:'santos'},'2027-03',entries).memoria.dias_considerados,20);
});

test('Receitas recorrentes pela API e pelo PostgreSQL',async t=>{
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
    const [actor]=await q("INSERT INTO usuarios(login,nome,hash,trocar_senha) SELECT $1,$2,hash,false FROM usuarios WHERE login='ADMIN' RETURNING id",[login,role]);
    await q('INSERT INTO usuarios_grupos VALUES($1,$2,$3,true) RETURNING usuario_id',[actor.id,group,role]);
    let cookie='';
    async function api(path,method='GET',body,status=200){
      const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/v1/'+path,{
        method,headers:{origin:process.env.WEB_ORIGIN,cookie,'content-type':'application/json'},body:body&&JSON.stringify(body),
      });
      const data=await response.json();
      assert.equal(response.status,status,method+' '+path+' '+JSON.stringify(data).slice(0,300));
      cookie=response.headers.get('set-cookie')?.split(';')[0]??cookie;
      return data;
    }
    await api('login','POST',{login,senha:process.env.ADMIN_PASSWORD});
    return api;
  }
  const [group]=await q("INSERT INTO grupos_financeiros(nome) VALUES('Família de receitas recorrentes') RETURNING id");
  const [anotherGroup]=await q("INSERT INTO grupos_financeiros(nome) VALUES('Outra família de receitas recorrentes') RETURNING id");
  const admin=await login('Administrador',group.id),operator=await login('Financeiro',group.id),reader=await login('Consulta',group.id);
  const other=await login('Administrador',anotherGroup.id);
  const catalog=(name)=>admin('cadastros/'+name+'/opcoes');
  const benefitKind=await admin('cadastros/tipos_conta','POST',{nome:'Vale-alimentação',beneficio:true,imediata:true});
  const ordinaryKind=(await catalog('tipos_conta')).find(row=>!row.beneficio);
  const accountBase={titular:'Família',data_inicial:'2020-01-01',projetar:true};
  const account=await admin('cadastros/contas_financeiras','POST',{...accountBase,nome:'Corrente',tipo_id:ordinaryKind.id,saldo_inicial:'1000.00',chave:randomUUID()});
  const otherAccount=await admin('cadastros/contas_financeiras','POST',{...accountBase,nome:'Poupança',tipo_id:ordinaryKind.id,chave:randomUUID()});
  const benefit=await admin('cadastros/contas_financeiras','POST',{...accountBase,nome:'Benefícios',tipo_id:benefitKind.id,chave:randomUUID()});
  const method=(await catalog('tipos_pagamento')).find(row=>row.ativo&&row.imediato&&!row.exige_cartao);
  const categories=await catalog('categorias');
  const incomeCategory=categories.find(row=>row.ativo&&row.natureza==='Receita');
  const expenseCategory=categories.find(row=>row.ativo&&row.natureza==='Despesa');
  const payer=await admin('cadastros/contrapartes','POST',{nome:'Empregador',papel:'Pagador',categoria_id:incomeCategory.id});
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date()),current=today.slice(0,7);
  const at=n=>mes(current,n);
  const defaults={...fixed,descricao:'Salário',contraparte_id:payer.id,conta_id:account.id,pagamento_id:method.id,
    categoria_id:incomeCategory.id,inicio:at(1),fim:at(12)};
  const prefix='receita_recorrencia_';
  const preview=(name,body,api=admin,status=200)=>api(route+'/previa','POST',{tipo:prefix+name,...body},status);
  const send=(name,body,plan,api=admin,status=200)=>api('financeiro/'+prefix+name,'POST',
    {...body,assinatura:plan?.assinatura,chave:body.chave??randomUUID()},status);
  const command=(name,body,status=200)=>admin('financeiro/'+name,'POST',{...body,chave:randomUUID()},status);
  const series=id=>admin(route+'/'+id);
  const rows=id=>admin(route+'/'+id+'/lancamentos');
  const indicators=(id)=>admin(route+'/indicadores'+(id?'?conta='+id:''));
  async function add(input){
    const body={...defaults,...input};
    return send('incluir',body,await preview('incluir',body));
  }
  async function change(id,action,competency,extra={}){
    const input={id,acao:action,competencia:competency,versao:(await series(id)).versao,...extra};
    return send('situacao',input,await preview('situacao',input));
  }
  async function edit(id,row,changes={}){
    const record=await series(id);
    const input={...(row?.regra??record.vigencias[0]),id,versao:record.versao,
      ...(row?{documento_id:row.id,versao_documento:row.versao}:{}),...changes};
    const plan=await preview('alterar',input);
    await send('alterar',input,plan);
    return plan;
  }

  await t.test('Gera série mensal e anual; pedidos concorrentes mantêm uma ocorrência por competência',async()=>{
    const input={...defaults,deslocamento:1,regra_data:'dia_util',dia_vencimento:5,chave:randomUUID()};
    const plan=await preview('incluir',input);
    assert.equal(plan.incluidos,12);
    assert.equal(plan.total_novo,'90000.00');
    const [first,second]=await Promise.all([send('incluir',input,plan),send('incluir',input,plan)]);
    assert.equal(first.id,second.id);
    const generated=await rows(first.id);
    assert.equal(generated[0].competencia,at(1)+'-01');
    assert.equal(generated[0].vencimento.slice(0,7),at(2));
    assert.equal((await admin('financeiro/parcelas')).find(row=>row.documento_id===generated[0].id).origem,'Recorrente');
    assert.equal((await series(first.id)).proximo_valor,'7500.00');
    assert.equal((await admin('financeiro/extrato')).saldo_livre,'1000.00');
    const annual=await add({descricao:'13º salário',periodicidade:12,fim:at(25)});
    assert.deepEqual((await rows(annual.id)).map(row=>row.competencia),[1,13,25].map(n=>at(n)+'-01'));
    const summary=await indicators(account.id);
    assert.equal(summary.meses[2].receitas,'7500.00');
    assert.equal(summary.meses[2].saldo_projetado,'16000.00');
  });

  await t.test('Mantém calendário por família, memória persistida e exceção de zero dias',async()=>{
    const data=Array.from({length:7},(_,i)=>at(1)+'-0'+(i+1)).find(date=>{
      const weekday=new Date(date+'T00:00:00Z').getUTCDay();
      return weekday>=1&&weekday<=5;
    });
    await admin(route+'/calendario','POST',{data,descricao:'Feriado cadastrado',tipo:'Municipal',uf:'SP',municipio:'Campinas'});
    assert.equal((await other(route+'/calendario')).length,0);
    await reader(route+'/calendario','POST',{data,descricao:'Folga',tipo:'Não trabalhado'},403);
    const result=await add({descricao:'VA diário',natureza_receita:'Benefício',conta_id:benefit.id,valor:'45.00',
      tipo_calculo:'Dia útil',uf:'SP',municipio:'campinas',fim:at(2)});
    const before=await rows(result.id);
    assert.equal(before[0].memoria.valor_unitario,'45.00');
    const record=(await admin(route+'/calendario'))[0];
    await operator(route+'/calendario/'+record.id,'PUT',{...record,descricao:'Feriado corrigido'});
    assert.deepEqual((await rows(result.id))[0].memoria,before[0].memoria);
    const plan=await edit(result.id,before[0],{alcance:'individual',dias_manuais:0});
    assert.equal(plan.memoria_nova.valor_previsto,'0.00');
    const after=await rows(result.id);
    assert.deepEqual(after.map(r=>r.excecao),[true,false]);
    assert.equal(after[0].situacao,'Sem crédito');
    assert.equal(after[1].valor,before[1].valor);
    assert.equal(after[0].memoria.feriados[0].descricao,'Feriado cadastrado');
    await edit(result.id,after[0],{alcance:'individual',dias_manuais:0,recalcular:true});
    assert.equal((await rows(result.id))[0].memoria.feriados[0].descricao,'Feriado corrigido');
  });

  await t.test('Aplica escopos e reajustes sucessivos com proteção de baixas e exceções',async()=>{
    const result=await add({descricao:'Receita alterável',valor:'100.00',fim:at(6)});
    let occurrences=await rows(result.id);
    const first=occurrences[0];
    const receipt=await command('liquidar',{parcela_id:first.parcela_id,valor:'125.00',confirmar_integral:true,
      data:today,conta_id:otherAccount.id});
    assert.equal(receipt.valor_previsto,'100.00');
    assert.equal(receipt.valor_recebido,'125.00');
    await edit(result.id,occurrences[2],{alcance:'individual',valor:'140.00'});
    await edit(result.id,occurrences[1],{alcance:'a_partir',valor:'110.00'});
    occurrences=await rows(result.id);
    assert.deepEqual(occurrences.map(r=>r.valor),['100.00','110.00','140.00','110.00','110.00','110.00']);
    assert.equal(occurrences[0].diferenca,'25.00');
    assert.equal(occurrences[0].contas_recebimento,otherAccount.nome);
    assert.equal(occurrences[0].data_recebimento,today);
    await edit(result.id,occurrences[3],{alcance:'proximos',reajuste:'10'});
    occurrences=await rows(result.id);
    await edit(result.id,occurrences[1],{alcance:'serie',vigencia:at(2),valor:'115.00'});
    assert.deepEqual((await rows(result.id)).map(r=>r.valor),['100.00','115.00','140.00','115.00','121.00','121.00']);
    assert.equal((await admin(route+'/'+result.id+'/historico')).filter(e=>e.operacao===prefix+'alterar').length,4);
    await command('estornar',{liquidacao_id:receipt.id,data:today,justificativa:'Correção do crédito'});
    assert.equal((await rows(result.id))[0].pendente,'100.00');
    await command('liquidar',{parcela_id:first.parcela_id,valor:'50.00',data:today});
    assert.equal((await rows(result.id))[0].situacao,'Parcialmente recebida');
    await command('liquidar',{parcela_id:first.parcela_id,valor:'40.00',data:today,confirmar_integral:true});
    assert.equal((await rows(result.id))[0].diferenca,'-10.00');
  });

  await t.test('Geração automática, suspensão, reativação, prorrogação, encerramento e cancelamento',async()=>{
    const open=await add({descricao:'Sem término',inicio:at(0),sem_termino:true});
    assert.equal((await rows(open.id)).length,12);
    await Promise.all([processarRecorrencias(db,at(1)),processarRecorrencias(db,at(1))]);
    assert.equal((await rows(open.id)).length,13);
    const result=await add({descricao:'Ciclo de vida',valor:'200.00',fim:at(4)});
    let occurrences=await rows(result.id);
    await command('cancelar',{parcela_id:occurrences[1].parcela_id,justificativa:'Cancelamento individual'});
    await change(result.id,'suspender',at(1),{retomada:at(4),cancelar_pendentes:true});
    assert.deepEqual((await rows(result.id)).map(r=>r.situacao),['Cancelada','Cancelada','Cancelada','Pendente']);
    await change(result.id,'reativar',at(1),{suspensao:at(1)});
    assert.deepEqual((await rows(result.id)).map(r=>r.situacao),['Pendente','Cancelada','Pendente','Pendente']);
    await change(result.id,'prorrogar',at(5));
    assert.equal((await rows(result.id)).length,5);
    await change(result.id,'encerrar',at(5),{cancelar_pendentes:true});
    occurrences=await rows(result.id);
    assert.equal(occurrences.at(-1).situacao,'Cancelada');
    await change(open.id,'cancelar',at(0),{cancelar_pendentes:true});
    assert.equal((await series(open.id)).situacao,'Cancelada');
  });

  await t.test('Credita e utiliza o benefício, separa saldos e projeções e restringe vínculos',async()=>{
    const before=await admin('financeiro/extrato');
    const input={...defaults,natureza_receita:'Benefício',inicio:current,fim:current,valor:'990.00'};
    await preview('incluir',input,admin,400);
    const result=await add({...input,conta_id:benefit.id,descricao:'Vale-alimentação'});
    const [row]=await rows(result.id);
    assert.equal((await admin('financeiro/extrato')).saldo_beneficios,'0.00');
    const forecast=await indicators(benefit.id);
    assert.equal(forecast.beneficios,'990.00');
    assert.equal(forecast.meses[0].fluxo_beneficio,'990.00');
    assert.equal(forecast.meses[0].saldo_projetado,'990.00');
    await command('liquidar',{parcela_id:row.parcela_id,conta_id:account.id,valor:'990.00',data:today},400);
    await command('liquidar',{parcela_id:row.parcela_id,conta_id:benefit.id,valor:'990.00',data:today});
    await command('comprar_vista',{descricao:'Supermercado',conta_id:benefit.id,valor:'250.00',data:today,pagamento_id:method.id,
      categoria_id:expenseCategory.id});
    const balances=await admin('financeiro/extrato');
    assert.equal(balances.saldo_beneficios,'740.00');
    assert.equal(balances.saldo_livre,before.saldo_livre);
    assert.equal((await indicators(benefit.id)).beneficios_utilizados,'250.00');
    await command('transferir',{origem:benefit.id,destino:account.id,data:today,descricao:'Movimento inválido',valor:'1.00'},400);
    await admin('cadastros/cartoes_credito','POST',{nome:'Cartão inválido',titular:'Família',final:'0010',fechamento:10,vencimento:20,
      limite:'10.00',conta_id:benefit.id},400);
  });

  await t.test('Altera início e fim, estende a série mensal e protege baixas e cancelamentos individuais',async()=>{
    const result=await add({descricao:'Período do benefício',valor:'990.00',fim:at(1)});
    const [first]=await rows(result.id);
    await command('liquidar',{parcela_id:first.parcela_id,valor:'990.00',data:today});
    async function setPeriod(bounds){
      const body={id:result.id,acao:'alterar_periodo',versao:(await series(result.id)).versao,...bounds};
      const plan=await preview('situacao',body);
      await send('situacao',body,plan);
      return plan;
    }
    await preview('situacao',{id:result.id,acao:'alterar_periodo',inicio:at(1),fim:at(12)},reader,403);
    await preview('situacao',{id:result.id,acao:'alterar_periodo',inicio:at(2),fim:at(1)},admin,400);
    const extended=await setPeriod({inicio:at(1),fim:at(12)});
    assert.equal(extended.incluidos,11);
    assert.deepEqual(extended.periodo_novo,{inicio:at(1),fim:at(12)});
    const occurrences=await rows(result.id);
    assert.equal(occurrences.length,12);
    assert.equal(occurrences[0].id,first.id);
    assert.equal(occurrences[0].situacao,'Recebida');
    await edit(result.id,occurrences[3],{alcance:'individual',valor:'1000.00'});
    await command('cancelar',{parcela_id:occurrences[4].parcela_id,justificativa:'Cancelamento manual'});
    const shorter=await setPeriod({inicio:at(2),fim:at(3)});
    assert.equal(shorter.cancelados,7);
    assert.equal(shorter.excecoes,1);
    assert.deepEqual((await rows(result.id)).slice(0,6).map(r=>r.situacao),
      ['Recebida','Pendente','Pendente','Pendente','Cancelada','Cancelada']);
    const open=await setPeriod({inicio:at(0),sem_termino:true});
    assert.equal(open.incluidos,1);
    assert.equal(open.impacto.find(r=>r.competencia===at(6)).acao,'Reabrir');
    const reopened=await rows(result.id);
    assert.equal(reopened[0].competencia,at(0)+'-01');
    assert.equal(reopened[4].valor,'1000.00');
    assert.equal(reopened[5].situacao,'Cancelada');
    assert.equal(reopened[6].id,occurrences[5].id);
    assert.equal(reopened[6].situacao,'Pendente');
    assert.equal((await series(result.id)).fim,null);
    assert.equal((await admin(route+'/'+result.id+'/historico')).filter(e=>e.detalhes.acao==='alterar_periodo').length,3);
  });

  await t.test('Aplica autorização, exclusão administrativa e rollback integral',async()=>{
    const result=await add({descricao:'Série a validar',inicio:at(1),fim:at(2)});
    const record=await series(result.id);
    await reader(route+'/'+result.id);
    await other(route+'/'+result.id,'GET',undefined,404);
    await preview('incluir',defaults,reader,403);
    await operator(route+'/'+result.id,'DELETE',{versao:record.versao},403);
    const before=await rows(result.id);
    const input={...record.vigencias[0],id:record.id,versao:record.versao,vigencia:at(1),descricao:'Bloquear teste de lote'};
    const plan=await preview('alterar',input);
    assert.equal(plan.alterados,2);
    await q(`ALTER TABLE lancamentos_financeiros ADD CONSTRAINT receitas_teste_rollback
      CHECK(descricao<>'Bloquear teste de lote' OR id<>${before[1].id}) NOT VALID`);
    try{
      // O erro na aplicação reverte a vigência e quaisquer documentos alterados no comando.
      await send('alterar',input,plan,admin,500);
    }finally{
      await q('ALTER TABLE lancamentos_financeiros DROP CONSTRAINT receitas_teste_rollback');
    }
    assert.deepEqual(await rows(result.id),before);
    assert.equal((await series(result.id)).versao,record.versao);
    await admin(route+'/'+result.id,'DELETE',{versao:record.versao});
    await admin('financeiro/documentos/'+before[0].id,'GET',undefined,404);
  });
});
