import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {readFile,readdir} from 'node:fs/promises';
import test from 'node:test';
import {database,repository} from '../config.js';
import {liquidarRecorrencias} from '../financeiro.js';
import {appFor} from '../server.js';
import {setup} from '../setup.js';

const hoje=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
const shift=(date,days)=>new Date(Date.parse(date+'T00:00:00Z')+days*86400000).toISOString().slice(0,10);

test('Títulos financeiros em PostgreSQL e pela API',async t=>{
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
  const [a,b,benefit]=await Promise.all([conta('Conta A','1000',false),conta('Conta B','0',false),conta('Benefícios','300',true)]);
  const methods=payment.filter(p=>p.ativo&&!p.exige_cartao);
  const category=nature=>categories.find(c=>c.natureza===nature).id;
  const cmd=(type,body,expected,api=admin)=>api('financeiro/'+type,'POST',{chave:randomUUID(),...body},expected);
  const now=hoje(),yesterday=shift(now,-1);
  const book=(natureza,valor,opts={})=>({
    natureza,valor,descricao:natureza+' de teste',ocorrencia:yesterday,competencia:now,vencimento:now,
    rateios:[{categoria_id:category(natureza),valor}],...opts,
  });
  const launch=(...params)=>cmd('lancar',book(...params));
  const doc=id=>admin('financeiro/documentos/'+id);
  const list=(nature,api=admin)=>api('financeiro/contas-a-'+(nature==='Despesa'?'pagar':'receber'));
  const title=async (documento,nature)=> (await list(nature)).find(row=>row.documento_id===documento);
  const ledger=account=>admin('financeiro/extrato?conta='+account.id);
  const history=row=>admin('financeiro/titulos/'+row.id+'/historico');
  const action=(row,principal,account=a,extra={})=>({
    parcela_id:row.parcela_id,data:now,conta_id:account.id,pagamento_id:methods[0].id,principal,...extra,
  });
  const agenda=(de=now,ate=shift(now,90),api=admin)=>api('financeiro/central?'+new URLSearchParams({de,ate}));
  let expense,income;
  await t.test('Central consolida a família, preserva atrasos e concilia saldo, totalizadores e baixas',async()=>{
    const previous=await launch('Despesa','1750',{descricao:'Atraso da Central',vencimento:'2020-02-01'});
    const receivable=await launch('Receita','75',{descricao:'Recebimento da Central',conta_id:a.id});
    const first=await agenda();
    const p=first.rows.find(row=>row.documento_id===previous.id),r=first.rows.find(row=>row.documento_id===receivable.id);
    assert.equal(p.grupo,'1 · Vencidos de períodos anteriores');
    assert.equal(p.conta_id,null);
    assert.equal(first.totalizadores.pagar,'1750.00');
    assert.equal(first.totalizadores.receber,'75.00');
    assert.equal(first.totalizadores.resultado,'-1675.00');
    assert.equal(first.projecao.nao_alocados,1);
    assert.equal(first.projecao.saldo_inicial,'1000.00');
    assert.equal(first.projecao.menor_saldo,'-675.00');
    const beyond=await agenda(shift(now,400),shift(now,420));
    assert.equal(beyond.projecao,null);
    assert.ok(beyond.rows.some(row=>row.id===p.id&&row.vencido));
    assert.deepEqual((await agenda(now,shift(now,90),other)).rows,[]);
    assert.equal((await agenda(now,shift(now,90),reader)).pode_movimentar,false);
    assert.ok(!(await agenda(now,shift(now,90),reader)).rows.find(row=>row.id===p.id).actions.includes('settle'));
    const payment=action(p,'25',a,{chave:randomUUID(),saldo_esperado:p.saldo,origem:'Central Financeira'});
    assert.deepEqual(await cmd('liquidar',payment),await cmd('liquidar',payment));
    await cmd('liquidar',{...payment,chave:randomUUID()},409);
    const settlements=await Promise.all([admin,operator].map(api=>cmd('liquidar',action(r,'20',a,{saldo_esperado:r.saldo}),[200,409],api)));
    const receipt=settlements.find(row=>row.id);
    assert.equal(settlements.filter(row=>row.id).length,1);
    const after=await agenda();
    assert.equal(after.rows.find(row=>row.id===p.id).saldo,'1725.00');
    assert.equal(after.rows.find(row=>row.id===r.id).situacao,'Parcial');
    assert.equal(after.totalizadores.pago,'25.00');
    assert.equal(after.totalizadores.recebido,'20.00');
    assert.equal(after.projecao.saldo_inicial,'995.00');
    assert.equal(after.projecao.saldo_final,first.projecao.saldo_final);
    assert.equal(after.projecao_disponivel.saldo_final,first.projecao_disponivel.saldo_final);
    assert.equal(after.rows.find(row=>row.id===p.id).saldo_simulavel,'1725.00');
    const [liquidacao]=await q("SELECT id FROM liquidacoes WHERE parcela_id=$1",[p.parcela_id]);
    const [log]=await q("SELECT detalhes FROM auditoria WHERE grupo_id=$1 AND operacao='liquidar' AND alvo=$2",[group,liquidacao.id]);
    assert.equal(log.detalhes.origem,'Central Financeira');
    await cmd('estornar',{liquidacao_id:liquidacao.id,data:now,justificativa:'Rever pagamento',origem:'Central Financeira'});
    await cmd('estornar',{liquidacao_id:receipt.id,data:now,justificativa:'Rever recebimento',origem:'Central Financeira'});
    assert.equal((await agenda()).saldos.disponivel,first.saldos.disponivel);
    await cmd('cancelar',{parcela_id:p.parcela_id,justificativa:'Caso isolado de teste'});
    await cmd('cancelar',{parcela_id:r.parcela_id,justificativa:'Caso isolado de teste'});
  });
  await t.test('Saldo disponível, patrimônio e projeção respeitam conta, horizonte e contexto',async()=>{
    const api=await client('Administrador',await family());
    const [kind]=await api('cadastros/tipos_conta/opcoes');
    const cats=await api('cadastros/categorias/opcoes');
    const account=(nome,saldo,options={})=>api('cadastros/contas_financeiras','POST',{nome,titular:'Titular',tipo_id:kind.id,
      data_inicial:'2020-01-01',saldo_inicial:saldo,cheque_especial:'1000',chave:randomUUID(),...options});
    const [operating,negative,reserve]=await Promise.all([
      account('Operacional','500'),account('Negativa','-75',{minimo:'10'}),account('Reserva','900',{saldo_disponivel:false}),
      account('Fora do patrimônio','25',{saldo_disponivel:false,consolidar:false}),
    ]);
    const open=(natureza,valor,vencimento,conta_id)=>cmd('lancar',book(natureza,valor,{vencimento,conta_id,
      rateios:[{categoria_id:cats.find(cat=>cat.natureza===natureza).id,valor}]}),200,api);
    const de=shift(now,35),ate=shift(now,42);
    const [late,intermediate,last,credit]=await Promise.all([
      open('Despesa','20','2020-03-01'),open('Despesa','100',shift(now,12)),open('Despesa','15',de,negative.id),
      open('Receita','80',shift(de,1),operating.id),
    ]);
    const first=await agenda(de,ate,api),p=first.projecao_disponivel;
    assert.equal(first.saldos.patrimonial,'1325.00');
    assert.equal(first.saldos.disponivel,'425.00');
    assert.equal(first.saldos.contas.find(row=>row.id===reserve.id).disponivel,false);
    assert.equal(first.saldos.contas.find(row=>row.id===negative.id).atencao,'Saldo negativo');
    assert.equal(p.saldo_final,'370.00');
    assert.equal(p.menor_saldo,'290.00');
    assert.equal(p.resultado_periodo,'65.00');
    assert.equal(p.vencido_anterior,'20.00');
    assert.equal(p.nao_alocados,2);
    assert.deepEqual(new Set(p.compromissos.map(row=>row.documento_id)),new Set([late.id,intermediate.id,last.id,credit.id]));
    assert.equal(first.rows.find(row=>row.documento_id===last.id).saldo_simulavel,'15.00');
    assert.equal(first.projecoes_contas.find(row=>row.id===negative.id).menor_saldo,'-90.00');
    assert.equal(first.projecoes_contas.find(row=>row.id===negative.id).insuficiencia,true);
    const filtered=await api('financeiro/central?'+new URLSearchParams({de,ate,natureza:'Receita',data:'competencia'}));
    assert.notDeepEqual(filtered.rows,first.rows);
    assert.deepEqual(filtered.saldos,first.saldos);
    assert.deepEqual(filtered.projecao_disponivel,p);
    const historical=await agenda('2019-12-31','2020-01-01',api);
    assert.equal(historical.projecao_disponivel.saldo_inicial,'0.00');
    assert.equal(historical.projecao_disponivel.saldo_final,'425.00');
    assert.equal(historical.projecao_disponivel.resultado_periodo,null);
    assert.equal(historical.saldos.referencia,'2020-01-01');
    const beforeOpening=await agenda('2019-12-01','2019-12-31',api);
    assert.equal(beforeOpening.saldos.disponivel,'0.00');
    assert.equal(beforeOpening.saldos.disponivel_atual,'425.00');
  });
  await t.test('Pendências sem previsões, projeção por saldo, alertas isolados e liquidação imediata',async()=>{
    expense=await launch('Despesa','1000',{vencimento:yesterday,identificador_documento:'DOC-42'});
    income=await launch('Receita','500',{conta_id:a.id});
    const p=await title(expense.id,'Despesa'),r=await title(income.id,'Receita');
    assert.equal(p.codigo,'DOC-42');
    assert.equal(p.conta_id,null);assert.equal(r.pagamento_id,null);
    assert.equal(p.prazo,'Vencido');assert.equal(r.prazo,'Vence hoje');
    assert.equal((await ledger(a)).saldo,'1000.00');
    const forecast=await admin('financeiro/projecao?de='+now+'&ate='+shift(now,7));
    assert.equal(forecast.saldo_realizado,'1000.00');assert.equal(forecast.saldo_projetado,'500.00');
    assert.equal(forecast.saldo_beneficios,'300.00');assert.equal(forecast.pagar_vencido,'1000.00');
    const alerts=await admin('financeiro/alertas');
    assert.deepEqual(alerts.avisos.map(item=>item.id),[p.id,r.id]);
    const plan=()=>admin('financeiro/planejamento');
    const base={data:now,descricao:'Mercado',categoria_id:category('Despesa'),valor:'1200',tipo:'orcamento'};
    await cmd('planejar',base,403,reader);
    const budget=await cmd('planejar',base);
    const estimate=await cmd('planejar',{...base,tipo:'previsao',conta_id:a.id});
    const snapshot=await plan();
    assert.equal(snapshot.planos.find(i=>i.id===budget.id).disponivel,'200.00');
    assert.equal(snapshot.planos.find(i=>i.id===estimate.id).complemento,'200.00');
    assert.equal(snapshot.fluxo[0].livre,'300.00');
    assert.equal((await other('financeiro/planejamento')).planos.length,0);
    for(const item of snapshot.planos)await cmd('planejar',{...item,excluir:true});
    assert.equal((await plan()).fluxo[0].livre,'500.00');
    const notices=()=>admin('financeiro/notificacoes');
    const queue=await notices();
    assert.equal(queue.length,2);
    await admin('financeiro/notificacoes','PUT',queue[0]);
    assert.equal((await notices()).filter(i=>i.lido).length,1);
    assert.ok((await reader('financeiro/notificacoes')).every(i=>!i.lido));
    const deficitDoc=await launch('Despesa','600',{vencimento:shift(now,2)});
    assert.equal((await admin('financeiro/alertas')).primeiro_deficit,shift(now,2));
    const deficit=await title(deficitDoc.id,'Despesa');
    await cmd('cancelar',{parcela_id:deficit.parcela_id,justificativa:'Título de verificação'});
    assert.equal((await admin('financeiro/alertas')).primeiro_deficit,null);
    await reader('financeiro/alertas','PUT',{antecedencia:1});
    assert.equal((await reader('financeiro/alertas')).antecedencia,1);
    assert.equal((await admin('financeiro/alertas')).antecedencia,3);
    assert.deepEqual(await list('Despesa',other),[]);
    await other('financeiro/titulos/'+p.id+'/historico','GET',undefined,404);
    await cmd('liquidar',action(p,'5'),403,reader);
    await cmd('lancar',book('Receita','10',{efetivar:true,data:now}),400);
    await cmd('lancar',book('Receita','10',{efetivar:true,conta_id:a.id,pagamento_id:methods[0].id}),400);
    const imediato=await launch('Receita','10',{efetivar:true,data:now,conta_id:a.id,pagamento_id:methods[0].id});
    const instant=await title(imediato.id,'Receita');
    assert.equal(instant.situacao,'Liquidado');assert.equal(instant.data_liquidacao,now);
    assert.equal((await history(instant)).liquidacoes.length,1);
  });

  await t.test('Baixas parciais e integrais com centavos, concorrência, conciliação e estornos',async()=>{
    const p=await title(expense.id,'Despesa');
    const beforeAdjustment=await agenda();
    const [one,retry]=await Promise.all([admin,operator].map(api=>cmd('liquidar',action(p,'300',a,{
      chave:'3f2dcc6b-3630-4935-9ca6-52dcc31969ce',juros:'20',multa:'10',desconto:'50',comprovante:'PIX 42',
    }),200,api)));
    assert.equal(one.id,retry.id);assert.equal(one.efetivo,'280.00');
    const partial=await title(expense.id,'Despesa');
    const afterAdjustment=await agenda();
    assert.equal(Number(afterAdjustment.projecao_disponivel.saldo_final)-Number(beforeAdjustment.projecao_disponivel.saldo_final),20);
    assert.equal(partial.saldo,'700.00');assert.equal(partial.situacao,'Parcial');assert.equal(partial.prazo,'Vencido');
    assert.equal((await ledger(a)).saldo,'730.00');
    await cmd('cancelar',{parcela_id:p.parcela_id,justificativa:'Ainda existe uma baixa'},409);
    await cmd('liquidar',action(p,'700.01'),409);
    await cmd('liquidar',{...action(p,'5'),pagamento_id:null},400);
    const two=await cmd('liquidar',action(p,'200',b,{pagamento_id:methods[1].id}));
    const results=await Promise.all([admin,operator].map(api=>cmd('liquidar',action(p,'500'),[200,409],api)));
    assert.equal(results.filter(r=>r.id).length,1);
    const full=await title(expense.id,'Despesa');
    assert.equal(full.situacao,'Liquidado');assert.equal(full.efetivo,'980.00');assert.equal(full.saldo,'0.00');
    assert.equal(full.prazo,null);assert.equal(full.liquidado_periodo,'980.00');
    const settled=await admin('financeiro/central?'+new URLSearchParams({de:now,ate:now,situacao:'Liquidado',data:'data_liquidacao'}));
    assert.equal(settled.rows.find(row=>row.id===full.id).saldo_simulavel,null);
    assert.equal((await history(full)).liquidacoes.length,3);
    await cmd('estornar',{liquidacao_id:two.id,data:now,justificativa:'Conta incorreta'});
    await cmd('estornar',{liquidacao_id:two.id,data:now,justificativa:'Segunda tentativa'},409);
    assert.equal((await title(expense.id,'Despesa')).saldo,'200.00');
    assert.equal((await ledger(b)).saldo,'0.00');
    const r=await title(income.id,'Receita');
    await cmd('liquidar',action(r,'200'));
    await cmd('liquidar',action(r,'100',b));
    const receipt=await cmd('liquidar',action(r,'200'));
    await cmd('estornar',{liquidacao_id:receipt.id,data:now,justificativa:'Reabertura'});
    assert.equal((await title(income.id,'Receita')).saldo,'200.00');
    const complete=await launch('Receita','50',{efetivar:true,conta_id:b.id,pagamento_id:methods[0].id,data:now});
    const paymentRow=(await history(await title(complete.id,'Receita'))).liquidacoes[0];
    await cmd('estornar',{liquidacao_id:paymentRow.id,data:now,justificativa:'Estorno integral'});
    assert.equal((await title(complete.id,'Receita')).situacao,'Pendente');
    await cmd('conciliar',{conta_id:a.id,data:now,informado:(await ledger(a)).saldo,movimentos:[one.movimento_id]});
    await cmd('estornar',{liquidacao_id:one.id,data:now,justificativa:'Conciliado'},409);
    const zero=await launch('Despesa','5');
    const noCash=await cmd('liquidar',action(await title(zero.id,'Despesa'),'5',a,{desconto:'5'}));
    assert.equal(noCash.efetivo,'0.00');assert.equal(noCash.movimento_id,null);
    await cmd('estornar',{liquidacao_id:noCash.id,data:now,justificativa:'Reabrir sem caixa'});
    assert.equal((await title(zero.id,'Despesa')).saldo,'5.00');
  });

  await t.test('Parcelamento, reprogramação, cancelamento e exclusão administrativa',async()=>{
    const split=await launch('Despesa','100',{quantidade:3,vencimento:'2024-01-31'});
    const original=await doc(split.id);
    assert.deepEqual(original.parcelas.map(p=>p.valor),['33.33','33.33','33.34']);
    assert.deepEqual(original.parcelas.map(p=>p.vencimento),['2024-01-31','2024-02-29','2024-03-31']);
    await cmd('reprogramar',{parcela_id:original.parcelas[1].id,data:now,justificativa:'Acordo'});
    const updated=await doc(split.id);
    assert.equal(updated.parcelas[1].vencimento,now);
    const cancel=await launch('Despesa','12');
    const p=await title(cancel.id,'Despesa');
    await cmd('cancelar',{parcela_id:p.parcela_id,justificativa:'Cobrança cancelada'});
    assert.equal((await title(cancel.id,'Despesa')).situacao,'Cancelado');
    await operator('financeiro/documentos/'+split.id,'DELETE',{versao:updated.versao},403);
    await admin('financeiro/documentos/'+split.id,'DELETE',{versao:updated.versao});
    await admin('financeiro/documentos/'+split.id,'GET',undefined,404);
    const protectedDoc=await doc(expense.id);
    await admin('financeiro/documentos/'+expense.id,'DELETE',{versao:protectedDoc.versao},409);
  });

  await t.test('Faturas únicas na projeção e no lote atômico',async()=>{
    const card=await admin('cadastros/cartoes_credito','POST',{
      nome:'Cartão títulos',titular:'Titular',final:'1234',limite:'1000',fechamento:25,vencimento:5,conta_id:a.id,
    });
    const before=await admin('financeiro/projecao?de='+now+'&ate='+shift(now,90));
    for(const valor of ['49','51']){
      const purchase=book('Despesa',valor,{cartao_id:card.id,pagamento_id:payment.find(m=>m.exige_cartao).id});
      const preview=await admin('cartoes/previa','POST',purchase);
      await cmd('lancar',{...purchase,previa:preview.map(p=>[p.competencia,p.vencimento,p.valor,p.fechamento])});
    }
    const cartas=(await list('Despesa')).filter(row=>row.cartao_id===card.id);
    assert.equal(cartas.length,1);assert.equal(cartas[0].saldo,'100.00');
    const after=await admin('financeiro/projecao?de='+now+'&ate='+shift(now,90));
    assert.equal(Number(after.saidas)-Number(before.saidas),100);
    const newDoc=await launch('Despesa','15');
    const titleRow=await title(newDoc.id,'Despesa');
    const batch={natureza:'Despesa',conta_id:a.id,pagamento_id:methods[0].id,data:now,total:'115.00',
      titulos:[...cartas,titleRow].map(row=>({id:row.id,saldo:row.saldo})),chave:randomUUID()};
    await cmd('liquidar_lote',{...batch,total:'114.99'},409);
    const result=await cmd('liquidar_lote',batch);
    assert.equal(result.resultados.length,2);
    assert.equal(new Set(result.resultados.map(row=>row.movimento)).size,2);
    assert.deepEqual(await cmd('liquidar_lote',batch),result);
    assert.equal((await history(cartas[0])).liquidacoes[0].pagamento,methods[0].nome);
    assert.equal((await title(newDoc.id,'Despesa')).saldo,'0.00');
  });

  await t.test('Central mostra fatura consolidada, compras parceladas e ciclo sem valor ou sem cobrança',async()=>{
    const props={titular:'Titular',limite:'1000',fechamento:1,vencimento:28,conta_id:a.id};
    const consolidated=await admin('cadastros/cartoes_credito','POST',{...props,nome:'Central consolidado',final:'9401',modalidade:'Consolidado'});
    const detailed=await admin('cadastros/cartoes_credito','POST',{...props,nome:'Central detalhado',final:'9402',modalidade:'Detalhado'});
    const compra=book('Despesa','50',{ocorrencia:now,quantidade:2,cartao_id:consolidated.id,pagamento_id:payment.find(m=>m.exige_cartao).id});
    const preview=await admin('cartoes/previa','POST',compra);
    const document=await cmd('lancar',{...compra,previa:preview.map(p=>[p.competencia,p.vencimento,p.valor,p.fechamento])});
    const snapshot=await agenda(now,shift(now,120));
    const unknown=snapshot.rows.find(row=>row.cartao_id===consolidated.id&&row.nao_informado&&row.saldo===null);
    assert.ok(unknown);assert.equal(unknown.saldo,null);
    assert.equal(unknown.saldo_simulavel,null);
    assert.ok(snapshot.projecao_disponivel.desconhecidos>0);
    assert.equal(snapshot.projecao_disponivel.compromissos.find(row=>row.id===unknown.id).valor_projetado,null);
    assert.ok(!snapshot.rows.some(row=>row.cartao_id===detailed.id||row.documento_id===document.id));
    const hybrid=await admin('cadastros/cartoes_credito','POST',{...props,nome:'Central previsto',final:'9403',modalidade:'Híbrido'});
    const forecast=await cmd('salvar_fatura',{cartao_id:hybrid.id,competencia:shift(now,37).slice(0,7),tipo:'Previsto',valor:'1456.34',
      revisao:0,detalhado:'0.00'});
    const forecastAgenda=await agenda(now,shift(now,120));
    const forecastRow=forecastAgenda.rows.find(row=>row.fatura_id===forecast.fatura_id);
    assert.equal(forecastRow.situacao,'Prevista');
    assert.equal(forecastRow.saldo_exibido,'1456.34');
    assert.equal(forecastRow.saldo,null);
    assert.equal(forecastRow.saldo_simulavel,null);
    assert.equal(forecastRow.nao_informado,false);
    assert.ok(!forecastRow.actions.includes('settle'));
    assert.equal(forecastAgenda.totalizadores.faturas,snapshot.totalizadores.faturas);
    assert.equal(Math.round((Number(forecastAgenda.projecao.faturas)-Number(snapshot.projecao.faturas))*100),145634);
    const invoice=snapshot.rows.find(row=>row.cartao_id===consolidated.id&&row.fatura_id);
    const cycle=await admin(`cartoes/${invoice.cartao_id}/ciclo?competencia=${invoice.competencia.slice(0,7)}`);
    await cmd('salvar_fatura',{cartao_id:consolidated.id,competencia:invoice.competencia.slice(0,7),tipo:'Confirmado',valor:'100',
      categoria_consolidada_id:category('Despesa'),revisao:cycle.revisao,detalhado:cycle.detalhado,origem:'Central Financeira'});
    const cleared=await admin(`cartoes/${unknown.cartao_id}/ciclo?competencia=${unknown.competencia.slice(0,7)}`);
    await cmd('salvar_fatura',{cartao_id:consolidated.id,competencia:unknown.competencia.slice(0,7),tipo:'Confirmado',valor:'0',
      revisao:cleared.revisao,detalhado:cleared.detalhado,origem:'Central Financeira'});
    const after=await agenda(now,shift(now,120));
    assert.ok(!after.rows.some(row=>row.cartao_id===unknown.cartao_id&&row.competencia===unknown.competencia));
    assert.equal(after.rows.find(row=>row.id===invoice.id).saldo,'100.00');
    assert.equal(Number(after.totalizadores.faturas)-Number(snapshot.totalizadores.faturas),75);
    await cmd('liquidar_fatura',{fatura_id:invoice.fatura_id,valor:'20',saldo_esperado:'100.00',conta_id:a.id,
      pagamento_id:methods[0].id,data:now,origem:'Central Financeira'});
    const partial=(await agenda(now,shift(now,120))).rows.find(row=>row.id===invoice.id);
    assert.equal(partial.situacao,'Parcial');assert.equal(partial.saldo,'80.00');
    assert.equal(partial.saldo_simulavel,'80.00');
    assert.equal((await history(invoice)).liquidacoes.length,1);
    const eligible=await title((await launch('Despesa','30')).id,'Despesa');
    const review={natureza:'Despesa',conta_id:a.id,pagamento_id:methods[0].id,data:now,total:'27.00',origem:'Central Financeira',
      titulos:[{id:eligible.id,saldo:eligible.saldo,principal:'10.00',juros:'1.00',multa:'2.00',desconto:'6.00'},
        {id:partial.id,saldo:partial.saldo,principal:'20.00'}]};
    const result=await cmd('liquidar_lote',review);
    assert.equal(result.total,'27.00');
    assert.equal((await title(eligible.documento_id,'Despesa')).saldo,'20.00');
    assert.equal((await agenda(now,shift(now,120))).rows.find(row=>row.id===invoice.id).saldo,'60.00');
  });

  await t.test('Recorrências pendentes por padrão, opção explícita e rollback após baixa já gravada no lote',async()=>{
    const month=now.slice(0,7);
    const params={descricao:'Recorrência de título',conta_id:a.id,pagamento_id:methods[0].id,valor:'25',
      periodicidade:1,dia_vencimento:Number(now.slice(-2)),inicio:month,fim:month};
    async function recurring(nature,opts={}){
      const revenue=nature==='Receita',type=revenue?'receita_recorrencia_incluir':'recorrencia_incluir';
      const payload={...params,categoria_id:category(nature),...opts};
      if(revenue)Object.assign(payload,{natureza_receita:'Benefício',tipo_calculo:'Fixo',regra_data:'fixo',conta_id:benefit.id});
      const path='financeiro/'+(revenue?'receitas-recorrentes':'recorrencias');
      const preview=await admin(path+'/previa','POST',{tipo:type,...payload});
      const series=await cmd(type,{...payload,assinatura:preview.assinatura,chave:randomUUID()});
      const [occurrence]=await admin(path+'/'+series.id+'/lancamentos');
      return title(occurrence.id,nature);
    }
    const standard=await recurring('Despesa');
    const automated=await recurring('Despesa',{liquidar_automaticamente:true});
    assert.equal(standard.situacao,'Pendente');assert.equal(automated.situacao,'Pendente');
    const errors=[];
    await Promise.all([liquidarRecorrencias(db,(...args)=>errors.push(args)),liquidarRecorrencias(db,(...args)=>errors.push(args))]);
    assert.deepEqual(errors,[]);
    assert.equal((await title(automated.documento_id,'Despesa')).saldo,'0.00');
    assert.equal((await title(standard.documento_id,'Despesa')).saldo,'25.00');
    assert.equal((await history(automated)).liquidacoes.length,1);
    const regular=await title(income.id,'Receita'),restricted=await recurring('Receita');
    const current=await agenda(now,shift(now,30));
    assert.equal(current.rows.filter(row=>row.id===standard.id&&row.recorrente).length,1);
    assert.ok(!current.rows.some(row=>row.serie_id===standard.recorrencia_id&&row.competencia.slice(0,7)===month));
    assert.ok(BigInt(regular.parcela_id)<BigInt(restricted.parcela_id));
    const countBefore=(await history(regular)).liquidacoes.length,cashBefore=(await ledger(a)).saldo;
    await cmd('liquidar_lote',{natureza:'Receita',conta_id:a.id,pagamento_id:methods[0].id,data:now,
      total:'225.00',titulos:[regular,restricted].map(p=>({id:p.id,saldo:p.saldo}))},400);
    assert.equal((await history(regular)).liquidacoes.length,countBefore);
    assert.equal((await ledger(a)).saldo,cashBefore);
    assert.equal((await title(restricted.documento_id,'Receita')).saldo,'25.00');
  });

  await t.test('Central gera só a ocorrência prevista e preserva unicidade em concorrência',async()=>{
    const month=now.slice(0,7),next=shift(month+'-01',32).slice(0,7);
    const type='receita_recorrencia_incluir';
    const payload={descricao:'Receita a gerar pela Central',conta_id:a.id,pagamento_id:methods[0].id,valor:'35',
      periodicidade:1,dia_vencimento:15,inicio:month,sem_termino:true,categoria_id:category('Receita'),
      natureza_receita:'Financeira',tipo_calculo:'Fixo',regra_data:'fixo'};
    const old=process.env.RECORRENCIAS_JANELA_MESES;
    let series;
    try{
      process.env.RECORRENCIAS_JANELA_MESES='1';
      const preview=await admin('financeiro/receitas-recorrentes/previa','POST',{tipo:type,...payload});
      series=await cmd(type,{...payload,assinatura:preview.assinatura});
    }finally{
      if(old===undefined)delete process.env.RECORRENCIAS_JANELA_MESES;
      else process.env.RECORRENCIAS_JANELA_MESES=old;
    }
    const before=await agenda(next+'-01',next+'-25');
    const forecast=before.rows.find(row=>row.serie_id===series.id&&row.competencia===next+'-01');
    assert.equal(forecast.saldo,null);assert.equal(forecast.valor_estimado,'35.00');
    assert.ok(forecast.actions.includes('generate'));assert.ok(!forecast.actions.includes('settle'));
    const command={serie_id:series.id,competencia:next,vencimento:forecast.vencimento,valor:forecast.valor};
    await cmd('central_gerar_receita',command,403,reader);
    const results=await Promise.all([admin,operator].map(api=>cmd('central_gerar_receita',command,[200,409],api)));
    assert.equal(results.filter(row=>row.id).length,1);
    const after=await agenda(next+'-01',next+'-25');
    const materialized=after.rows.filter(row=>row.receita_recorrente_id===series.id&&row.competencia===next+'-01');
    assert.equal(materialized.length,1);assert.equal(materialized[0].saldo,'35.00');
    assert.ok(!after.rows.some(row=>row.id===forecast.id));
  });
  await t.test('Série diária troca provisão pelo título e pelo movimento do razão',async()=>{
    const account=await conta('Conferência do fluxo','3000',false);
    const snapshot=()=>admin('financeiro/planejamento?conta='+account.id);
    const base={descricao:'Seguro',tipo:'provisao',conta_id:account.id,data:shift(now,2),valor:'2400',reservado:'200'};
    const {id}=await cmd('planejar',base);
    const before=await snapshot();
    assert.equal(before.fluxo[0].livre,'2800.00');
    assert.equal(before.fluxo[2].livre,'600.00');
    const purchase=await launch('Despesa','2400',{conta_id:account.id});
    await cmd('planejar',{...base,id,versao:1,documento_id:purchase.id});
    const projected=await snapshot();
    assert.equal(projected.fluxo[0].livre,'600.00');
    assert.equal(projected.fluxo[2].livre,'600.00');
    await cmd('liquidar',action(await title(purchase.id,'Despesa'),'2400',account));
    const actual=await snapshot();
    assert.equal(actual.fluxo[0].saldo,(await ledger(account)).saldo);
    assert.deepEqual(actual.fluxo.map(d=>d.livre),projected.fluxo.map(d=>d.livre));
    assert.equal(actual.calendario.length,0);
  });
  await t.test('Competência usa limites civis e pendências consideram o saldo residual da família',async()=>{
    const payable=await launch('Despesa','70',{competencia:'2024-02-29',vencimento:'2099-01-01'});
    const receivable=await launch('Receita','80',{competencia:'2024-02-29',conta_id:a.id});
    const next=await launch('Despesa','15',{competencia:'2024-03-01'});
    const cancelled=await launch('Despesa','21',{competencia:'2024-02-15'});
    const p=await title(payable.id,'Despesa'),r=await title(receivable.id,'Receita');
    await cmd('liquidar',action(p,'20'));
    await cmd('liquidar',action(r,'30'));
    await cmd('cancelar',{parcela_id:(await title(cancelled.id,'Despesa')).parcela_id,justificativa:'Título cancelado no teste'});
    const february='?competenciaDe=2024-02-01&competenciaAntes=2024-03-01';
    const pay='financeiro/contas-a-pagar',receive='financeiro/contas-a-receber';
    assert.deepEqual((await reader(pay+february)).map(row=>row.documento_id).sort(),[payable.id,cancelled.id].sort());
    assert.deepEqual((await admin('financeiro/despesas'+february)).map(row=>row.documento_id).sort(),[payable.id,cancelled.id].sort());
    assert.ok((await admin(pay)).some(row=>row.documento_id===next.id));
    assert.deepEqual((await reader(pay+'?competenciaAntes=2024-03-01&pendentes=1')).filter(row=>[payable.id,cancelled.id].includes(row.documento_id)).map(row=>[row.id,row.saldo,row.prazo]),[[p.id,'50.00','A vencer']]);
    assert.deepEqual((await reader(receive+'?competenciaAntes=2024-03-01&pendentes=1')).filter(row=>row.id===r.id).map(row=>[row.id,row.saldo]),[[r.id,'50.00']]);
    assert.deepEqual((await admin(pay+'?titulo='+p.id)).map(row=>row.id),[p.id]);
    assert.deepEqual(await other(pay+'?titulo='+p.id),[]);
    assert.deepEqual(await other(pay+february),[]);
    const central=await reader('financeiro/central?data=competencia');
    assert.ok(!central.rows.some(row=>row.id===p.id||row.id===r.id));
    assert.ok(!central.liquidacoes_periodo.some(row=>row.id===p.id||row.id===r.id));
    await reader(pay+'?competenciaDe=2025-02-29','GET',undefined,400);
    await reader(pay+'?competenciaDe=2024-03-01&competenciaAntes=2024-03-01','GET',undefined,400);
    await reader(pay+'?competenciaAte=2024-03-31&competenciaAntes=2024-04-01','GET',undefined,400);
  });
  await t.test('Vencimento, competência e realização mantêm os próprios períodos na virada do ano',async()=>{
    const account=await conta('Conta do recorte mensal','300',false);
    const december='?vencimentoDe=2025-12-01&vencimentoAntes=2026-01-01';
    const january='?vencimentoDe=2026-01-01&vencimentoAntes=2026-02-01';
    const cashDecember='?realizacao=1&realizacaoDe=2025-12-01&realizacaoAntes=2026-01-01';
    const cashJanuary='?realizacao=1&realizacaoDe=2026-01-01&realizacaoAntes=2026-02-01';
    for(const nature of ['Despesa','Receita']){
      const path='financeiro/contas-a-'+(nature==='Despesa'?'pagar':'receber');
      const early=await launch(nature,'70',{ocorrencia:'2025-12-02',competencia:'2025-12-02',vencimento:'2026-01-08',conta_id:account.id});
      const late=await launch(nature,'80',{ocorrencia:'2025-12-02',competencia:'2025-12-02',vencimento:'2025-12-30',conta_id:account.id});
      const row=await title(early.id,nature),lateRow=await title(late.id,nature);
      const selected=async (period,id)=> (await reader(path+period)).find(item=>item.id===id);
      assert.equal(await selected(december,row.id),undefined);
      assert.equal((await selected(january,row.id)).saldo,'70.00');
      assert.equal((await selected(december,lateRow.id)).vencimento,'2025-12-30');
      assert.equal(await selected(january,lateRow.id),undefined);
      assert.ok(await selected(january+'&competenciaDe=2025-12-01&competenciaAntes=2026-01-01',row.id));
      assert.equal(await selected(january+'&competenciaDe=2026-01-01',row.id),undefined);
      const economic=await reader('financeiro/'+(nature==='Despesa'?'despesas':'parcelas')+
        '?natureza='+nature+'&competenciaDe=2025-12-01&competenciaAntes=2026-01-01');
      assert.ok(economic.some(item=>item.documento_id===early.id));
      assert.ok((await agenda('2026-01-01','2026-01-31',reader)).rows.some(item=>item.id===row.id));
      const first=await cmd('liquidar',action(row,'20',account,{data:'2025-12-20'}));
      await cmd('liquidar',action(lateRow,'30',account,{data:'2026-01-10'}));
      assert.equal((await selected(cashDecember,row.id)).liquidado_periodo,'20.00');
      assert.equal(await selected(cashJanuary,row.id),undefined);
      assert.equal((await selected(cashJanuary,lateRow.id)).liquidado_periodo,'30.00');
      assert.equal(await selected(cashDecember,lateRow.id),undefined);
      assert.equal((await selected(january,row.id)).saldo,'50.00');
      await cmd('estornar',{liquidacao_id:first.id,data:'2026-01-11',justificativa:'Estorno em outro mês'});
      assert.equal((await selected(cashDecember,row.id)).liquidado_periodo,'20.00');
      assert.equal((await selected(cashJanuary,row.id)).liquidado_periodo,'-20.00');
      const central=await reader('financeiro/central?de=2026-01-01&ate=2026-01-31&data=data_liquidacao');
      assert.equal(central.rows.find(item=>item.id===row.id)?.liquidado_periodo,'-20.00');
      assert.equal(central.rows.find(item=>item.id===lateRow.id)?.liquidado_periodo,'30.00');
      assert.equal((await selected(january,row.id)).saldo,'70.00');
      assert.equal((await selected(january,row.id)).competencia,'2025-12-02');
      assert.deepEqual(await other(path+cashDecember),[]);
      await reader(path+'?vencimentoDe=2025-02-29','GET',undefined,400);
    }
    const extract=await admin('financeiro/extrato?'+new URLSearchParams({conta:account.id,de:'2026-01-01',ate:'2026-01-31'}));
    assert.equal(extract.rows.filter(item=>item.data==='2026-01-10').length,2);
    assert.equal(extract.rows.filter(item=>item.data==='2026-01-11').length,2);
  });
  await t.test('Calendário filtra a competência do documento e a referência da fatura sem alterar o fluxo',async()=>{
    const account=await conta('Conta do calendário','300',false);
    const title=await launch('Despesa','30',{descricao:'Competência distinta do vencimento',conta_id:account.id,
      competencia:'2024-02-29',vencimento:now});
    const card=await admin('cadastros/cartoes_credito','POST',{nome:'Cartão do calendário',titular:'Titular',
      final:'9501',limite:'1000',fechamento:25,vencimento:5,conta_id:account.id});
    const purchase=book('Despesa','20',{ocorrencia:'2024-02-24',competencia:'2024-02-24',
      cartao_id:card.id,pagamento_id:payment.find(m=>m.exige_cartao).id});
    const parts=await admin('cartoes/previa','POST',purchase);
    await cmd('lancar',{...purchase,previa:parts.map(p=>[p.competencia,p.vencimento,p.valor,p.fechamento])});
    const path='financeiro/planejamento?conta='+account.id;
    const all=await reader(path);
    assert.equal(all.calendario_competencia,true);
    const feb=await reader(path+'&competenciaDe=2024-02-01&competenciaAntes=2024-03-01');
    assert.deepEqual(feb.calendario.map(r=>[r.documento_id,r.competencia,r.data]),[[title.id,'2024-02-29',now]]);
    const march=await reader(path+'&competenciaDe=2024-03-01&competenciaAte=2024-03-01');
    assert.deepEqual(march.calendario.map(r=>[r.competencia,r.data]),[['2024-03-01','2024-03-05']]);
    assert.deepEqual(feb.fluxo,all.fluxo);
    assert.deepEqual(march.fluxo,all.fluxo);
    await other(path+'&competenciaDe=2024-02-01','GET',undefined,400);
  });
  await t.test('Previsões recorrentes usam competência, projeção geral e revisões sem gravar títulos',async()=>{
    const cat=await admin('cadastros/categorias','POST',{nome:'Previsão teste mensal',natureza:'Despesa'});
    const data=shift(now,1),competencia=data.slice(0,7)+'-01';
    const base={tipo:'previsao',descricao:'Estimativa mensal',data,categoria_id:cat.id,periodicidade:'mensal',
      valor:'200.00',margem:10,distribuicao:'semanal'};
    const before=await list('Despesa');
    const preview=await reader('financeiro/previsoes/previa','POST',base);
    assert.equal(preview.estimativa,'220.00');
    assert.equal(preview.distribuicao.reduce((sum,slot)=>sum+Math.round(Number(slot.valor)*100),0),22000);
    const {id}=await cmd('planejar',base);
    const project=()=>admin('financeiro/planejamento');
    const snapshots=await Promise.all([project(),project()]);
    assert.deepEqual(snapshots[0].planos.filter(p=>p.plano_id===id),snapshots[1].planos.filter(p=>p.plano_id===id));
    const row=(await project()).planos.find(p=>p.plano_id===id&&p.competencia===competencia);
    assert.equal(row.estimativa,'220.00');
    assert.equal(row.conta_id,null);
    const incomeCategory=await admin('cadastros/categorias','POST',{nome:'Receita estimada de teste',natureza:'Receita'});
    const income=await cmd('planejar',{tipo:'previsao',natureza:'Receita',descricao:'Previsão de receita',data,
      categoria_id:incomeCategory.id,valor:'20.00'});
    const window=await agenda(now,shift(now,90));
    assert.ok(window.projecao_com_previsoes.compromissos.some(item=>item.plano_id===id&&item.origem==='Previsão financeira'));
    assert.ok(window.previsoes_financeiras.some(item=>item.plano_id===income.id&&item.natureza==='Receita'));
    assert.deepEqual((await list('Despesa')).map(r=>r.id),(before).map(r=>r.id));
    await cmd('planejar',{tipo:'previsao',id,versao:1,acao:'revisar',valor:'150.00',competencia});
    const revised=(await project()).planos.find(p=>p.id===row.id);
    assert.equal(revised.estimativa,'165.00');
    assert.equal(revised.original,'220.00');
    await cmd('planejar',{tipo:'previsao',id,versao:2,acao:'pausar'});
    assert.equal((await project()).regras_previsao.find(p=>p.id===id).situacao,'Pausada');
    await cmd('planejar',{tipo:'previsao',id,versao:3,acao:'reativar'});
    assert.equal((await project()).regras_previsao.find(p=>p.id===id).situacao,'Ativa');
    assert.equal((await reader('financeiro/previsoes/'+id+'/historico')).length,4);
    assert.deepEqual(await other('financeiro/previsoes/'+id+'/historico'),[]);
    const pending=await launch('Despesa','40.00',{previsto:true,competencia,conta_id:a.id,
      rateios:[{categoria_id:cat.id,valor:'40.00'}]});
    const consumption=async()=>{
      const plan=(await project()).planos.find(p=>p.id===row.id);
      return [plan.realizado,plan.compromisso,plan.consumido,plan.complemento];
    };
    assert.deepEqual(await consumption(),['0.00','40.00','40.00','125.00']);
    const pendingTitle=await title(pending.id,'Despesa');
    const paid=await cmd('liquidar',action(pendingTitle,'40.00'));
    assert.deepEqual(await consumption(),['40.00','0.00','40.00','125.00']);
    await cmd('estornar',{liquidacao_id:paid.id,data:now,justificativa:'Estorno da baixa para conferência'});
    assert.deepEqual(await consumption(),['0.00','40.00','40.00','125.00']);
    await cmd('cancelar',{parcela_id:pendingTitle.parcela_id,justificativa:'Compromisso cancelado'});
    assert.deepEqual(await consumption(),['0.00','0.00','0.00','165.00']);
    const lastMonth=shift(now.slice(0,7)+'-01',-1).slice(0,7)+'-01';
    const one=await cmd('planejar',{...base,data:lastMonth,periodicidade:'unica'});
    await cmd('planejar',{tipo:'previsao',id:one.id,versao:1,acao:'fechar',competencia:lastMonth});
    const getClosed=async()=>(await admin('financeiro/planejamento?previsoes=1&competenciaDe='+lastMonth+
      '&competenciaAte='+shift(lastMonth,27))).planos.find(p=>p.plano_id===one.id);
    assert.equal((await getClosed()).realizado,'0.00');
    await cmd('lancar',book('Despesa','25.00',{descricao:'Lançamento retroativo após fechamento',
      competencia:lastMonth,ocorrencia:lastMonth,rateios:[{categoria_id:cat.id,valor:'25.00'}]}));
    assert.equal((await getClosed()).realizado,'0.00');
    await cmd('planejar',{tipo:'previsao',id:one.id,versao:2,acao:'reprocessar',competencia:lastMonth,motivo:'Documento retroativo conferido'});
    assert.equal((await getClosed()).realizado,'25.00');
    assert.equal((await getClosed()).estimativa,'220.00');
    assert.equal((await getClosed()).complemento,'0.00');
    const nextMonth=shift(competencia,35).slice(0,7)+'-01';
    const updated=await cmd('planejar',{...base,id,versao:4,data:nextMonth,alcance:'futuras',valor:'240.00'});
    const newProjection=(await project()).planos;
    assert.equal(newProjection.find(p=>p.plano_id===id&&p.competencia===competencia).estimativa,'165.00');
    assert.equal(newProjection.find(p=>p.plano_id===updated.id&&p.competencia===nextMonth).estimativa,'264.00');
  });
});

