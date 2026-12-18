import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {database,repository} from '../config.js';
import {appFor} from '../server.js';
import {setup} from '../setup.js';
import {calendario,dataDoMes,mesReferenciaFatura,referenciaFaturaSql} from '../ciclos.js';
import {invoiceMonthLabel} from '../../frontend/invoiceReference.js';

const hoje=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
const monthAfter=offset=>{
  const d=new Date(hoje().slice(0,7)+'-01T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth()+offset);
  return d.toISOString().slice(0,7);
};
const monthLabel=month=>{
  const label=new Intl.DateTimeFormat('pt-BR',{month:'long',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z'));
  return label[0].toUpperCase()+label.slice(1)+'/'+month.slice(0,4);
};

test('Calendário civil preserva as fronteiras de corte e identifica parcelas pelo vencimento',async()=>{
  const card={id:1,fechamento:25,vencimento:8,no_fechamento:'Ciclo atual'};
  const cal=await calendario(async()=>[],1,card);
  assert.equal(cal.competencia('2027-02-24'),'2027-02');
  assert.equal(cal.competencia('2027-02-25'),'2027-02');
  assert.equal(cal.competencia('2027-02-26'),'2027-03');
  const next=await calendario(async()=>[],1,{...card,no_fechamento:'Próximo ciclo'});
  assert.equal(next.competencia('2027-02-25'),'2027-03');
  assert.equal(cal.porReferencia('2028-01').competencia,'2027-12-01');
  assert.equal((await calendario(async()=>[],1,{...card,fechamento:3,vencimento:10})).porReferencia('2027-03').vencimento,'2027-03-10');
  assert.deepEqual(['2027-01','2027-02','2028-02','2027-04'].map(month=>dataDoMes(month,31)),
    ['2027-01-31','2027-02-28','2028-02-29','2027-04-30']);
  const stored={id:'1',competencia:'2027-02-01',fechamento:'2027-02-27',vencimento:'2027-03-08'};
  const changed=await calendario(async()=>[stored],1,{...card,fechamento:3,vencimento:10});
  assert.equal(changed.porReferencia('2027-03'),stored);
  assert.throws(()=>changed.porReferencia('2027-02'),/já existe com vencimento em outro mês/);
  const ambiguous=await calendario(async()=>[stored,{id:'2',competencia:'2027-03-01',vencimento:'2027-03-25'}],1,card);
  assert.throws(()=>ambiguous.porReferencia('2027-03'),/mais de uma fatura/);
});

test('Referência civil e rótulo em português cobrem meses consecutivos, virada de ano e dados inválidos',()=>{
  for(const [day,reference,label] of [
    ['2023-01-01','2023-01','Janeiro/2023'],
    ['2027-03-08','2027-03','Março/2027'],
    ['2027-03-10','2027-03','Março/2027'],
    ['2027-04-08','2027-04','Abril/2027'],
    ['2028-01-08','2028-01','Janeiro/2028'],
    ['2028-02-29','2028-02','Fevereiro/2028'],
  ]){
    assert.equal(mesReferenciaFatura(day),reference);
    assert.equal(invoiceMonthLabel(reference),label);
  }
  for(const invalid of [null,undefined,'infinity','0999-12-31','2027-02-29','2027-04-31','2027-13-01']){
    assert.equal(mesReferenciaFatura(invalid),null);
  }
  assert.equal(invoiceMonthLabel(null),'Referência indisponível');
  for(const invalid of [undefined,'','2027-03-08','2027-13']){
    assert.equal(invoiceMonthLabel(invalid),'Referência inválida na resposta');
  }
});

test('Faturas consolidadas preservam a obrigação do ciclo, o caixa e a composição',async t=>{
  process.env.ADMIN_PASSWORD='Teste-local-Monetta_test';
  await setup('Monetta_test');
  const db=database('Monetta_test'),q=repository(db),server=appFor(db).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));await db.close();});
  const family=async()=> (await q("INSERT INTO grupos_financeiros(nome) VALUES('Validação de faturas') RETURNING id"))[0].id;
  const group=await family();
  const logins=new Map();
  async function client(role,familyId=group){
    const login=randomUUID().toUpperCase();
    if(familyId===group)logins.set(role,login);
    const [user]=await q(`INSERT INTO usuarios(login,nome,hash,trocar_senha)
      SELECT $1,$2,hash,false FROM usuarios WHERE login='ADMIN' RETURNING id`,[login,role]);
    await q('INSERT INTO usuarios_grupos VALUES($1,$2,$3,true) RETURNING usuario_id',[user.id,familyId,role]);
    let cookie;
    async function api(path,method='GET',body,expected=200){
      const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/v1/'+path,{
        method,headers:{origin:process.env.WEB_ORIGIN,cookie:cookie??'','content-type':'application/json'},body:body&&JSON.stringify(body),
      });
      const result=await response.json();
      assert.ok([expected].flat().includes(response.status),method+' '+path+' → '+response.status+' '+JSON.stringify(result));
      if(response.headers.has('set-cookie'))cookie=response.headers.get('set-cookie').split(';')[0];
      return [200,201].includes(response.status)?result:response.status;
    }
    await api('login','POST',{login,senha:process.env.ADMIN_PASSWORD});
    return api;
  }
  const [api,operator,reader,other]=await Promise.all([
    client('Administrador'),client('Financeiro'),client('Consulta'),client('Administrador',await family()),
  ]);
  const catalog=(name,method='GET',body)=>api('cadastros/'+name,method,body);
  const [categories,payment,types]=await Promise.all(['categorias','tipos_pagamento','tipos_conta'].map(k=>catalog(k+'/opcoes')));
  const [category,second]=categories.filter(c=>c.natureza==='Despesa');
  const credit=payment.find(p=>p.exige_cartao),debit=payment.find(p=>!p.exige_cartao);
  const account=await catalog('contas_financeiras','POST',{nome:'Conta',titular:'Titular',tipo_id:types.find(t=>!t.beneficio).id,
    data_inicial:'2020-01-01',saldo_inicial:'5000',chave:randomUUID(),projetar:true});
  const bank=await catalog('bancos','POST',{nome:'Nubank de teste'});
  const card=await catalog('cartoes_credito','POST',{nome:'Cartão híbrido',titular:'Titular',final:'0123',limite:'10000',
    fechamento:25,vencimento:5,categoria_consolidada_id:category.id,banco_id:bank.id});
  assert.equal(card.modalidade,'Híbrido');
  assert.equal(card.conta_id,null);
  const cycle=(m,as=api)=>as('cartoes/'+card.id+'/ciclo?competencia='+m);
  const list=()=>api('cartoes/faturas');
  const titleList=()=>api('financeiro/contas-a-pagar');
  const cmd=(action,body,expected,as=api)=>as('financeiro/'+action,'POST',{chave:randomUUID(),...body},expected);
  const post=async(m,valor,extra={},expected=200,as=api)=>{
    const f=await cycle(m);
    return cmd('salvar_fatura',{cartao_id:card.id,competencia:m,tipo:'Confirmado',
      revisao:f.revisao,detalhado:f.detalhado,valor,...extra},expected,as);
  };
  const launch=(request)=>cmd('lancar',request);
  const purchase=async(date,valor,quantidade=1,more={})=>{
    const payload={descricao:'Compra no cartão',natureza:'Despesa',valor,ocorrencia:date,competencia:date,
      quantidade,cartao_id:card.id,pagamento_id:credit.id,rateios:[{categoria_id:category.id,valor}],...more};
    const plan=await api('cartoes/previa','POST',payload);
    return {...payload,previa:plan.map(p=>[p.competencia,p.vencimento,p.valor,p.fechamento])};
  };

  await t.test('Consolidada sem compras e pagamento idempotente, parcial e integral, com estorno e anexo',async()=>{
    const result=await post('2024-01','1850',{},200,operator),item=await cycle('2024-01');
    assert.equal(result.id,item.id);
    assert.equal(item.mes_referencia,'2024-02');
    assert.equal(item.complemento,'1850.00');
    assert.equal(item.saldo,'1850.00');
    assert.equal((await titleList()).filter(t=>t.fatura_id===item.id).length,1);
    assert.deepEqual(await other('cartoes/faturas'),[]);
    assert.equal(await other('cartoes/faturas/'+item.id+'/detalhes','GET',undefined,404),404);
    await post('2024-01','1800',{justificativa:'Revisão da fatura'},403,reader);
    assert.ok((await reader('cartoes/faturas')).find(f=>f.id===item.id));
    await cmd('conciliar_fatura',{fatura_id:item.id,revisao:item.revisao,total_conferido:'1850'});
    assert.equal((await cycle('2024-01')).conciliacao,'Conciliada');
    const saldo=async()=> (await api('financeiro/extrato?conta='+account.id)).saldo;
    const paymentBody={fatura_id:item.id,data:hoje(),conta_id:account.id,pagamento_id:debit.id,valor:'750',
      chave:randomUUID(),anexo:{nome:'comprovante.txt',formato:'text/plain',conteudo:Buffer.from('Pagamento parcial').toString('base64')}};
    const [a,b]=await Promise.all([cmd('pagar_fatura',paymentBody,200,operator),cmd('pagar_fatura',paymentBody)]);
    assert.equal(a.id,b.id);assert.equal(await saldo(),'4250.00');
    assert.equal((await cycle('2024-01')).situacao_financeira,'Parcialmente paga');
    await cmd('pagar_fatura',{...paymentBody,anexo:undefined,chave:randomUUID(),valor:'1100.01'},409);
    await cmd('pagar_fatura',{...paymentBody,anexo:undefined,chave:randomUUID(),valor:'1100'});
    const paid=await cycle('2024-01');
    assert.equal(paid.situacao_financeira,'Paga');assert.equal(await saldo(),'3150.00');
    assert.equal(paid.mes_referencia,'2024-02');
    await post('2024-01','1849',{justificativa:'Valores atualizados'},409);
    await cmd('reverter_pagamento',{evento_id:a.id,data:hoje(),descricao:'Conta incorreta'});
    assert.equal((await cycle('2024-01')).saldo,'750.00');assert.equal(await saldo(),'3900.00');
    const details=await api('cartoes/faturas/'+item.id+'/detalhes');
    assert.equal(details.anexos.length,1);assert.equal(details.anexos[0].evento_id,a.id);
    assert.ok(details.historico.some(event=>event.operacao==='reverter_pagamento'));
    const download=await reader('cartoes/faturas/anexos/'+details.anexos[0].id);
    assert.equal(Buffer.from(download.conteudo,'base64').toString(),'Pagamento parcial');
    await other('cartoes/faturas/anexos/'+details.anexos[0].id,'GET',undefined,404);
    await cmd('remover_anexo_fatura',{anexo_id:details.anexos[0].id},403,reader);
    await cmd('remover_anexo_fatura',{anexo_id:details.anexos[0].id});
    assert.equal((await api('cartoes/faturas/'+item.id+'/detalhes')).anexos.length,0);
  });

  await t.test('Híbrida preserva total e rateio, sinaliza excesso e aceita ajuste identificado',async()=>{
    const doc=await launch(await purchase('2024-02-20','1500',2));
    const first=await cycle('2024-02');
    assert.equal(first.detalhado,'750.00');
    assert.equal((await cycle('2024-03')).detalhado,'750.00');
    const rateios=[{categoria_id:category.id,valor:'600'},{categoria_id:second.id,valor:'500'}];
    await post('2024-02','1850',{rateios:[{...rateios[0],valor:'599'}]},400);
    await post('2024-02','1850',{rateios});
    let item=await cycle('2024-02');
    assert.equal(item.total,'1850.00');assert.equal(item.complemento,'1100.00');
    assert.equal((await titleList()).filter(t=>t.fatura_id===item.id)[0].valor,'1850.00');
    await launch(await purchase('2024-02-22','200'));
    item=await cycle('2024-02');
    assert.equal(item.detalhado,'950.00');assert.equal(item.complemento,'900.00');assert.equal(item.total,'1850.00');
    assert.equal(item.revisar_rateio,true);assert.equal(item.rateios[0].valor,'600.00');
    const current=await api('financeiro/documentos/'+doc.id);
    const modified=await purchase('2024-02-20','1700',2);
    await cmd('alterar_documento',{...modified,id:doc.id,versao:current.versao});
    assert.equal((await cycle('2024-03')).detalhado,'850.00');
    item=await cycle('2024-02');
    assert.equal(item.complemento,'800.00');
    const [consumo]=await q('SELECT sum(valor) AS valor FROM faturas_consumo_consolidado WHERE grupo_id=$1 AND competencia=$2',[group,'2024-02-01']);
    assert.equal(consumo.valor,'800.00');
    await launch(await purchase('2024-02-24','900'));
    item=await cycle('2024-02');
    assert.equal(item.divergente,true);assert.equal(item.total,'1850.00');assert.equal(Number(item.complemento),0);
    await post('2024-02','1850',{justificativa:'Fatura do emissor'},409);
    await post('2024-02','1850',{tipo:'Rascunho',justificativa:'Há crédito pendente'});
    await cmd('pagar_fatura',{fatura_id:item.id,data:hoje(),conta_id:account.id,valor:'1'},409);
    await cmd('ajustar_fatura',{cartao_id:card.id,competencia:'2024-02',tipo:'Crédito',valor:'100',data:'2024-02-24',descricao:'Crédito concedido'});
    await post('2024-02','1850',{justificativa:'Crédito conferido'});
    item=await cycle('2024-02');
    assert.equal(item.detalhado,'1850.00');assert.equal(Number(item.complemento),0);assert.equal(item.divergente,false);
    assert.ok((await api('cartoes/faturas/'+item.id+'/detalhes')).historico.some(e=>e.operacao==='composicao_fatura'));
    await post('2024-03','850');
    assert.equal(Number((await cycle('2024-03')).complemento),0);
    const updated=await api('financeiro/documentos/'+doc.id);
    await cmd('mover_parcela_fatura',{fatura_id:item.id,parcela_id:updated.parcelas[0].id,competencia:'2024-04',justificativa:'Processamento pelo emissor'});
    assert.equal((await cycle('2024-04')).detalhado,'850.00');
    assert.equal((await cycle('2024-02')).total,'1850.00');
    await cmd('estado_fatura',{fatura_id:item.id,estado:'Fechada',total_conferido:'1850',descricao:'Fechamento conferido'});
    await cmd('refinanciar_fatura',{fatura_id:item.id,competencia:'2024-05',quantidade:2,encargos:'50',data:'2024-04-06',descricao:'Renegociação explícita'});
    assert.equal((await cycle('2024-02')).saldo,'0.00');
    assert.equal((await cycle('2024-05')).total,'950.00');
    assert.equal((await cycle('2024-06')).total,'950.00');
    await post('2024-05','950');
    assert.equal((await cycle('2024-05')).total,'950.00');
    const creditCycle=await cmd('ajustar_fatura',{cartao_id:card.id,competencia:'2024-11',tipo:'Crédito',valor:'50',data:'2024-11-24',descricao:'Crédito concedido'});
    assert.ok(creditCycle.id);
    const source=await cycle('2024-11');
    await cmd('transferir_credito',{fatura_id:source.id,competencia:'2024-12',valor:'50',data:'2024-12-05',descricao:'Crédito para o próximo ciclo'});
    await launch(await purchase('2024-12-20','150'));
    assert.equal((await cycle('2024-12')).detalhado,'100.00');
    await post('2024-12','100');
    assert.equal((await cycle('2024-12')).total,'100.00');
  });

  await t.test('Previsões em lote, virada, projeção sem duplicidade e confirmação concorrente',async()=>{
    const m=monthAfter(1),next=monthAfter(2),estimate=monthAfter(3);
    await launch(await purchase(m+'-20','500',2));
    const initial=await cycle(m);
    await cmd('prever_faturas',{cartao_id:card.id,previsoes:[
      {competencia:m,valor:'750',revisao:initial.revisao},{competencia:next,valor:'100',revisao:0},
      {competencia:estimate,valor:'225',revisao:0},
    ]});
    const predicted=await cycle(m);
    assert.equal(predicted.total,'250.00');assert.equal(predicted.total_projetado,'750.00');
    assert.equal((await cycle(next)).divergente,true);
    const standalone=await cycle(estimate);
    assert.ok(!(await titleList()).some(t=>t.fatura_id===standalone.id));
    const planning=await api('financeiro/planejamento');
    assert.equal(planning.calendario.find(e=>e.id==='fatura-'+standalone.id).valor,'-225.00');
    assert.equal(planning.calendario.find(e=>e.id==='fatura-'+predicted.id).valor,'-750.00');
    let projected=await api('financeiro/projecao?de='+m+'-01&ate='+monthAfter(4)+'-01');
    assert.equal(projected.proximos.find(x=>x.id==='fatura-'+predicted.id).saldo,'750.00');
    const request={cartao_id:card.id,competencia:m,tipo:'Confirmado',valor:'700',revisao:predicted.revisao,detalhado:predicted.detalhado};
    const outcomes=await Promise.all([cmd('salvar_fatura',request,[200,409]),cmd('salvar_fatura',request,[200,409],operator)]);
    assert.equal(outcomes.filter(x=>x===409).length,1);
    const confirmed=(await list()).filter(x=>x.id===predicted.id);
    assert.equal(confirmed.length,1);assert.equal(confirmed[0].valor_previsto,'750.00');assert.equal(confirmed[0].total,'700.00');
    const classificationPath='cartoes/faturas/'+predicted.id+'/classificacao-previsoes';
    const originalClassification=await api(classificationPath);
    assert.equal(originalClassification.complemento,'450.00');
    const classification={fatura_id:predicted.id,versao:originalClassification.versao,itens:[
      {categoria_id:second.id,competencia:m+'-01',valor:'300.00'}
    ]};
    await cmd('classificar_fatura_previsoes',{...classification,itens:[{...classification.itens[0],valor:'450.01'}]},400);
    await cmd('classificar_fatura_previsoes',classification);
    assert.equal((await api(classificationPath)).restante,'150.00');
    await cmd('classificar_fatura_previsoes',classification,409);
    assert.equal((await cycle(m)).total,'700.00');
    assert.equal((await cycle(m)).detalhado,'250.00');
    const expenseForecast=await cmd('planejar',{tipo:'previsao',categoria_id:second.id,cartao_id:card.id,
      restringir_consumo:true,data:m+'-26',descricao:'Complemento gerencial no cartão',valor:'500.00'});
    const projectedPlan=await api('financeiro/planejamento');
    const matched=projectedPlan.planos.find(item=>item.id===expenseForecast.id);
    assert.equal(matched.realizado,'300.00');
    assert.equal(matched.complemento,'200.00');
    assert.equal(matched.itens_consumo[0].fatura_id,predicted.id);
    assert.deepEqual(projectedPlan.calendario.filter(item=>item.previsao_id===expenseForecast.id)
      .map(item=>[item.data,item.competencia,item.valor]),[[monthAfter(3)+'-05',m+'-01','-200.00']]);
    projected=await api('financeiro/projecao?de='+m+'-01&ate='+monthAfter(4)+'-01');
    assert.equal(projected.proximos.find(x=>x.id==='fatura-'+predicted.id).saldo,'700.00');
    const january=(await purchase('2025-12-26','10')).previa[0];
    assert.deepEqual(january.slice(0,2),['2026-01-01','2026-02-05']);
    const invalid=await cycle(next);
    await cmd('cancelar_fatura_consolidada',{fatura_id:invalid.id,revisao:invalid.revisao,justificativa:'Previsão descartada'});
    assert.equal((await cycle(next)).total,'250.00');
    assert.equal((await cycle(next)).valor_previsto,null);
  });

  await t.test('Contas a pagar inclui R$ 4.705,55 do BB apenas no mês de vencimento',async()=>{
    const bb=await catalog('cartoes_credito','POST',{nome:'BB',titular:'Titular',final:'0108',limite:'10000',
      fechamento:25,vencimento:8,categoria_consolidada_id:category.id,conta_id:account.id});
    const saved=await cmd('salvar_fatura',{cartao_id:bb.id,competencia:'2026-12',tipo:'Confirmado',
      valor:'4705.55',revisao:0,detalhado:'0.00',fechamento:'2026-12-25',vencimento:'2027-01-08'});
    const snapshot=()=>q('SELECT to_jsonb(f) AS dados FROM faturas_cartao f WHERE id=$1',[saved.id]);
    const before=await snapshot();
    const path='financeiro/contas-a-pagar?vencimentoDe=';
    const december=await api(path+'2026-12-01&vencimentoAntes=2027-01-01');
    const january=await api(path+'2027-01-01&vencimentoAntes=2027-02-01');
    assert.equal(december.some(row=>row.fatura_id===saved.id),false);
    assert.deepEqual(january.filter(row=>row.fatura_id===saved.id)
      .map(row=>[row.descricao,row.competencia,row.vencimento,row.saldo,row.situacao]),
    [['Fatura · BB · 01/2027','2026-12-01','2027-01-08','4705.55','Pendente']]);
    assert.deepEqual(await snapshot(),before);
  });

  await t.test('Referência por vencimento preserva o ciclo legado, a composição e o caixa',async()=>{
    const bb=await catalog('cartoes_credito','POST',{nome:'Banco do Brasil',titular:'Titular',final:'2708',limite:'10000',
      fechamento:25,vencimento:8,categoria_consolidada_id:category.id,conta_id:account.id});
    const preview=await api('cartoes/'+bb.id+'/ciclo?mes_referencia=2027-03');
    assert.equal(preview.fechamento,'2027-02-25');
    const compra=await purchase('2027-02-23','1500',3,{cartao_id:bb.id});
    assert.deepEqual(compra.previa.map(part=>part[1]),['2027-03-08','2027-04-08','2027-05-08']);
    const doc=await launch(compra);
    const [firstPart]= (await api('financeiro/documentos/'+doc.id)).parcelas;
    const saved=await cmd('salvar_fatura',{cartao_id:bb.id,competencia:'2027-02',tipo:'Confirmado',
      valor:'2405.55',revisao:0,detalhado:'500.00',fechamento:'2027-02-27',vencimento:'2027-03-08'});
    assert.equal(saved.id,firstPart.fatura_id);
    const snapshot=()=>q(`SELECT to_jsonb(f) AS fatura,
      (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM parcelas p WHERE p.documento_id=$2) AS parcelas,
      (SELECT to_jsonb(d) FROM lancamentos_financeiros d WHERE d.id=$2) AS compra,
      (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.id) FROM eventos_fatura e WHERE e.grupo_id=f.grupo_id) AS eventos,
      (SELECT jsonb_agg(to_jsonb(m) ORDER BY m.id) FROM movimentacoes_conta m WHERE m.grupo_id=f.grupo_id) AS movimentos
      FROM posicao_faturas f WHERE f.id=$1`,[saved.id,doc.id]);
    const before=await snapshot();
    const selected=await api('cartoes/'+bb.id+'/ciclo?mes_referencia=2027-03');
    assert.equal(selected.id,saved.id);
    assert.equal(selected.mes_referencia,'2027-03');
    assert.equal(selected.competencia,'2027-02-01');
    assert.equal(selected.fechamento,'2027-02-27');
    assert.equal(selected.total,'2405.55');
    assert.equal(selected.complemento,'1905.55');
    assert.equal((await api('cartoes/faturas?vencimentoDe=2027-03-01&vencimentoAntes=2027-04-01')).filter(row=>row.id===saved.id).length,1);
    assert.equal((await api('cartoes/faturas?vencimentoDe=2027-02-01&vencimentoAntes=2027-03-01')).some(row=>row.id===saved.id),false);
    assert.equal((await api('cartoes/faturas?fechamentoDe=2027-02-01&fechamentoAntes=2027-03-01')).some(row=>row.id===saved.id),true);
    const march=await api('financeiro/central?de=2027-03-01&ate=2027-03-31');
    assert.equal(march.rows.filter(row=>row.fatura_id===saved.id).length,1);
    assert.equal(march.rows.find(row=>row.fatura_id===saved.id).mes_referencia,'2027-03');
    assert.equal((await api('financeiro/central?de=2027-02-01&ate=2027-02-28')).rows.some(row=>row.fatura_id===saved.id),false);
    assert.deepEqual(await snapshot(),before);
    const yesterday=new Date(Date.parse(hoje())-86400000).toISOString().slice(0,10);
    const paidOn=yesterday<'2027-02-28'?yesterday:'2027-02-28';
    const paymentFilter='cartoes/faturas?'+new URLSearchParams({pagamentoDe:paidOn,pagamentoAte:paidOn});
    assert.equal(saved.mes_referencia,'2027-03');
    assert.equal((await list()).find(row=>row.id===saved.id).mes_referencia,'2027-03');
    assert.equal((await titleList()).find(row=>row.fatura_id===saved.id).mes_referencia,'2027-03');
    assert.equal((await api('cartoes/faturas/'+saved.id+'/detalhes')).mes_referencia,'2027-03');
    const panel=await api('cartoes/'+bb.id+'/painel');
    assert.equal(panel.faturas.find(row=>row.id===saved.id).mes_referencia,'2027-03');
    assert.deepEqual(panel.parcelas.filter(row=>row.documento_id===doc.id).map(row=>row.mes_referencia_fatura),
      ['2027-03','2027-04','2027-05']);
    assert.equal(firstPart.mes_referencia_fatura,'2027-03');
    assert.deepEqual(await q(`SELECT ${referenciaFaturaSql('d')} AS referencia FROM
      (VALUES (NULL::date),(DATE 'infinity'),(DATE '10000-01-01'),(DATE '2027-03-08')) AS datas(d)`),
    [{referencia:null},{referencia:null},{referencia:null},{referencia:'2027-03'}]);
    const payment=await cmd('pagar_fatura',{fatura_id:saved.id,valor:'100',data:paidOn,conta_id:account.id});
    const during=await api(paymentFilter);
    assert.equal(during.find(row=>row.id===saved.id).saldo,'2305.55');
    assert.equal(during.find(row=>row.id===saved.id).mes_referencia,'2027-03');
    await cmd('reverter_pagamento',{evento_id:payment.id,data:hoje(),descricao:'Estorno de teste'});
    assert.equal((await api(paymentFilter)).some(row=>row.id===saved.id),false);
    const realized=async date=>(await api('financeiro/contas-a-pagar?'+new URLSearchParams({
      titulo:'fatura-'+saved.id,realizacao:'1',realizacaoDe:date,realizacaoAte:date,
    })))[0]?.liquidado_periodo;
    assert.equal(await realized(paidOn),'100.00');
    assert.equal(await realized(hoje()),'-100.00');
    assert.deepEqual(await q('SELECT id FROM faturas_cartao WHERE cartao_id=$1 AND competencia=$2',[bb.id,'2027-02-01']),[{id:saved.id}]);
  });

  await t.test('Interface de faturas no Edge em tema escuro e largura móvel',{skip:!process.env.CHROME_PATH},async t=>{
    const origin=process.env.WEB_ORIGIN;
    const web=await createServer({configFile:false,root:'frontend',logLevel:'error',server:{host:'127.0.0.1',port:0,
      watch:null,hmr:false,proxy:{'/api':'http://127.0.0.1:'+server.address().port}}});
    await web.listen();
    process.env.WEB_ORIGIN='http://127.0.0.1:'+web.httpServer.address().port;
    t.after(async()=>{process.env.WEB_ORIGIN=origin;await web.close();});
    const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    page.setDefaultTimeout(12000);
    const problems=[];
    page.on('pageerror',error=>problems.push(error.message));
    const route='/movimentacoes/faturas-cartoes',url=process.env.WEB_ORIGIN+route;
    async function signIn(p,role,target,expected=p.getByRole('heading',{name:'Faturas de Cartões',exact:true})){
      await p.goto(target);
      await p.getByLabel('Login').fill(logins.get(role));
      await p.locator('input[name=senha]').fill(process.env.ADMIN_PASSWORD);
      await p.getByRole('button',{name:'Confirmar'}).click();
      await expected.waitFor();
    }
    await signIn(page,'Financeiro',url);
    assert.equal(await page.getByRole('link',{name:'Faturas de Cartões',exact:true}).getAttribute('aria-current'),'page');
    const mainGrid=page.getByRole('grid',{name:'Faturas de Cartões'});
    const reference=page.getByRole('group',{name:'Filtro rápido · Mês de referência'}).getByLabel('Mês de referência',{exact:true});
    const bbInvoice=mainGrid.getByRole('row').filter({hasText:'Banco do Brasil'});
    await reference.fill('2027-03');
    await bbInvoice.getByText('R$ 2.405,55',{exact:true}).first().waitFor();
    await bbInvoice.getByText('Março/2027',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Exportar',exact:true}).first().click();
    const exportDialog=page.getByRole('dialog',{name:'Exportar dados'});
    const [download]=await Promise.all([page.waitForEvent('download'),exportDialog.getByRole('button',{name:'Exportar',exact:true}).click()]);
    const csv=await readFile(await download.path(),'utf8');
    assert.match(csv,/Mês de referência/);
    assert.match(csv,/Banco do Brasil[^\r\n]+Março\/2027/);
    await reference.fill('2027-02');
    await bbInvoice.waitFor({state:'hidden'});
    await page.getByRole('button',{name:'Filtros',exact:true}).click();
    const closingFilter=page.getByRole('dialog',{name:'Filtros'});
    await closingFilter.getByLabel('Fechamento inicial').fill('2027-02-01');
    await closingFilter.getByLabel('Fechamento final').fill('2027-02-28');
    await closingFilter.getByRole('button',{name:'Aplicar filtros'}).click();
    assert.equal(await page.getByRole('checkbox',{name:'Exibir todos os registros'}).isChecked(),true);
    await bbInvoice.getByText('Março/2027',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Limpar filtros da tela'}).click();
    await page.getByRole('checkbox',{name:'Exibir todos os registros'}).check();
    const search=page.getByRole('combobox',{name:'Pesquisa com tags'});
    await search.fill('"Banco do Brasil"');
    await search.press('Enter');
    const referenceHeader=mainGrid.getByRole('columnheader',{name:/Mês de referência/});
    await referenceHeader.getByText('Mês de referência',{exact:true}).click();
    await referenceHeader.and(mainGrid.locator('[aria-sort="ascending"]')).waitFor();
    const referenceCells=bbInvoice.locator('[data-column="mes_referencia"]');
    await referenceCells.getByText('Maio/2027',{exact:true}).waitFor();
    assert.deepEqual(await referenceCells.allTextContents(),['Março/2027','Abril/2027','Maio/2027']);
    const referenceMenu=referenceHeader.getByRole('button',{name:'Menu da coluna Mês de referência'});
    await referenceMenu.click();
    await page.getByRole('menuitem',{name:'Agrupar por esta coluna'}).click();
    const monthGroups=mainGrid.getByRole('button',{name:/grupo Mês de referência:/i});
    await monthGroups.first().waitFor();
    assert.deepEqual((await monthGroups.all()).length,3);
    const groupLabels=await monthGroups.evaluateAll(buttons=>buttons.map(button=>button.getAttribute('aria-label').split(': ')[1]));
    assert.deepEqual(groupLabels,['Março/2027','Abril/2027','Maio/2027']);
    await referenceMenu.click();
    await page.getByRole('menuitem',{name:'Remover agrupamento desta coluna'}).click();
    await search.fill('"Março/2027"');
    await search.press('Enter');
    await bbInvoice.getByText('Abril/2027',{exact:true}).waitFor({state:'hidden'});
    await bbInvoice.getByText('Março/2027',{exact:true}).waitFor();
    await search.fill('*');
    await search.press('Enter');
    await page.getByRole('checkbox',{name:'Exibir todos os registros'}).uncheck();
    await reference.fill('2027-02');
    await bbInvoice.waitFor({state:'hidden'});
    await page.getByRole('button',{name:'Mês atual',exact:true}).click();
    const forecastMonth=monthAfter(8);
    const forecastReference=monthAfter(9);
    const forecast=await cmd('salvar_fatura',{cartao_id:card.id,competencia:forecastMonth,tipo:'Previsto',valor:'1456.34',
      revisao:0,detalhado:'0.00'});
    const unlinked=await catalog('cartoes_credito','POST',{nome:'Cartão sem banco',titular:'Titular',final:'0432',limite:'10000',
      fechamento:25,vencimento:5});
    await cmd('salvar_fatura',{cartao_id:unlinked.id,competencia:forecastMonth,tipo:'Previsto',valor:'54.21',revisao:0,detalhado:'0.00'});
    await page.goto(url+'?fatura='+forecast.fatura_id+'&competencia='+forecastReference);
    const forecastDetail=page.getByRole('dialog',{name:'Cartão híbrido · '+monthLabel(forecastReference)});
    await forecastDetail.getByText(/Valor previsto R\$\s*1\.456,34/).waitFor();
    await forecastDetail.getByText('Aguardando confirmação do valor da fatura.').waitFor();
    await forecastDetail.getByRole('button',{name:'Fechar',exact:true}).click();
    const forecastRow=page.getByRole('grid',{name:'Faturas de Cartões'}).getByRole('row').filter({hasText:'Cartão híbrido'});
    await forecastRow.locator('[data-column="valor_ciclo"]').getByText('R$ 1.456,34',{exact:true}).waitFor();
    await forecastRow.locator('[data-column="saldo"]').getByText('A confirmar',{exact:true}).waitFor();
    await page.getByRole('button',{name:/^Filtros/}).click();
    const bankFilter=page.getByRole('dialog',{name:'Filtros'});
    await bankFilter.getByRole('combobox',{name:'Instituição financeira'}).fill('Nubank de teste');
    await page.getByRole('option',{name:'Nubank de teste',exact:true}).click();
    await bankFilter.getByRole('button',{name:'Aplicar filtros'}).click();
    await forecastRow.locator('[data-column="valor_ciclo"]').getByText('R$ 1.456,34',{exact:true}).waitFor();
    await forecastRow.locator('[data-column="situacao_documental"]').getByText('Prevista',{exact:true}).waitFor();
    assert.equal(await page.getByRole('grid',{name:'Faturas de Cartões'}).getByText('Cartão sem banco',{exact:true}).count(),0);
    const longName='Compras familiares e despesas domésticas do cartão compartilhado para compras internacionais';
    const confirmedCard=await catalog('cartoes_credito','POST',{nome:longName,titular:'Titular',final:'0433',
      limite:'10000',fechamento:25,vencimento:5,conta_id:account.id,categoria_consolidada_id:category.id});
    const confirmed=await cmd('salvar_fatura',{cartao_id:confirmedCard.id,competencia:forecastMonth,tipo:'Confirmado',
      valor:'100.00',revisao:0,detalhado:'0.00'});
    await cmd('pagar_fatura',{fatura_id:confirmed.fatura_id,valor:'25.00',data:hoje(),conta_id:account.id});
    await page.goto(process.env.WEB_ORIGIN+'/cartoes/faturas?cartao='+card.id+'&competencia='+forecastReference);
    const cardPeriodFilter=page.getByRole('group',{name:'Filtro rápido · Mês de referência'});
    assert.equal(await cardPeriodFilter.getByLabel('Mês de referência',{exact:true}).inputValue(),forecastReference);
    const cardGrid=page.getByRole('grid',{name:'Faturas',exact:true});
    await cardGrid.getByText('R$ 1.456,34',{exact:true}).waitFor();
    const cardForecast=cardGrid.getByRole('row').filter({hasText:/R\$\s*1\.456,34/});
    await cardForecast.locator('[data-column="situacao"]').getByText('Prevista',{exact:true}).waitFor();
    await cardForecast.locator('[data-column="saldo"]').getByText('A confirmar',{exact:true}).waitFor();
    await cardForecast.locator('[data-column="mes_referencia"]').getByText(monthLabel(forecastReference),{exact:true}).waitFor();
    const cardFilters=page.getByRole('region',{name:'Filtros das faturas'});
    const totals=page.getByRole('region',{name:'Totais das faturas filtradas'});
    const cardPicker=cardFilters.getByRole('combobox',{name:/Meus cartões/});
    const invoiceStatus=cardFilters.getByLabel('Situação',{exact:true});
    await cardPicker.waitFor();
    assert.equal(await page.getByRole('button',{name:'Filtros',exact:true}).count(),0);
    await totals.getByRole('heading',{name:'Totais',exact:true}).waitFor();
    const includeForecast=totals.getByRole('checkbox',{name:'Somar valores a confirmar'});
    assert.equal(await includeForecast.isChecked(),false);
    assert.equal(await totals.getByText('R$ 0,00',{exact:true}).count(),3);
    await includeForecast.check();
    await totals.getByText('R$ 1.456,34',{exact:true}).nth(1).waitFor();
    assert.equal(await totals.getByText('R$ 0,00',{exact:true}).count(),1);
    await includeForecast.uncheck();
    await totals.getByText('R$ 1.456,34',{exact:true}).first().waitFor({state:'hidden'});
    assert.equal(await totals.getByText('R$ 0,00',{exact:true}).count(),3);
    await includeForecast.check();
    await invoiceStatus.selectOption('Paga');
    await cardForecast.waitFor({state:'hidden'});
    await totals.getByText('R$ 1.456,34',{exact:true}).first().waitFor({state:'hidden'});
    assert.equal(await totals.getByText('R$ 0,00',{exact:true}).count(),3);
    await invoiceStatus.selectOption('Prevista');
    await totals.getByText('R$ 1.456,34',{exact:true}).first().waitFor();
    await search.fill('"Sem resultado para faturas"');
    await search.press('Enter');
    await totals.getByText('R$ 1.456,34',{exact:true}).first().waitFor({state:'hidden'});
    assert.equal(await totals.getByText('R$ 0,00',{exact:true}).count(),3);
    await search.fill('*');
    await search.press('Enter');
    await cardPicker.fill('Cartão sem banco');
    await page.getByRole('option',{name:'Cartão sem banco',exact:true}).click();
    await totals.getByText('R$ 54,21',{exact:true}).first().waitFor();
    await cardPicker.fill('Todos os cartões');
    await page.getByRole('option',{name:'Todos os cartões',exact:true}).click();
    await totals.getByText('R$ 1.510,55',{exact:true}).nth(1).waitFor();
    await cardGrid.getByRole('columnheader',{name:'Cartão',exact:true}).waitFor();
    await cardGrid.getByText('Cartão híbrido',{exact:true}).waitFor();
    await cardGrid.getByText('Cartão sem banco',{exact:true}).waitFor();
    const totalsBox=await totals.boundingBox(),gridBox=await cardGrid.boundingBox();
    const [valueBox,paidBox,balanceBox]=await Promise.all(['Valor da fatura','Pago','Saldo a pagar'].map(label=>
      totals.getByText(label,{exact:true}).boundingBox()));
    assert.ok(totalsBox.x<gridBox.x&&valueBox.x===paidBox.x&&paidBox.x===balanceBox.x&&valueBox.y<paidBox.y&&paidBox.y<balanceBox.y);
    await invoiceStatus.selectOption('');
    await totals.getByText('R$ 1.610,55',{exact:true}).waitFor();
    await totals.getByText('R$ 1.585,55',{exact:true}).waitFor();
    await totals.getByText('R$ 25,00',{exact:true}).waitFor();
    await includeForecast.uncheck();
    await totals.getByText('R$ 100,00',{exact:true}).waitFor();
    await totals.getByText('R$ 75,00',{exact:true}).waitFor();
    await totals.getByText('R$ 25,00',{exact:true}).waitFor();
    await includeForecast.check();
    await invoiceStatus.selectOption('Prevista');
    const rowFromAll=cardGrid.getByRole('row').filter({hasText:'Cartão sem banco'});
    await rowFromAll.getByRole('button',{name:/Ações de/}).click();
    await page.getByRole('menuitem',{name:'Conferir itens',exact:true}).click();
    const fromAll=page.getByRole('dialog',{name:'Fatura · '+monthLabel(forecastReference)});
    await fromAll.getByText(/Valor previsto R\$\s*54,21/).waitFor();
    await fromAll.getByRole('button',{name:'Fechar',exact:true}).click();
    const enableDark=page.getByRole('button',{name:'Ativar tema escuro'});
    if(await enableDark.isVisible())await enableDark.click();
    await page.getByRole('button',{name:'Ativar tema claro'}).waitFor();
    await page.setViewportSize({width:390,height:844});
    await cardFilters.getByLabel('Situação',{exact:true}).waitFor();
    await cardPicker.fill('Compras familiares');
    const longOption=page.getByRole('option',{name:longName,exact:true});
    await longOption.waitFor();
    assert.ok(await longOption.evaluate(node=>node.scrollWidth<=node.clientWidth&&getComputedStyle(node).whiteSpace==='normal'));
    assert.ok((await cardPicker.boundingBox()).width>250);
    await cardPicker.press('Escape');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
    await page.setViewportSize({width:1440,height:900});
    await page.goto(url);
    const darkMode=page.getByRole('button',{name:'Ativar tema escuro'});
    const lightMode=page.getByRole('button',{name:'Ativar tema claro'});
    await darkMode.or(lightMode).waitFor();
    if(await lightMode.isVisible())await lightMode.click();
    await darkMode.waitFor();
    const button=page.getByRole('button',{name:'Lançar fatura',exact:true});
    await button.click();
    const dialog=page.getByRole('dialog',{name:'Lançar fatura'});
    await dialog.getByRole('combobox',{name:'Cartão de crédito'}).fill('híbrido');
    await page.getByRole('option',{name:'Cartão híbrido',exact:true}).click();
    const period=monthAfter(6);
    const closingMonth=monthAfter(5);
    await dialog.getByLabel('Mês de referência').fill(period);
    await dialog.getByLabel('Data de fechamento').and(dialog.locator('input[value="'+closingMonth+'-25"]')).waitFor();
    await dialog.getByLabel('Valor total informado (R$)').fill('365,50');
    await dialog.getByText('Total R$ 365,50 · Saldo R$ 365,50').waitFor();
    await dialog.getByRole('button',{name:'Salvar',exact:true}).click();
    await page.getByText(/Fatura salva em .*O filtro de vencimento atual oculta/).waitFor();
    const [created]=await q('SELECT id FROM faturas_cartao WHERE grupo_id=$1 AND cartao_id=$2 AND competencia=$3',[group,card.id,closingMonth+'-01']);
    const detailsUrl=url+'?fatura='+created.id;
    await page.goto(detailsUrl);
    const detail=page.getByRole('dialog',{name:'Cartão híbrido · '+monthLabel(period)});
    await detail.getByRole('grid',{name:'Compras e parcelas'}).waitFor();
    await detail.getByRole('tab',{name:'Histórico'}).click();
    await detail.getByText(/Confirmado · Lançamento de fatura/).waitFor();
    await detail.getByRole('button',{name:'Fechar',exact:true}).click();
    await darkMode.click();
    await lightMode.waitFor();
    await page.setViewportSize({width:390,height:844});
    await page.getByRole('button',{name:'Filtros',exact:true}).click();
    const filter=page.getByRole('dialog',{name:'Filtros'});
    await filter.getByLabel('Vencimento inicial').fill(period+'-01');
    await filter.getByRole('button',{name:'Aplicar filtros'}).click();
    await page.getByRole('button',{name:'Limpar filtros da tela'}).click();
    const periodFilter=page.getByRole('group',{name:'Filtro rápido · Mês de referência'});
    await periodFilter.getByLabel('Mês de referência',{exact:true}).fill(period);
    const found=page.getByRole('grid',{name:'Faturas de Cartões'});
    await found.getByText('R$ 365,50',{exact:true}).first().waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
    await page.route(url=>url.pathname==='/api/v1/cartoes/faturas',route=>route.fulfill({status:503,json:{message:'Consulta de faturas indisponível.'}}),{times:1});
    await page.reload();
    await page.getByText('Lista indisponível.',{exact:true}).first().waitFor();
    await page.reload();
    await page.getByRole('grid',{name:'Faturas de Cartões'}).getByText('Cartão híbrido',{exact:true}).first().waitFor();
    const readonly=await browser.newPage();
    const readonlyDetails=readonly.getByRole('dialog',{name:'Cartão híbrido · '+monthLabel(period)});
    await signIn(readonly,'Consulta',detailsUrl,readonlyDetails);
    await readonlyDetails.getByRole('button',{name:'Fechar',exact:true}).click();
    await readonly.getByRole('grid',{name:'Faturas de Cartões'}).waitFor();
    assert.equal(await readonly.getByRole('button',{name:'Lançar fatura',exact:true}).count(),0);
    await readonly.goto(process.env.WEB_ORIGIN+'/cartoes/faturas?cartao='+card.id+'&competencia='+forecastReference);
    await readonly.getByRole('region',{name:'Filtros das faturas'}).getByLabel('Situação',{exact:true}).waitFor();
    const readonlyTotals=readonly.getByRole('region',{name:'Totais das faturas filtradas'});
    await readonlyTotals.getByRole('checkbox',{name:'Somar valores a confirmar'}).check();
    await readonlyTotals.getByText('R$ 1.456,34',{exact:true}).nth(1).waitFor();
    assert.equal(await readonly.getByRole('button',{name:'Adicionar item',exact:true}).count(),0);
    assert.deepEqual(problems,[]);
  });
});
