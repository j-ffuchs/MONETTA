import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

export async function testarManutencao(admin,operador,catalog,q,grupo){
  const cmd=(cliente,tipo,body,status)=>cliente('financeiro/'+tipo,'POST',{chave:randomUUID(),...body},status);
  const run=(tipo,body,status)=>cmd(admin,tipo,body,status);
  const doc=id=>admin('financeiro/documentos/'+id);
  const excluir=(cliente,id,versao,status)=>cliente('financeiro/documentos/'+id,'DELETE',{versao},status);
  const despesa=(await catalog('categorias/opcoes')).find(c=>c.natureza==='Despesa');
  const receita=(await catalog('categorias/opcoes')).find(c=>c.natureza==='Receita');
  const [conta,outraConta]=(await catalog('contas_financeiras?situacao=ativo')).rows;
  const meios=await catalog('tipos_pagamento/opcoes');
  const cartao=meios.find(m=>m.exige_cartao&&m.parcelamento);
  const pix=meios.find(m=>m.nome==='PIX');
  const saldo=()=>admin('financeiro/extrato?ate=2026-10-01');

  const superior=await catalog('categorias','POST',{nome:'Dependência de teste'});
  const filha=await catalog('categorias','POST',{nome:'Filha descartável',superior_id:superior.id});
  const categoria='cadastros/categorias/';
  await operador(categoria+filha.id,'DELETE',{versao:1},403);
  assert.match((await admin(categoria+superior.id,'DELETE',{versao:1},409)).message,/subcategorias/);
  await admin(categoria+filha.id,'DELETE',{versao:2},409);
  await admin(categoria+filha.id,'DELETE',{versao:1});
  await admin(categoria+superior.id,'DELETE',{versao:1});
  await admin(categoria+superior.id,'DELETE',{versao:1},404);
  const [auditoria]=await q("SELECT usuario_id,instante,detalhes FROM auditoria WHERE grupo_id=$1 AND operacao='excluir_categorias' AND alvo=$2",[grupo,superior.id]);
  assert.equal(auditoria.detalhes.antes.nome,superior.nome);
  assert.ok(auditoria.usuario_id&&auditoria.instante);
  assert.match((await admin('cadastros/contas_financeiras/'+conta.id,'DELETE',{versao:conta.versao},409)).message,/abertura/);
  const [externa]=await q('SELECT id,versao FROM categorias WHERE grupo_id<>$1 LIMIT 1',[grupo]);
  await admin(categoria+externa.id,'DELETE',{versao:externa.versao},404);

  const base={descricao:'Documento original',ocorrencia:'2025-01-24',competencia:'2025-01-24'};
  const aberto=await saldo();
  for(const cat of [despesa,receita]){
    const saldoAnterior=await saldo();
    const body={...base,natureza:cat.natureza,conta_id:conta.id,pagamento_id:pix.id,vencimento:'2025-02-22',
      valor:'15.25',rateios:[{categoria_id:cat.id,valor:'15.25'}]};
    const {id}=await run('lancar',body);
    const antes=await doc(id);
    const dados={...body,id,versao:antes.versao,descricao:'Documento corrigido',conta_id:outraConta.id,vencimento:'2025-02-25',
      valor:'20.50',observacoes:'Correção',rateios:[{categoria_id:cat.id,valor:'20.50'}]};
    await cmd(operador,'alterar_documento',dados);
    await run('alterar_documento',dados,409);
    const depois=await doc(id);
    assert.equal(depois.id,antes.id);
    assert.equal(depois.operacao_id,antes.operacao_id);
    assert.equal(depois.parcelas[0].vencimento,'2025-02-25');
    assert.equal(depois.parcelas[0].valor,'20.50');
    assert.equal(depois.conta_id,dados.conta_id);
    assert.equal((await saldo()).saldo,saldoAnterior.saldo);
    await excluir(operador,id,depois.versao,403);
    await run('liquidar',{parcela_id:depois.parcelas[0].id,valor:'20.50',data:'2025-02-23'});
    const fechado=await doc(id);
    assert.equal(fechado.edicao,null);
    await run('alterar_documento',{...dados,versao:fechado.versao},409);
    await excluir(admin,id,fechado.versao,409);
  }
  const apagar=await run('lancar',{...base,natureza:'Receita',conta_id:conta.id,pagamento_id:pix.id,vencimento:'2025-02-22',
    valor:'10',rateios:[{categoria_id:receita.id,valor:'10'}]});
  await excluir(admin,apagar.id,(await doc(apagar.id)).versao);
  await admin('financeiro/documentos/'+apagar.id,'GET',undefined,404);
  const agendada=await run('transferir',{origem:conta.id,destino:outraConta.id,valor:'5',data:'2026-01-01',descricao:'Agendada',agendar:true});
  await operador('financeiro/transferencias/'+agendada.id,'DELETE',undefined,403);
  await admin('financeiro/transferencias/'+agendada.id,'DELETE');
  assert.equal((await admin('financeiro/transferencias')).some(t=>t.id===agendada.id),false);

  const criarCartao=nome=>catalog('cartoes_credito','POST',{nome,titular:'Titular',final:'0001',limite:'1000',
    fechamento:25,vencimento:5,conta_id:conta.id});
  const a=await criarCartao('Cartão de manutenção A'), b=await criarCartao('Cartão de manutenção B');
  const painel=id=>admin('cartoes/'+id+'/painel');
  const compra=(cartao_id,valor,quantidade,extra={})=>({...base,descricao:'Compra original',natureza:'Despesa',
    cartao_id,quantidade,valor,pagamento_id:cartao.id,rateios:[{categoria_id:despesa.id,valor}],...extra});
  const previa=async body=>({...body,previa:(await admin('cartoes/previa','POST',body))
    .map(p=>[p.competencia,p.vencimento,p.valor,p.fechamento])});
  const primeira=await previa(compra(a.id,'100',3,{primeira_competencia:'2025-02',motivo_ciclo:'Atribuição do emissor'}));
  const compraOriginal=await run('lancar',primeira);
  const antes=await doc(compraOriginal.id);
  assert.equal(antes.primeira_competencia,'2025-02-01');
  assert.deepEqual(antes.parcelas.map(p=>p.valor),['33.33','33.33','33.34']);
  assert.ok(antes.parcelas.every(p=>p.fatura_id&&p.situacao_fatura==='Aberta'));
  const despesas=(await admin('financeiro/despesas')).filter(p=>p.documento_id===antes.id);
  assert.equal(despesas.length,1);
  assert.equal(despesas[0].valor,'100.00');
  assert.equal((await admin('financeiro/parcelas')).some(p=>p.documento_id===antes.id),false);
  await run('alterar_documento',await previa(compra(a.id,'120.01',4,{id:antes.id,versao:antes.versao})));
  const recalculada=await doc(antes.id);
  assert.equal(recalculada.operacao_id,antes.operacao_id);
  assert.deepEqual(recalculada.parcelas.map(p=>p.valor),['30.00','30.00','30.00','30.01']);
  assert.deepEqual((await painel(a.id)).faturas.map(f=>f.total),['30.00','30.00','30.00','30.01']);
  await run('alterar_documento',await previa(compra(b.id,'120.01',4,{id:antes.id,versao:recalculada.versao})));
  const movida=await doc(antes.id);
  assert.equal(movida.cartao_id,b.id);
  assert.equal(Number((await painel(a.id)).utilizado),0);
  assert.equal((await painel(b.id)).disponivel,'879.99');
  await excluir(admin,movida.id,movida.versao);
  await admin('financeiro/documentos/'+movida.id,'GET',undefined,404);
  assert.equal((await painel(b.id)).disponivel,'1000.00');
  assert.equal((await painel(b.id)).parcelas.length,0);
  const repeticao=await q('SELECT 1 FROM parcelas WHERE documento_id=$1',[movida.id]);
  assert.equal(repeticao.length,0);
  assert.equal((await saldo()).saldo,aberto.saldo);

  const criar=async body=>doc((await run('lancar',await previa(body))).id);
  const abrir=await criar(compra(b.id,'30',1,{ocorrencia:'2025-11-20'}));
  await run('pagar_fatura',{fatura_id:abrir.parcelas[0].fatura_id,valor:'10',data:'2025-11-25'});
  const parcial=await doc(abrir.id);
  assert.equal(parcial.situacao,'Parcialmente paga');
  assert.equal(parcial.edicao,'descritiva');
  await run('alterar_documento',{id:parcial.id,versao:parcial.versao,descricao:'Compra corrigida',valor:'40'},409);
  await cmd(operador,'alterar_documento',{id:parcial.id,versao:parcial.versao,descricao:'Compra corrigida',observacoes:'Identificação'});
  const descrita=await doc(parcial.id);
  await cmd(operador,'alterar_documento',{id:descrita.id,versao:descrita.versao,observacoes:'Compra conferida'});
  const conferida=await doc(parcial.id);
  assert.equal(conferida.descricao,'Compra corrigida');
  assert.equal(conferida.observacoes,'Compra conferida');
  await excluir(admin,parcial.id,conferida.versao,409);
  await run('pagar_fatura',{fatura_id:abrir.parcelas[0].fatura_id,valor:'20',data:'2025-11-26'});
  const paga=await doc(abrir.id);
  assert.equal(paga.situacao,'Paga');
  assert.equal(paga.liquidadas,1);
  await run('alterar_documento',{id:paga.id,versao:paga.versao,descricao:'Bloqueada'},409);
  await excluir(admin,paga.id,paga.versao,409);

  const origem=await criar(compra(a.id,'45',2,{ocorrencia:'2025-08-20'}));
  const edicao=await previa(compra(b.id,'50',2,{id:origem.id,versao:origem.versao,ocorrencia:'2025-10-20'}));
  await run('alterar_documento',edicao,409);
  assert.deepEqual(await doc(origem.id),origem);
  assert.equal((await painel(b.id)).faturas.some(f=>f.competencia==='2025-10-01'),false);

  const competicao=await criar(compra(a.id,'22',1,{ocorrencia:'2025-12-23'}));
  const mudar=await previa(compra(a.id,'24',1,{id:competicao.id,versao:competicao.versao,ocorrencia:competicao.ocorrencia}));
  const fechamento={fatura_id:competicao.parcelas[0].fatura_id,estado:'Fechada',total_conferido:'22',descricao:'Conferida'};
  const disputados=await Promise.all([run('alterar_documento',mudar,[200,409]),cmd(operador,'estado_fatura',fechamento,[200,409])]);
  assert.deepEqual(disputados.toSorted(),[200,409]);
  const atualizado=await doc(competicao.id);
  assert.equal(atualizado.valor,disputados[0]===200?'24.00':'22.00');
  if(disputados[0]===200) await run('estado_fatura',{...fechamento,total_conferido:'24'});
  const encerrado=await doc(competicao.id);
  assert.equal(encerrado.situacao,'Pendente');
  assert.equal(encerrado.parcelas[0].situacao_fatura,'Fechada');
  await run('alterar_documento',{...mudar,versao:encerrado.versao},409);
  await excluir(admin,encerrado.id,encerrado.versao,409);
  assert.ok((await q("SELECT 1 FROM auditoria WHERE grupo_id=$1 AND operacao='excluir_documento' AND alvo=$2",[grupo,movida.id])).length);
}