test('Migrations preservam saldo, baixa histórica e vínculo do movimento original',async()=>{
  const db=database('Monetta_test');
  const tx=await db.transaction();
  const q=repository(db,tx);
  try{
    const schema='legado_titulos_'+randomUUID().replaceAll('-','');
    await db.query('CREATE SCHEMA '+schema,{transaction:tx});
    await db.query('SET LOCAL search_path TO '+schema,{transaction:tx});
    const dir=new URL('../migrations/',import.meta.url);
    async function apply(files){
      for(const file of files){
        await db.query(await readFile(new URL(file,dir),'utf8'),{transaction:tx});
        if(file.startsWith('001')){
          await q("INSERT INTO perfis VALUES ('Administrador') RETURNING nome");
        }
      }
    }
    const files=(await readdir(dir)).sort();
    await apply(files.filter(file=>file<'011'));
    const [group]=await q("INSERT INTO grupos_financeiros(nome) VALUES('Legado') RETURNING id");
    const [user]=await q("INSERT INTO usuarios(login,nome,hash) VALUES('LEGADO','Ator','fixture') RETURNING id");
    const [type]=await q('SELECT id FROM tipos_conta WHERE grupo_id=$1 ORDER BY id LIMIT 1',[group.id]);
    const [method]=await q('SELECT id FROM tipos_pagamento WHERE grupo_id=$1 AND NOT exige_cartao ORDER BY id LIMIT 1',[group.id]);
    const [account]=await q("INSERT INTO contas_financeiras(grupo_id,tipo_id,nome,titular) VALUES($1,$2,'Conta','Titular') RETURNING id",[group.id,type.id]);
    const op=async tipo=>(await q(`INSERT INTO operacoes_financeiras(grupo_id,chave,assinatura,tipo,criado_por)
      VALUES($1,$2,$3,$3,$4) RETURNING id`,[group.id,randomUUID(),tipo,user.id]))[0].id;
    const origin=await op('lancar'),settlement=await op('liquidar');
    const [doc]=await q(`INSERT INTO lancamentos_financeiros(grupo_id,operacao_id,natureza,descricao,ocorrencia,competencia,valor,conta_id,pagamento_id,previsto)
      VALUES($1,$2,'Despesa','Legado','2024-01-01','2024-01-01',100,$3,$4,false) RETURNING id`,[group.id,origin,account.id,method.id]);
    const [part]=await q("INSERT INTO parcelas(grupo_id,documento_id,numero,vencimento,valor) VALUES($1,$2,1,'2024-02-01',100) RETURNING id",
      [group.id,doc.id]);
    await q(`INSERT INTO liquidacoes(grupo_id,parcela_id,operacao_id,conta_id,data,valor,desconto)
      VALUES($1,$2,$3,$4,'2024-01-20',35,5) RETURNING id`,[group.id,part.id,settlement,account.id]);
    await q(`INSERT INTO movimentacoes_conta(grupo_id,conta_id,natureza,data_efetiva,valor,criado_por,operacao_id)
      VALUES($1,$2,'pagamento','2024-01-20',-35,$3,$4) RETURNING id`,[group.id,account.id,user.id,settlement]);
    const ledger=()=>q('SELECT id,conta_id,valor,operacao_id FROM movimentacoes_conta ORDER BY id');
    const position=()=>q('SELECT id,baixado,pendente FROM parcelas_posicao ORDER BY id');
    const before=await ledger(),oldPosition=await position();
    await apply(files.filter(file=>file>='011'&&file<'021'));
    const [wish]=await q("INSERT INTO objetivos(grupo_id,tipo,descricao,data,valor) VALUES($1,'desejo','Legado','2024-02-01',100) RETURNING id",[group.id]);
    const [saved]=await q(`INSERT INTO objetivos(grupo_id,tipo,descricao,data,valor,origem_id,documento_id,fotografia)
      VALUES($1,'simulacao','Legado','2024-02-01',100,$2,$3,$4) RETURNING id`,[group.id,wish.id,doc.id,'{"versao_motor":1}']);
    const snapshot=await q('SELECT id,tipo,origem_id,documento_id,fotografia FROM objetivos ORDER BY id');
    await apply(files.filter(file=>file>='021'&&file<'023'));
    const [category]=await q("SELECT id FROM categorias WHERE grupo_id=$1 AND natureza='Despesa' ORDER BY id LIMIT 1",[group.id]);
    await q(`INSERT INTO planos(grupo_id,tipo,descricao,data,conta_id,categoria_id,valor,reservado,historico,normal,critico)
      VALUES ($1,'previsao','Compra futura','2024-03-10',$2,$3,150,0,0,70,90) RETURNING id`,[group.id,account.id,category.id]);
    const [card]=await q(`INSERT INTO cartoes_credito(grupo_id,nome,titular,final,limite,fechamento,vencimento,conta_id)
      VALUES($1,'Cartão legado','Titular','8531',3000,22,7,$2) RETURNING id`,[group.id,account.id]);
    await q(`INSERT INTO faturas_cartao(grupo_id,cartao_id,competencia,inicio,fechamento,vencimento,regra_dia,
        valor_informado,valor_confirmado,categoria_consolidada_id)
      VALUES($1,$2,'2024-02-01','2024-01-22','2024-02-22','2024-03-07','Próximo ciclo',420,420,$3)
      RETURNING id`,[group.id,card.id,category.id]);
    const legacy=()=>q("SELECT id,tipo,data,conta_id,categoria_id,valor,reservado,historico,versao FROM planos ORDER BY id");
    async function financial(){
      const data={};
      for(const table of ['lancamentos_financeiros','parcelas','faturas_cartao','cartoes_credito','liquidacoes',
        'eventos_fatura','movimentacoes_conta','titulos_financeiros_posicao']){
        data[table]=await q(`SELECT * FROM ${table} ORDER BY id`);
      }
      return data;
    }
    const oldForecast=await legacy(),realBefore=await financial();
    await apply(files.filter(file=>file>='023'));
    assert.deepEqual(await legacy(),oldForecast);
    assert.deepEqual(await financial(),realBefore);
    assert.deepEqual(await q("SELECT natureza,periodicidade,margem,situacao FROM planos"),
      [{natureza:'Despesa',periodicidade:'unica',margem:0,situacao:'Ativa'}]);
    assert.deepEqual(await q('SELECT id,tipo,origem_id,documento_id,fotografia FROM objetivos ORDER BY id'),snapshot);
    assert.deepEqual(await q('SELECT registrado_em,detalhes_decision FROM objetivos WHERE id=$1',[saved.id]),
      [{registrado_em:null,detalhes_decision:null}]);
    assert.deepEqual(await ledger(),before);assert.deepEqual(await position(),oldPosition);
    const [settings]=await q('SELECT saldo_disponivel,consolidar,projetar FROM contas_financeiras WHERE id=$1',[account.id]);
    assert.deepEqual(settings,{saldo_disponivel:true,consolidar:true,projetar:true});
    const [row]=await q('SELECT principal,valor,desconto,pagamento_id,operacao_id FROM liquidacoes');
    assert.deepEqual(row,{principal:'40.00',valor:'35.00',desconto:'5.00',pagamento_id:method.id,operacao_id:settlement});
  }finally{
    await tx.rollback();
    await db.close();
  }
});


