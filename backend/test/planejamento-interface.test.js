import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {setup} from '../setup.js';
import {database,repository} from '../config.js';
import {appFor} from '../server.js';


test('Planejamento em desktop e celular',{skip:!process.env.CHROME_PATH},async t=>{
  process.env.ADMIN_PASSWORD='Teste-local-Monetta_test';
  await setup('Monetta_test');
  const db=database('Monetta_test'),q=repository(db);
  t.after(()=>db.close());
  const login=randomUUID();
  const [user]=await q("INSERT INTO usuarios(login,nome,hash) SELECT $1,'Pessoa de teste',hash FROM usuarios WHERE login='ADMIN' RETURNING id",[login.toUpperCase()]);
  const [family]=await q("INSERT INTO grupos_financeiros(nome) VALUES('Família visual') RETURNING id");
  await q("INSERT INTO usuarios_grupos VALUES($1,$2,'Administrador',true) RETURNING perfil",[user.id,family.id]);
  const api=appFor(db).listen(0,'127.0.0.1');await once(api,'listening');
  t.after(()=>new Promise(resolve=>api.close(resolve)));
  const web=await createServer({configFile:false,root:'frontend',server:{host:'127.0.0.1',port:0,
    watch:null,hmr:false,proxy:{'/api':'http://127.0.0.1:'+api.address().port}}});
  await web.listen();t.after(()=>web.close());
  process.env.WEB_ORIGIN='http://127.0.0.1:'+web.httpServer.address().port;
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const exceptions=[];
  page.on('pageerror',error=>exceptions.push(error.message));
  await page.goto(process.env.WEB_ORIGIN+'/cadastros/contas-financeiras');
  await page.getByLabel('Login',{exact:false}).fill(login);
  await page.getByLabel('Senha',{exact:false}).fill(process.env.ADMIN_PASSWORD);
  await page.getByRole('button',{name:'Confirmar'}).click();
  await page.getByLabel('Senha atual').fill(process.env.ADMIN_PASSWORD);
  await page.getByLabel('Nova senha (mínimo').fill(login);
  await page.getByLabel('Confirmar nova senha').fill(login);
  await page.getByRole('button',{name:'Confirmar',exact:true}).click();
  await page.getByRole('heading',{name:'Contas financeiras',exact:true}).waitFor();
  page.setDefaultTimeout(12000);
  for(const [slug,title] of [['fluxo-caixa','Fluxo de caixa'],['calendario-financeiro','Calendário financeiro'],
    ['previsoes-financeiras','Previsões financeiras'],['provisoes-financeiras','Provisões financeiras'],
    ['orcamento-mensal','Orçamento mensal'],['notificacoes','Notificações'],['assistente','Assistente de planejamento']]){
    await page.goto(process.env.WEB_ORIGIN+'/planejamento/'+slug);
    await page.getByRole('heading',{name:title,exact:true}).waitFor();
    if(slug==='fluxo-caixa'){
      await page.getByText(/Menor saldo livre/).waitFor();
      await page.getByRole('button',{name:'Ativar tema escuro'}).click();
      await page.getByRole('button',{name:'Ativar tema claro'}).waitFor();
      await page.setViewportSize({width:390,height:844});
    }
    if(slug==='assistente')await page.getByText('Limites neste mês · 1').waitFor();
    if(slug!=='assistente'){
      await page.getByRole('button',{name:'Filtros',exact:true}).click();
      await page.getByRole('button',{name:'Aplicar filtros'}).click();
    }
    if(slug==='orcamento-mensal'){
      await page.getByRole('button',{name:'Adicionar orçamento'}).click();
      const dialog=page.getByRole('dialog');
      await dialog.getByLabel('Descrição').fill('Mercado');
      await dialog.getByLabel('Limite (R$)').fill('1200');
      await dialog.getByRole('combobox',{name:/Categoria de despesa/}).click();
      await page.getByRole('listbox').getByRole('option').first().click();
      await dialog.getByText('Salvar').click();
      await page.getByText('Planejamento salvo.').waitFor();
    }
    if(slug==='previsoes-financeiras'){
      await page.getByRole('tab',{name:'Previsões recorrentes'}).click();
      await page.getByRole('button',{name:'Adicionar previsão'}).click();
      const dialog=page.getByRole('dialog');
      const fontSize=locator=>locator.evaluate(node=>Number.parseFloat(getComputedStyle(node).fontSize));
      const titleSize=await fontSize(dialog.getByRole('heading',{name:'Adicionar previsão',exact:true}));
      for(const name of ['Identificação','Recorrência','Estimativa','Projeção financeira']){
        const heading=dialog.getByRole('heading',{name,exact:true,level:3});
        assert.ok(await fontSize(heading)<titleSize,name+' deve ter fonte menor que o título do diálogo');
      }
      await dialog.getByLabel('Descrição').fill('Supermercado mensal');
      await dialog.getByLabel('Valor base (R$)').fill('1000');
      await dialog.getByLabel('Margem de segurança (%)').fill('10');
      const margin=await dialog.getByLabel('Margem de segurança (%)').boundingBox();
      const total=await dialog.getByText(/Valor com margem R\$\s*1\.100,00/).boundingBox();
      assert.ok(margin&&total&&total.x>=margin.x+margin.width&&
        Math.abs(margin.y+margin.height/2-total.y-total.height/2)<2);
      await dialog.getByRole('combobox',{name:/Categoria/}).click();
      await page.getByRole('listbox').getByRole('option').first().click();
      await dialog.getByRole('button',{name:'Prévia da projeção',exact:true}).click();
      await dialog.getByText(/Total antes do consumo/).waitFor();
      await dialog.getByRole('button',{name:'Salvar',exact:true}).click();
      await page.getByText('Planejamento salvo.').waitFor();
      await page.getByText('Supermercado mensal',{exact:true}).waitFor();
      await page.getByRole('tab',{name:'Previsto versus realizado'}).click();
      await page.getByRole('region',{name:'Evolução mensal do previsto e realizado'}).waitFor();
      await page.getByRole('tab',{name:'Previsões recorrentes'}).click();
      await page.getByRole('button',{name:'Ações de Supermercado mensal'}).click();
      await page.getByRole('menuitem',{name:'Pausar',exact:true}).click();
      await page.getByText('Pausada',{exact:true}).waitFor();
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),slug);
  }
  await page.evaluate(async()=>{
    const types=await (await fetch('/api/v1/cadastros/tipos_conta/opcoes')).json();
    const response=await fetch('/api/v1/cadastros/contas_financeiras',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({nome:'Conta Decision',titular:'Titular',tipo_id:types.find(t=>!t.beneficio).id,
        data_inicial:'2020-01-01',saldo_inicial:'2000',projetar:true,chave:crypto.randomUUID()})});
    if(!response.ok)throw Error('Conta de teste indisponível.');
  });
  await page.evaluate(async()=>{
    const [plan,categories]=await Promise.all([
      fetch('/api/v1/financeiro/planejamento').then(r=>r.json()),fetch('/api/v1/cadastros/categorias/opcoes').then(r=>r.json())
    ]);
    const response=await fetch('/api/v1/financeiro/lancar',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({natureza:'Despesa',descricao:'Agenda com competência histórica',valor:'10',
        ocorrencia:'2024-02-02',competencia:'2024-02-15',vencimento:'2024-03-10',chave:crypto.randomUUID(),
        conta_id:plan.contas[0].id,rateios:[{categoria_id:categories.find(c=>c.natureza==='Despesa').id,valor:'10'}]})});
    if(!response.ok)throw Error('Título da agenda indisponível.');
  });
  await page.goto(process.env.WEB_ORIGIN+'/planejamento/calendario-financeiro');
  const competencyControl=page.getByRole('group',{name:'Filtro rápido · Competência'}).getByLabel('Competência',{exact:true});
  const calendarRow=page.getByText('Agenda com competência histórica',{exact:true});
  await competencyControl.fill('2024-02');
  await calendarRow.waitFor();
  await page.getByRole('button',{name:'Próximo mês'}).click();
  await calendarRow.waitFor({state:'hidden'});
  await page.getByRole('button',{name:'Filtros',exact:true}).click();
  await page.getByLabel('Competência de',{exact:true}).fill('2024-02-15');
  await page.getByLabel('Competência até',{exact:true}).fill('2024-02-15');
  await page.getByLabel('Data da agenda de',{exact:true}).fill('2024-03-01');
  await page.getByRole('button',{name:'Aplicar filtros'}).click();
  await calendarRow.waitFor();
  await page.getByText(/Período personalizado/).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  for(const [slug,action] of [['metas-financeiras','Nova meta'],['gestao-dividas','Registrar dívida'],
    ['lista-desejos','Novo desejo'],['simulador-compras','Simular compra']]){
    await page.goto(process.env.WEB_ORIGIN+'/planejamento/'+slug);
    await page.getByRole('button',{name:action,exact:true}).click();
    const dialog=page.getByRole('dialog');
    await dialog.getByLabel('Descrição').fill('Teste Decision');
    if(slug==='simulador-compras'){
      await dialog.getByLabel('Preço (R$)').fill('100');
      for(const name of [/Categoria de despesa/,/Conta financeira/]){
        await dialog.getByRole('combobox',{name}).click();
        await page.getByRole('listbox').getByRole('option').first().click();
      }
      await dialog.getByText('Comparar cenários').click();
      await dialog.getByText('Comparação diária').click();
      await dialog.getByText('Salvar simulação').click();
      await page.getByText('Registro salvo.').waitFor();
      await page.setViewportSize({width:1440,height:900});
      await page.getByRole('button',{name:'Ativar tema claro'}).click();
      await page.getByRole('button',{name:'Ações de Teste Decision'}).click();
      await page.getByRole('menuitem',{name:'Consultar simulação'}).click();
      await dialog.getByText('Registrar compra').click();
      await page.getByRole('button',{name:'Confirmar',exact:true}).click();
      await page.getByText('Despesa registrada. Consulte Movimentações.').waitFor();
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),slug);
  }
  await page.goto(process.env.WEB_ORIGIN+'/planejamento/poder-de-compra');
  await page.getByRole('button',{name:'Calcular capacidade'}).click();
  await page.getByText('Conta Decision',{exact:true}).first().waitFor();
  await page.goto(process.env.WEB_ORIGIN+'/planejamento/comparar-cenarios');
  await page.getByRole('combobox',{name:'Cenários salvos'}).click();
  await page.getByRole('option',{name:/Teste Decision/}).click();
  await page.getByRole('button',{name:'Comparar',exact:true}).click();
  await page.getByText('Sem compra · Teste Decision',{exact:true}).waitFor();
  await page.goto(process.env.WEB_ORIGIN+'/planejamento/historico-decisoes');
  await page.getByRole('heading',{name:'Histórico de decisões',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Simular compra',exact:true}).count(),0);
  await page.goto(process.env.WEB_ORIGIN+'/configuracoes/monetta-decision');
  await page.getByLabel('Reserva mínima (R$)').fill('50');
  await page.getByRole('button',{name:'Salvar',exact:true}).click();
  await page.getByText('Preferências salvas.',{exact:true}).waitFor();
  const preferencesRoute='**/api/v1/financeiro/decision/configuracao';
  await page.route(preferencesRoute,route=>route.fulfill({status:404,json:{message:'Recurso não encontrado.'}}));
  await page.goto(process.env.WEB_ORIGIN+'/configuracoes/monetta-decision');
  await page.getByText(/As preferências do Monetta Decision exigem uma versão mais recente da API/).waitFor();
  assert.equal(await page.getByText('Recurso não encontrado.',{exact:true}).count(),0);
  assert.equal(await page.getByRole('button',{name:'Salvar',exact:true}).count(),0);
  await page.getByRole('link',{name:'Ir ao Simulador de compras'}).waitFor();
  await page.unroute(preferencesRoute);
  await page.getByRole('button',{name:'Tentar novamente',exact:true}).click();
  await page.getByLabel('Reserva mínima (R$)').waitFor();
  assert.equal(await page.getByLabel('Reserva mínima (R$)').inputValue(),'50.00');
  await page.route(preferencesRoute,route=>route.fulfill({status:404,json:{message:'Recurso não encontrado.'}}));
  await page.goto(process.env.WEB_ORIGIN+'/planejamento/simulador-compras');
  await page.getByText('Teste Decision',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Simular compra',exact:true}).click();
  const legacyDialog=page.getByRole('dialog');
  await legacyDialog.getByLabel('Descrição').fill('Simulação com API anterior');
  await legacyDialog.getByLabel('Preço (R$)').fill('50');
  for(const name of [/Categoria de despesa/,/Conta financeira/]){
    await legacyDialog.getByRole('combobox',{name}).click();
    await page.getByRole('listbox').getByRole('option').first().click();
  }
  assert.equal(await legacyDialog.getByRole('combobox',{name:'Forma de pagamento'}).count(),0);
  assert.equal(await page.getByText(/Recurso não encontrado|Lista indisponível/).count(),0);
  await legacyDialog.getByText('Comparar cenários').click();
  await legacyDialog.getByText('Compra recomendada',{exact:true}).waitFor();
  await page.unroute(preferencesRoute);
  assert.deepEqual(exceptions,[]);
});




