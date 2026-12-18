import test from 'node:test';
import assert from 'node:assert/strict';
import {calcularPlano} from '../planejamento.js';
import {abaterCompraPrevista,alocarConsumo,datasRecorrencia,distribuirPrevisao,estimar,recorrenciasVariaveis} from '../previsoes.js';

test('Faixas do orçamento incluem limites exatos e centavos',()=>{
  for(const [realizado,status] of [['70.00','Normal'],['70.01','Atenção'],['90.00','Crítico'],['100.00','Crítico'],['100.01','Excedido']]){
    assert.equal(calcularPlano({tipo:'orcamento',valor:'100',reservado:'0',realizado,compromisso:'0',normal:70,critico:90},100).status,status);
  }
});
test('Cenários alteram somente a estimativa e preservam o piso zero',()=>{
  const plano={tipo:'previsao',valor:'0',reservado:'0',estimativa:'100',realizado:'80',compromisso:'15'};
  assert.deepEqual([90,100,110].map(n=>calcularPlano(plano,n).complemento),['0.00','5.00','15.00']);
  assert.equal(calcularPlano({...plano,estimativa:null},100).status,'Sem histórico');
});
test('Aporte mensal considera o que já foi reservado',()=>{
  const plano={tipo:'provisao',valor:'2400',reservado:'0',aportes:12};
  assert.equal(calcularPlano(plano,100).aporte,'200.00');
  assert.equal(calcularPlano({...plano,reservado:'1200'},100).aporte,'100.00');
});

test('Recorrência civil é idempotente e respeita dia âncora, pausas e término',()=>{
  const p={data:'2027-01-31',periodicidade:'mensal',fim:'2027-03-31'};
  const expected=['2027-01-31','2027-02-28','2027-03-31'];
  assert.deepEqual(datasRecorrencia(p,'2027-01-01','2027-04-30'),expected);
  assert.deepEqual(datasRecorrencia(p,'2027-01-01','2027-04-30'),expected);
  assert.deepEqual(datasRecorrencia({...p,periodicidade:'unica'},'2027-01-01','2027-04-30'),['2027-01-31']);
  assert.deepEqual(datasRecorrencia({...p,data:'2024-02-29',fim:null,periodicidade:'anual'},
    '2025-01-01','2026-12-31'),['2025-02-28','2026-02-28']);
  assert.deepEqual(datasRecorrencia({data:'2027-01-01',periodicidade:'semanal',
    pausas:[{inicio:'2027-01-08',retomada:'2027-01-22'}]},'2027-01-01','2027-01-31'),
  ['2027-01-01','2027-01-22','2027-01-29']);
});

test('Estimativas usam histórico completo, créditos e margem única',()=>{
  const p={competencia:'2027-06-01',historico:3,metodo:'media',margem:10,valor:'200'};
  const rows=[{competencia:'2027-02-01',valor:'100.00'},{competencia:'2027-02-01',valor:'-10.00'},
    {competencia:'2027-04-01',valor:'150.00'},{competencia:'2027-05-01',valor:'1000.00'}];
  const estimate=estimar(p,rows,'2027-05-09',1);
  assert.deepEqual(estimate.memoria.map(m=>m.valor),['90.00','0.00','150.00']);
  assert.equal(estimate.valor_base,'80.00');
  assert.equal(estimate.estimativa,'88.00');
  assert.equal(estimar({...p,metodo:'mediana'},rows,'2027-05-09',1).valor_base,'90.00');
  assert.equal(estimar({...p,metodo:'maximo'},rows,'2027-05-09',1).valor_base,'150.00');
  assert.equal(estimar({...p,metodo:'ponderada'},rows,'2027-05-09',1).valor_base,'90.00');
  const fallback=estimar(p,rows.slice(2),'2027-05-09',1);
  assert.equal(fallback.historico_insuficiente,true);
  assert.equal(fallback.estimativa,'220.00');
  assert.equal(estimar({...p,valor:'0'},[],'2027-05-09',1).estimativa,null);
  assert.equal(estimar({...p,historico:0},[],'2027-05-09',5).estimativa,'1100.00');
});

test('Alocação favorece a categoria específica e preserva o consumo líquido',()=>{
  const general={id:'1',data:'2027-01-01',categoria_id:'10',categorias_escopo:['10','11'],estimativa:'20.00'};
  const specific={id:'2',data:'2027-01-05',categoria_id:'11',estimativa:'50.00'};
  const allocations=alocarConsumo([general,specific],[
    {categoria_id:'11',valor:'60.00'},{categoria_id:'11',valor:'-5.00'},{categoria_id:'10',valor:'15.00',previsto:true}
  ]);
  assert.equal(allocations.get('2').realizado,5000n);
  assert.equal(allocations.get('1').realizado,500n);
  assert.equal(allocations.get('1').compromisso,1500n);
  const over=alocarConsumo([specific],[{categoria_id:'11',valor:'70.00'}]);
  assert.equal(over.get('2').realizado,7000n);
});

test('Distribuição reparte centavos e simulação substitui apenas o complemento elegível',()=>{
  const dates=['2027-01-01','2027-01-08','2027-01-15','2027-01-22'];
  const distribution=distribuirPrevisao(40001n,dates,'2027-01-01');
  assert.deepEqual(distribution.map(item=>item.valor),[10001n,10000n,10000n,10000n]);
  const events=distribution.map((item,index)=>({...item,id:'e'+index,previsao_id:'p',ocorrencia:item.data,
    competencia:'2027-01-01',categoria_id:'1',valor:index===0?'-100.01':'-100.00'}));
  const purchase={data:'2027-01-01',categoria_id:'1'};
  assert.equal(abaterCompraPrevista(events,purchase,30000n).coberto,'300.00');
  const bigger=abaterCompraPrevista(events,purchase,50000n);
  assert.equal(bigger.coberto,'400.01');
  assert.ok(bigger.events.every(e=>e.valor==='0.00'));
  assert.equal(events[0].valor,'-100.01');
});

test('Sinaliza recorrência variável ativa sem previsão na competência',()=>{
  const rows=['100.00','135.00','120.00'].map((valor,i)=>({recorrencia_id:'1',descricao:'Energia',
    categoria_id:'2',natureza:'Despesa',valor,competencia:'2027-0'+(i+1)+'-01',previsto:false}));
  assert.deepEqual(recorrenciasVariaveis(rows,['1'],[],'2027-04'),[{recorrencia:'1',descricao:'Energia'}]);
  assert.deepEqual(recorrenciasVariaveis(rows,[],[],'2027-04'),[]);
  assert.deepEqual(recorrenciasVariaveis(rows,['1'],[{categoria_id:'2',natureza:'Despesa',
    competencia:'2027-04-01',estimativa:'130.00'}],'2027-04'),[]);
});
