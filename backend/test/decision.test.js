import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import test from 'node:test';
import {database,repository} from '../config.js';
import {appFor} from '../server.js';
import {setup} from '../setup.js';
import {comparar,premissas} from '../decision.js';
import {serie} from '../planejamento.js';
import {parcelar} from '../valores.js';

const hoje=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
const shift=(date,days)=>new Date(Date.parse(date+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);

test('Condições comerciais e centavos da decisão',()=>{
  const input={valor:'100.00',data:'2027-01-31',quantidade:3};
  assert.equal(premissas({...input,entrada:'10',taxa:'2.50'}).total,'106.75');
  assert.equal(premissas({...input,total_parcelado:'99',entrada:'1'}).total,'100.00');
  assert.equal(premissas({...input,desconto:'12.05'}).total,'87.95');
  assert.deepEqual(parcelar(10000n,3,input.data).map(row=>[row.valor,row.vencimento]),
    [['33.33','2027-01-31'],['33.33','2027-02-28'],['33.34','2027-03-31']]);
  assert.throws(()=>premissas({...input,total_parcelado:'98'}),{status:400});
});

test('Decision mantém as datas de pagamento e acrescenta apenas o excesso ao fim da projeção',()=>{
  const inicio='2027-01-03',fim='2027-02-01';
  const contas=[{id:'1',nome:'Conta',saldo:'1000.00',minimo:'0.00'},{id:null,nome:'Geral',saldo:'0.00',minimo:'0.00'}];
  const planos=[];
  const calendario=[{id:'plano-4',previsao_id:'4',data:'2027-01-20',ocorrencia:'2027-01-20',competencia:'2027-01-01',
    categoria_id:'3',conta_id:null,natureza:'Previsão',natureza_previsao:'Despesa',valor:'-400.00'}];
  const base={inicio,fim,contas,planos,calendario,antes:serie(contas,calendario,planos,inicio,fim,true)};
  const simulate=valor=>comparar(base,premissas({data:inicio,valor,conta_id:'1',categoria_id:'3'}),
    [{valor,vencimento:inicio}],null);
  const covered=simulate('300.00');
  assert.equal(covered.coberto_por_previsao,'300.00');
  assert.equal(covered.saldo_final_sem_previsoes,'1000.00');
  assert.equal(covered.saldo_final_base,'600.00');
  assert.equal(covered.saldo_final,'600.00');
  assert.equal(covered.dias[0].depois,'700.00');
  assert.equal(simulate('500.00').saldo_final,'500.00');
  assert.equal(calendario[0].valor,'-400.00');
});

test('Decision e objetivos financeiros',async t=>{
  process.env.ADMIN_PASSWORD='Teste-local-Monetta_test';
  await setup('Monetta_test');
  const db=database('Monetta_test'),q=repository(db);
  t.after(()=>db.close());
  const server=appFor(db).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  async function family(){
    const [group]=await q("INSERT INTO grupos_financeiros(nome) VALUES('Validação de títulos') RETURNING id");
    return group.id;
  }
  async function client(role,group){
    const login=randomUUID().toUpperCase();
    const [user]=await q("INSERT INTO usuarios(login,nome,hash,trocar_senha) SELECT $1,$2,hash,false FROM usuarios WHERE login='ADMIN' RETURNING id",[login,role]);
    await q('INSERT INTO usuarios_grupos VALUES($1,$2,$3,true) RETURNING usuario_id',[user.id,group,role]);
    let cookie='';
    async function api(path,method='GET',body,expected=200){
      const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/v1/'+path,{
        method,headers:{origin:process.env.WEB_ORIGIN,cookie,'content-type':'application/json'},body:body&&JSON.stringify(body),
      });
      const data=await response.json();
      const statuses=Array.isArray(expected)?expected:[expected];
      assert.ok(statuses.includes(response.status),method+' '+path+' → '+response.status+' '+JSON.stringify(data));
      cookie=response.headers.get('set-cookie')?.split(';')[0]??cookie;
      return data;
    }
    await api('login','POST',{login,senha:process.env.ADMIN_PASSWORD});
    return api;
  }
  const group=await family();
  const [admin,operator,reader,other]=await Promise.all([
    client('Administrador',group),client('Financeiro',group),client('Consulta',group),client('Administrador',await family()),
  ]);
  const catalog=key=>admin('cadastros/'+key+'/opcoes');
  const [types,categories,payment]=await Promise.all([catalog('tipos_conta'),catalog('categorias'),catalog('tipos_pagamento')]);
  const benefitType=await admin('cadastros/tipos_conta','POST',{nome:'Vale de teste',beneficio:true,imediata:true});
  const conta=(nome,saldo,tipo)=>admin('cadastros/contas_financeiras','POST',{
    nome,titular:'Titular',tipo_id:tipo?benefitType.id:types.find(kind=>!kind.beneficio).id,data_inicial:'2020-01-01',
    saldo_inicial:saldo,chave:randomUUID(),projetar:true,
  });
  const a=await conta('Conta A','1000',false);
  const methods=payment.filter(p=>p.ativo&&!p.exige_cartao);
  const category=nature=>categories.find(c=>c.natureza===nature).id;
  const cmd=(type,body,expected,api=admin)=>api('financeiro/'+type,'POST',{chave:randomUUID(),...body},expected);
  const now=hoje(),yesterday=shift(now,-1);
  const book=(natureza,valor,opts={})=>({
    natureza,valor,descricao:natureza+' de teste',ocorrencia:yesterday,competencia:now,vencimento:now,
    rateios:[{categoria_id:category(natureza),valor}],...opts,
  });
  const launch=(...params)=>cmd('lancar',book(...params));
  const next=shift(now,2);
  const base={descricao:'Notebook',data:now,valor:'1200',conta_id:a.id,categoria_id:category('Despesa'),quantidade:1};
  const simulate=b=>admin('financeiro/decision/simular','POST',b);
  const save=r=>cmd('objetivo',{...r.premissas,tipo:'simulacao',assinatura:r.assinatura});
  await launch('Receita','500',{conta_id:a.id,vencimento:next});
  const risk=await simulate(base);
  assert.equal(risk.status,'Não recomendada');
  assert.equal(risk.primeiro.valor,'-200.00');
  assert.equal(risk.dias[2].depois,'300.00');
  assert.equal(risk.maximo,'1000.00');
  assert.equal(risk.poupanca,'200.00');
  const discount=await simulate({...base,desconto_vista:'250'});
  assert.equal(discount.alternativas.find(r=>r.descricao==='À vista').total,'950.00');
  assert.equal(discount.alternativas[0].status,'Compatível');
  await admin('financeiro/decision/simular','POST',{...base,entrada:'1201'},400);
  const count=async()=>q('SELECT (SELECT count(*) FROM movimentacoes_conta WHERE grupo_id=$1) movimentos,(SELECT count(*) FROM operacoes_financeiras WHERE grupo_id=$1) operacoes',[group]);
  const before=await count();
  const stressed=await simulate({...base,valor:'800',configuracao:{horizonte:30},imprevistos:[
    {tipo:'despesa',data:now,valor:'500'},{tipo:'renda',data:now,percentual:10,duracao:30}
  ]});
  assert.equal(stressed.imprevistos.compra.minimo,'200.00');
  assert.equal(stressed.imprevistos.compra_imprevisto.minimo,'-300.00');
  assert.equal(stressed.imprevistos.compra_imprevisto.credito_adicional,'300.00');
  assert.ok(stressed.score.fatores.some(f=>f.fator==='Resistência a imprevistos'&&f.pontos===0));
  assert.deepEqual(await count(),before);
  const reserve=await simulate({...base,valor:'600',configuracao:{reserva:'600',horizonte:30}});
  assert.equal(reserve.status,'Não recomendada');
  assert.ok(reserve.score.valor<=39);
  assert.ok((await reader('financeiro/decision/simular','POST',{valor:'10'})).dias.length);
  const power=await reader('financeiro/decision/poder-de-compra','POST',{configuracao:{horizonte:30}});
  assert.equal(power.capacidade.find(r=>r.data===now).maximo,'1000.00');
  assert.equal(power.capacidade.find(r=>r.data===shift(now,30)).maximo,'1500.00');
  await reader('financeiro/decision/configuracao','PUT',{horizonte:30,reserva:'350',alertar_reflexao:true});
  assert.equal((await reader('financeiro/decision/configuracao')).reserva,'350.00');
  assert.equal((await admin('financeiro/decision/configuracao')).reserva,'0.00');

  const card=await admin('cadastros/cartoes_credito','POST',{
    nome:'Cartão Decision',titular:'Titular',final:'1234',limite:'500',fechamento:25,vencimento:5,conta_id:a.id,
  });
  const credit=await simulate({...base,cartao_id:card.id,valor:'600',quantidade:3});
  assert.equal(credit.status,'Não recomendada');
  assert.ok(credit.motivos.includes('Limite do cartão excedido.'));
  const ok=await simulate({...base,cartao_id:card.id,valor:'90',quantidade:3});
  assert.equal(ok.parcelas[0].vencimento.slice(-2),'05');
  const creditId=await save(ok);
  await cmd('converter',{id:creditId.id,confirmar:true});
  await cmd('objetivo',{...base,tipo:'meta'},403,reader);
  const wish=await cmd('objetivo',{...base,tipo:'desejo',reflexao:1,necessidade:'Planejada',prioridade:2});
  const wishTwo=await cmd('objetivo',{...base,tipo:'desejo',valor:'100'});
  const wishes=await admin('financeiro/objetivos');
  assert.equal(wishes.find(r=>r.id===wish.id).status,'Em período de reflexão');
  assert.equal(wishes.find(r=>r.id===wish.id).detalhes_decision.prioridade,2);
  const combined=await reader('financeiro/decision/desejos','POST',{ids:[wish.id,wishTwo.id],conta_id:a.id,data:now});
  assert.equal(combined.premissas.total,'1300.00');
  assert.equal(combined.status,'Não recomendada');
  assert.equal(combined.assinatura,undefined);
  await other('financeiro/decision/desejos','POST',{ids:[wish.id,wishTwo.id],data:now},409);
  await q("UPDATE objetivos SET registrado_em=now()-interval '2 days' WHERE id=$1 RETURNING id",[wish.id]);
  const notice=(await reader('financeiro/notificacoes')).find(row=>row.id==='decision-'+wish.id);
  assert.equal(notice.status,'Reflexão concluída');
  assert.equal(notice.lido,false);
  await reader('financeiro/notificacoes','PUT',notice);
  assert.equal((await reader('financeiro/notificacoes')).find(row=>row.id===notice.id).lido,true);
  assert.ok(!(await admin('financeiro/notificacoes')).some(row=>row.id===notice.id));
  const p={...base,origem_id:wish.id,valor:'300',entrada:'50',quantidade:2,vencimento:next};
  const saved=await save(await simulate(p));
  await other('financeiro/objetivos?id='+saved.id,'GET',undefined,404);
  const goal=await cmd('objetivo',{...base,tipo:'meta',reservado:'100'});
  const contributions=await admin('financeiro/objetivos?historico='+goal.id);
  assert.equal(contributions[0].valor,'100.00');
  await cmd('converter',{id:saved.id,confirmar:true},409);
  const stale=await save(await simulate(p));
  await launch('Receita','10',{efetivar:true,conta_id:a.id,pagamento_id:methods[0].id,data:now});
  await cmd('converter',{id:stale.id,confirmar:true},409);
  const updated=await save(await simulate(p));
  await cmd('converter',{id:updated.id},400);
  const body={id:updated.id,confirmar:true,chave:randomUUID()};
  const result=await cmd('converter',body);
  assert.ok(result.entrada_id);
  assert.deepEqual(await cmd('converter',body),result);
  await cmd('converter',{id:updated.id,confirmar:true},409);
  assert.equal((await admin('financeiro/planejamento')).fluxo[0].livre,'860.00');
  const debt=await cmd('objetivo',{...base,tipo:'divida',vencimento:now,quantidade:3,encargos:'100'});
  const schedule=await admin('financeiro/objetivos?historico='+debt.id);
  assert.deepEqual(schedule.map(r=>r.encargos),['33.33','33.34','33.33']);
  assert.equal((await admin('financeiro/objetivos')).find(r=>r.id===debt.id).saldo,'1200.00');
  const worsened=await simulate({...base,valor:'1100'});
  assert.ok(worsened.preexistente);
  assert.ok(worsened.motivos.includes('Déficit agravado.'));
  const future=shift(now,65),extended=await simulate({...base,valor:'99.99',data:future,quantidade:3,configuracao:{horizonte:30}});
  assert.equal(extended.dias.at(-1).data,extended.parcelas.at(-1).vencimento);
  assert.deepEqual(extended.parcelas.map(x=>x.valor),['33.33','33.33','33.33']);
  const countBeforeUnknown=await count();
  await admin('cadastros/cartoes_credito','POST',{
    nome:'Cartão sem valor informado',titular:'Titular',final:'4321',limite:'1000',
    fechamento:25,vencimento:5,conta_id:a.id,modalidade:'Consolidado',categoria_consolidada_id:category('Despesa')
  });
  const unknown=await simulate({...base,valor:'10',data:next,configuracao:{horizonte:90}});
  assert.equal(unknown.status,'Dados insuficientes');
  assert.equal(unknown.score,null);
  assert.ok(unknown.motivos.includes('Há faturas sem valor ou ocorrências com falha na projeção.'));
  assert.deepEqual(await count(),countBeforeUnknown);
});
