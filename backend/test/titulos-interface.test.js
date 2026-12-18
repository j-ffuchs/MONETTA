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

test('Contas a pagar e a receber no navegador',{skip:!process.env.CHROME_PATH},async t=>{
  process.env.ADMIN_PASSWORD='Teste-local-Monetta_test';
  await setup('Monetta_test');
  const db=database('Monetta_test'),q=repository(db);
  t.after(()=>db.close());
  const [family]=await q("INSERT INTO grupos_financeiros(nome) VALUES('Interface de títulos') RETURNING id");
  async function user(role){
    const login=randomUUID().toUpperCase();
    const [u]=await q("INSERT INTO usuarios(login,nome,hash,trocar_senha) SELECT $1,$2,hash,false FROM usuarios WHERE login='ADMIN' RETURNING id",[login,role]);
    await q('INSERT INTO usuarios_grupos VALUES($1,$2,$3,true) RETURNING usuario_id',[u.id,family.id,role]);
    return login;
  }
  const api=appFor(db).listen(0,'127.0.0.1');await once(api,'listening');
  t.after(()=>new Promise(resolve=>api.close(resolve)));
  const web=await createServer({configFile:false,root:'frontend',server:{host:'127.0.0.1',port:0,watch:null,hmr:false,
    proxy:{'/api':'http://127.0.0.1:'+api.address().port}}});
  await web.listen();t.after(()=>web.close());
  const origin='http://127.0.0.1:'+web.httpServer.address().port;
  process.env.WEB_ORIGIN=origin;
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1440,height:940}});
  const exceptions=[];
  page.on('pageerror',error=>exceptions.push(error.message));
  async function request(path,method='GET',data,tab=page){
    const result=await tab.request.fetch(origin+'/api/v1/'+path,{method,data,headers:{origin}});
    const value=await result.json();
    assert.ok(result.ok(),path+' '+JSON.stringify(value));
    return value;
  }
  await request('login','POST',{login:await user('Administrador'),senha:process.env.ADMIN_PASSWORD});
  const catalog=key=>request('cadastros/'+key+'/opcoes');
  const [types,categories,methods]=await Promise.all([catalog('tipos_conta'),catalog('categorias'),catalog('tipos_pagamento')]);
  const expense=categories.find(c=>c.natureza==='Despesa'),income=categories.find(c=>c.natureza==='Receita');
  const account=await request('cadastros/contas_financeiras','POST',{nome:'Conta visual de títulos',titular:'Titular',
    tipo_id:types[0].id,data_inicial:'2020-01-01',saldo_inicial:'1000',chave:randomUUID()});
  const party=await request('cadastros/contrapartes','POST',{nome:'Credor visual',papel:'Credor',categoria_id:expense.id});
  const method=methods.find(m=>m.ativo&&!m.exige_cartao);
  const receiptMethod='Transferência bancária entre instituições para recebimento';
  await request('cadastros/tipos_pagamento','POST',{nome:receiptMethod});
  const paying=origin+'/movimentacoes/contas-a-pagar',receiving=origin+'/movimentacoes/contas-a-receber';
  await page.goto(paying);
  await page.getByRole('heading',{name:'Contas a pagar',exact:true}).waitFor();
  assert.equal(await page.getByRole('link',{name:'Contas a pagar',exact:true}).getAttribute('aria-current'),'page');
  const light=await page.locator('body').evaluate(el=>getComputedStyle(el).backgroundColor);
  await page.getByRole('button',{name:'Incluir',exact:true}).click();
  const dialog=page.getByRole('dialog');
  const input=name=>dialog.locator('input[name='+name+']');
  async function escolher(label,option){
    await dialog.getByRole('combobox',{name:label,exact:true}).fill(option);
    await page.getByRole('option',{name:option,exact:true}).click();
  }
  const positions=async()=>Promise.all(['ocorrencia','competencia','vencimento'].map(async name=>Math.round((await input(name).boundingBox()).y)));
  assert.equal(new Set(await positions()).size,1);
  await dialog.locator('input[name=descricao]').fill('Obrigação visual');
  await escolher('Credor',party.nome);
  assert.equal(await input('categoria0').inputValue(),expense.id);
  await dialog.getByLabel('Valor total').fill('100');
  await dialog.getByLabel('Identificador do documento').fill('ORC-100');
  assert.equal(await dialog.getByRole('combobox',{name:'Conta financeira prevista'}).isEnabled(),true);
  await dialog.getByRole('button',{name:'Salvar',exact:true}).click();
  await page.getByText('Operação registrada.').waitFor();
  const grid=page.getByRole('grid',{name:'Contas a pagar'});
  await grid.getByRole('button',{name:'Ações de Obrigação visual'}).click();
  await page.getByRole('menuitem',{name:'Efetuar pagamento parcial'}).click();
  await escolher('Conta financeira','Conta visual de títulos');
  await escolher('Meio de pagamento',method.nome);
  assert.equal(await input('conta_id').inputValue(),account.id);
  await dialog.getByLabel('Valor principal').fill('30');
  await dialog.getByLabel('Juros').fill('1');
  await dialog.getByText('Valor efetivo R$ 31,00',{exact:true}).waitFor();
  await dialog.getByRole('button',{name:'Confirmar pagamento',exact:true}).click();
  await grid.getByText('Parcialmente pago',{exact:true}).waitFor();
  const search=page.getByRole('combobox',{name:'Pesquisa com tags'});
  await search.fill('"Obrigação visual"');
  await search.press('Enter');
  await grid.getByText('Obrigação visual',{exact:true}).waitFor();
  await grid.getByRole('button',{name:'Ações de Obrigação visual'}).click();
  await page.getByRole('menuitem',{name:'Consultar histórico'}).click();
  await dialog.getByRole('grid',{name:'Liquidações do título'}).getByText('R$ 31,00',{exact:true}).waitFor();
  await dialog.getByRole('button',{name:'Fechar',exact:true}).click();
  await grid.getByRole('checkbox',{name:'Selecionar Obrigação visual'}).check();
  await page.getByRole('button',{name:'Pagar em lote (1)',exact:true}).click();
  await dialog.getByRole('grid',{name:'Títulos selecionados'}).getByText('Obrigação visual',{exact:true}).waitFor();
  await dialog.getByRole('button',{name:'Cancelar'}).click();

  await page.goto(origin+'/movimentacoes/receitas?novo=1');
  await dialog.locator('input[name=descricao]').fill('Renda visual');
  await dialog.getByLabel('Valor total').fill('240');
  await escolher('Categoria',income.nome);
  await dialog.getByRole('button',{name:'Salvar',exact:true}).click();
  await page.getByText('Operação registrada.').waitFor();
  const [r]=await request('financeiro/contas-a-receber');
  await page.goto(receiving+'?titulo='+r.id);
  await dialog.getByRole('heading',{name:'Renda visual'}).waitFor();
  await dialog.getByRole('button',{name:'Fechar',exact:true}).click();
  const filters=page.getByRole('dialog',{name:'Filtros',exact:true});
  await page.getByRole('button',{name:'Filtros',exact:true}).click();
  await filters.getByRole('combobox',{name:'Filtro rápido'}).selectOption('Vence hoje');
  await filters.getByRole('button',{name:'Aplicar filtros'}).click();
  await page.getByRole('button',{name:'Filtros (1)',exact:true}).waitFor();
  await page.getByRole('grid',{name:'Contas a receber'}).getByText('Renda visual',{exact:true}).waitFor();
  async function checkReceipt(mobile=false){
    const receivables=page.getByRole('grid',{name:'Contas a receber'});
    await page.getByRole('button',{name:'Incluir',exact:true})
      .and(page.locator('button:enabled:not([aria-disabled="true"])')).waitFor();
    await receivables.getByRole('button',{name:'Ações de Renda visual'}).click();
    await page.getByRole('menuitem',{name:'Efetuar recebimento',exact:true}).click();
    const receipt=page.getByRole('dialog',{name:'Efetuar recebimento'});
    const payment=receipt.getByRole('combobox',{name:'Meio de recebimento'});
    await payment.fill(receiptMethod);
    const option=page.getByRole('option',{name:receiptMethod,exact:true});
    await option.waitFor();
    assert.equal(await option.evaluate(node=>node.scrollWidth<=node.clientWidth),true);
    await option.click();
    assert.equal(await payment.inputValue(),receiptMethod);
    const [modalBox,paymentBox,accountBox]=await Promise.all([
      receipt.boundingBox(),payment.boundingBox(),receipt.getByRole('combobox',{name:'Conta financeira'}).boundingBox()
    ]);
    assert.ok(paymentBox.y>accountBox.y);
    if(mobile)assert.ok(modalBox.width<=390&&paymentBox.width>270);
    else assert.ok(modalBox.width>=800&&paymentBox.width>accountBox.width);
    await receipt.getByRole('button',{name:'Cancelar',exact:true}).click();
    await page.getByRole('button',{name:'Descartar alterações',exact:true}).click();
    await receipt.waitFor({state:'hidden'});
  }
  await checkReceipt();
  await page.goto(origin+'/');
  await page.getByRole('heading',{name:'Fluxo de caixa projetado'}).waitFor();
  await page.getByRole('button',{name:'Ver títulos com alerta'}).click();
  await page.getByRole('grid',{name:'Títulos com alerta'}).getByRole('button',{name:'Ações de Renda visual'}).click();
  await page.getByRole('menuitem',{name:'Consultar título'}).click();
  await dialog.getByRole('heading',{name:'Renda visual'}).waitFor();

  await request('tema','PUT',{tema:'dark'});
  await page.setViewportSize({width:390,height:844});
  await page.goto(receiving);
  await checkReceipt(true);
  const path=url=>url.pathname==='/api/v1/financeiro/contas-a-pagar';
  let release;
  const held=new Promise(resolve=>{release=resolve;});
  await page.route(path,async route=>{await held;await route.fulfill({status:503,json:{message:'Falha de consulta simulada.'}});});
  try{
    await page.goto(paying,{waitUntil:'domcontentloaded'});
    await page.getByRole('progressbar',{name:'Carregando registros'}).waitFor();
  }
  finally{release();}
  await page.getByText('Falha de consulta simulada.').waitFor();
  await page.unroute(path);
  await page.getByRole('button',{name:'Atualizar lista'}).click();
  await grid.getByText('Obrigação visual',{exact:true}).waitFor();
  assert.notEqual(await page.locator('body').evaluate(el=>getComputedStyle(el).backgroundColor),light);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.setViewportSize({width:390,height:600});
  const filterButton=page.getByRole('button',{name:'Filtros',exact:true});
  await filterButton.click();
  assert.equal(await filters.evaluate(el=>el.scrollWidth<=innerWidth),true);
  const content=filters.locator('.MuiDialogContent-root');
  assert.equal(await content.evaluate(el=>el.scrollHeight>el.clientHeight),true);
  const apply=filters.getByRole('button',{name:'Aplicar filtros'});
  assert.ok((await apply.boundingBox()).y+38<=600);
  await filters.getByLabel('Valor original mínimo (R$)',{exact:true}).fill('101');
  await filters.getByLabel('Valor original máximo (R$)',{exact:true}).fill('100');
  await apply.click();
  await filters.getByText('Confira as datas e a faixa de valores dos filtros.').waitFor();
  await filters.getByLabel('Valor original mínimo (R$)',{exact:true}).fill('100');
  await apply.click();
  await page.getByRole('button',{name:'Filtros (2)',exact:true}).waitFor();
  await grid.getByText('Obrigação visual',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Limpar filtros da tela'}).click();
  await filterButton.waitFor();
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Incluir',exact:true}).click();
  const mobile=await positions();
  assert.ok(mobile[0]<mobile[1]&&mobile[1]<mobile[2]);
  assert.equal(await dialog.evaluate(el=>el.scrollWidth<=innerWidth),true);
  await dialog.getByRole('button',{name:'Cancelar'}).click();

  const readonly=await browser.newPage();
  await request('login','POST',{login:await user('Consulta'),senha:process.env.ADMIN_PASSWORD},readonly);
  await readonly.goto(paying);
  await readonly.getByRole('button',{name:'Ações de Obrigação visual'}).click();
  assert.equal(await readonly.getByRole('button',{name:'Incluir',exact:true}).count(),0);
  assert.equal(await readonly.getByRole('menuitem',{name:'Efetuar pagamento',exact:true}).count(),0);
  assert.equal(await readonly.getByRole('menuitem',{name:'Consultar histórico',exact:true}).count(),1);

  await t.test('Central Financeira mantém o contexto e seleciona a próxima baixa para confirmação',async()=>{
    await page.setViewportSize({width:1440,height:940});
    const now=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
    for(const suffix of ['A','B','C','D','E','F']){
      const descricao='Mensalidade central '+suffix;
      await request('financeiro/lancar','POST',{chave:randomUUID(),natureza:'Despesa',descricao,ocorrencia:now,competencia:now,
        vencimento:now,valor:'20',conta_id:account.id,pagamento_id:method.id,rateios:[{categoria_id:expense.id,valor:'20'}]});
    }
    const card=await request('cadastros/cartoes_credito','POST',{nome:'Cartão dos totais',titular:'Titular',final:'7384',
      limite:'1000',fechamento:1,vencimento:28,conta_id:account.id,modalidade:'Consolidado'});
    await request('financeiro/salvar_fatura','POST',{chave:randomUUID(),cartao_id:card.id,competencia:now.slice(0,7),
      tipo:'Confirmado',valor:'45.75',categoria_consolidada_id:expense.id,revisao:0,detalhado:'0.00'});
    const forecastCard=await request('cadastros/cartoes_credito','POST',{nome:'Cartão previsto na Central',titular:'Titular',final:'7385',
      limite:'2000',fechamento:1,vencimento:28,conta_id:account.id,modalidade:'Híbrido'});
    await request('financeiro/salvar_fatura','POST',{chave:randomUUID(),cartao_id:forecastCard.id,competencia:now.slice(0,7),
      tipo:'Previsto',valor:'1456.34',revisao:0,detalhado:'0.00'});
    const {totalizadores}=await request('financeiro/central');
    assert.equal(totalizadores.faturas,'45.75');
    const central=origin+'/movimentacoes/central-financeira';
    await page.goto(central);
    assert.equal(await page.getByRole('link',{name:'Central Financeira',exact:true}).getAttribute('aria-current'),'page');
    const agenda=page.getByRole('grid',{name:'Compromissos financeiros'});
    const line=label=>agenda.getByText(label,{exact:true});
    await line('Mensalidade central A').waitFor();
    const indicators=page.getByRole('region',{name:'Indicadores do período'});
    await indicators.getByText(/com estimativa/).waitFor({state:'hidden'});
    const projected=indicators.getByRole('button',{name:/^Saldo financeiro projetado/});
    const originalProjection=await projected.innerText();
    await indicators.getByRole('button',{name:/^Saldo financeiro disponível/}).click();
    await dialog.getByRole('grid',{name:'Composição do saldo por conta'}).getByText('Conta visual de títulos',{exact:true}).waitFor();
    await dialog.getByRole('button',{name:'Fechar',exact:true}).click();
    await projected.click();
    await dialog.getByRole('grid',{name:'Compromissos da projeção'}).waitFor();
    await dialog.getByRole('button',{name:'Fechar',exact:true}).click();
    const forecast=agenda.getByRole('row').filter({hasText:'Fatura · Cartão previsto na Central'});
    await forecast.locator('[data-column="saldo"]').getByText('R$ 1.456,34',{exact:true}).waitFor();
    await forecast.getByText('Prevista',{exact:true}).waitFor();
    assert.equal(await forecast.getByRole('checkbox').count(),0);
    const totals=page.getByRole('complementary',{name:'Totais financeiros'});
    assert.ok((await totals.boundingBox()).x<(await agenda.boundingBox()).x);
    async function checkTotalsAlignment(){
      const indicators=await totals.locator('button[aria-pressed]').evaluateAll(buttons=>buttons.map(button=>{
        const [caption,value]=[...button.children].map(child=>child.getBoundingClientRect());
        return {label:button.firstElementChild.textContent,stacked:caption.bottom<=value.top&&caption.left===value.left};
      }));
      assert.equal(indicators.length,9);
      assert.deepEqual(indicators.filter(indicator=>!indicator.stacked),[]);
    }
    await checkTotalsAlignment();
    const combined=totals.getByRole('button',{name:/^Total a pagar com faturas/});
    const expected=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(totalizadores.pagar)+45.75);
    await combined.getByText(expected,{exact:true}).waitFor();
    assert.equal(await agenda.locator('.tdg-totals').count(),0);
    await combined.click();
    await agenda.getByText(/^Fatura · Cartão dos totais/).waitFor();
    assert.equal(await line('Renda visual').count(),0);
    await combined.click();
    await line('Renda visual').waitFor();
    await page.getByRole('button',{name:'Filtros',exact:true}).click();
    await filters.getByRole('combobox',{name:'Natureza',exact:true}).selectOption('Despesa');
    await filters.getByRole('button',{name:'Aplicar filtros'}).click();
    await line('Mensalidade central A').waitFor();
    assert.equal(await projected.innerText(),originalProjection);
    await page.getByRole('switch',{name:'Liquidação sequencial'}).check();
    await line('Mensalidade central A').click({button:'right'});
    await page.getByRole('menuitem',{name:'Pagar',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await line('Mensalidade central A').click();
    await page.keyboard.press('Control+Enter');
    await dialog.getByRole('heading',{name:'Pagar',exact:true}).waitFor();
    await dialog.getByRole('button',{name:'Confirmar pagamento',exact:true}).click();
    await page.getByText('Operação registrada.',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Filtros (1)',exact:true}).waitFor();
    await page.waitForFunction(()=>[...document.querySelectorAll('[role="row"][aria-selected="true"]')]
      .some(row=>row.textContent.includes('Mensalidade central B')));
    assert.equal(await dialog.count(),0);
    const entries=await request('financeiro/contas-a-pagar');
    assert.equal(entries.find(row=>row.descricao==='Mensalidade central B').saldo,'20.00');
    await agenda.getByRole('checkbox',{name:'Selecionar Mensalidade central B'}).check();
    await page.getByRole('button',{name:'Pagar selecionados (1)',exact:true}).click();
    await dialog.getByRole('grid',{name:'Títulos selecionados'}).getByText('Mensalidade central B',{exact:true}).waitFor();
    await dialog.getByRole('button',{name:'Cancelar',exact:true}).click();
    await agenda.getByRole('button',{name:'Ações de Mensalidade central B'}).click();
    await page.getByRole('menuitem',{name:'Consultar documento de origem'}).click();
    await dialog.getByRole('heading',{name:'Mensalidade central B'}).waitFor();
    await dialog.getByRole('button',{name:'Fechar',exact:true}).click();
    await page.setViewportSize({width:1440,height:720});
    await page.locator('main').evaluate(element=>{element.scrollTop=0;});
    const layout=await agenda.evaluate(grid=>{
      grid.scrollTop=0;
      const {top,bottom}=grid.getBoundingClientRect();
      const headerBottom=grid.querySelector('.tdg-header').getBoundingClientRect().bottom;
      const rows=[...grid.querySelectorAll('[data-grid-body] .tdg-row')].map(row=>row.getBoundingClientRect());
      const visibleRows=rows.filter(bounds=>bounds.top>=Math.max(0,top,headerBottom)&&bounds.bottom<=Math.min(innerHeight,bottom)).length;
      return {visibleRows,top,bottom,headerBottom,viewport:innerHeight,rows:rows.map(row=>[row.top,row.bottom])};
    });
    assert.ok(layout.visibleRows>=4,JSON.stringify(layout));
    const projectionTab=page.getByRole('tab',{name:'Fluxo de caixa projetado',exact:true});
    const entriesTab=page.getByRole('tab',{name:'Lançamentos',exact:true});
    const projectionSummary=page.getByRole('complementary',{name:'Resumo da projeção'});
    const dailyBalance=page.getByRole('grid',{name:'Saldo acumulado por dia'});
    await projectionTab.click();
    await dailyBalance.waitFor();
    const projectedInvoices=projectionSummary.getByText('Faturas previstas',{exact:true});
    await projectedInvoices.waitFor();
    assert.ok((await projectionSummary.boundingBox()).x<(await dailyBalance.boundingBox()).x);
    assert.equal(await projectedInvoices.evaluate(label=>{
      const caption=label.getBoundingClientRect(),value=label.nextElementSibling.getBoundingClientRect();
      return caption.left===value.left&&caption.bottom<=value.top;
    }),true);
    assert.equal(await agenda.isVisible(),false);
    assert.match(page.url(),/\?aba=fluxo-caixa$/);
    await page.goBack();
    assert.equal(await entriesTab.getAttribute('aria-selected'),'true');
    await page.getByRole('button',{name:'Filtros (1)',exact:true}).waitFor();
    assert.equal(await agenda.getByRole('checkbox',{name:'Selecionar Mensalidade central B'}).isChecked(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.setViewportSize({width:390,height:700});
    const totalsToggle=totals.getByRole('button',{name:'Totais financeiros',exact:true});
    assert.equal(await totalsToggle.getAttribute('aria-expanded'),'false');
    await totalsToggle.click();
    assert.equal(await combined.isVisible(),true);
    await checkTotalsAlignment();
    await totalsToggle.click();
    await page.getByRole('button',{name:'Filtros (1)',exact:true}).click();
    assert.equal(await filters.evaluate(el=>el.scrollWidth<=innerWidth),true);
    await filters.getByRole('button',{name:'Cancelar',exact:true}).click();
    await projectionTab.click();
    await dailyBalance.waitFor();
    const projectionToggle=projectionSummary.getByRole('button',{name:'Resumo da projeção',exact:true});
    assert.equal(await projectionToggle.getAttribute('aria-expanded'),'false');
    await projectionToggle.click();
    await projectedInvoices.waitFor();
    assert.ok((await projectionSummary.boundingBox()).y<(await dailyBalance.boundingBox()).y);
    await readonly.goto(central+'?aba=fluxo-caixa');
    await readonly.getByRole('grid',{name:'Saldo acumulado por dia'}).waitFor();
    await readonly.getByRole('tab',{name:'Lançamentos',exact:true}).click();
    await readonly.getByRole('button',{name:'Ações de Mensalidade central B'}).click();
    assert.equal(await readonly.getByRole('menuitem',{name:'Pagar',exact:true}).count(),0);
    await readonly.keyboard.press('Escape');
    await readonly.getByRole('button',{name:'Simular liquidações',exact:true}).click();
    await readonly.getByRole('checkbox',{name:'Simular Mensalidade central B'}).check();
    await readonly.getByText('Simulação de liquidações · 1 selecionado(s)',{exact:true}).waitFor();

    await page.setViewportSize({width:1440,height:940});
    await request('cadastros/contas_financeiras','POST',{nome:'Conta abaixo do mínimo',titular:'Titular',
      tipo_id:types[0].id,data_inicial:'2020-01-01',saldo_inicial:'0',minimo:'100',chave:randomUUID()});
    await request('financeiro/lancar','POST',{chave:randomUUID(),natureza:'Despesa',descricao:'Despesa alta para simulação',
      ocorrencia:now,competencia:now,vencimento:now,valor:'5000',conta_id:account.id,pagamento_id:method.id,
      rateios:[{categoria_id:expense.id,valor:'5000'}]});
    await page.goto(central);
    await line('Despesa alta para simulação').waitFor();
    assert.equal(await page.getByText(/^Registros filtrados \(/).count(),0);
    const beforeSimulation=await request('financeiro/central');
    const forecastBeforeSimulation=await projected.innerText();
    const belowMinimum=page.getByRole('button',{name:/^Abaixo do saldo mínimo/});
    const accountRisk=page.getByRole('button',{name:/^Risco de insuficiência por conta/});
    assert.equal(await belowMinimum.count(),0);
    assert.equal(await accountRisk.count(),0);
    await projectionTab.click();
    await page.setViewportSize({width:390,height:844});
    await belowMinimum.click();
    const minimums=page.locator('[aria-label="Contas abaixo do saldo mínimo"]');
    await minimums.getByRole('button',{name:/^Conta abaixo do mínimo/}).waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await minimums.getByRole('button',{name:'Ocultar saldos mínimos'}).click();
    await accountRisk.click();
    await dialog.getByRole('grid',{name:'Projeções por conta'}).getByText('Conta visual de títulos',{exact:true}).waitFor();
    await dialog.getByRole('button',{name:'Fechar',exact:true}).click();
    await page.setViewportSize({width:1440,height:940});
    await entriesTab.click();
    await page.getByRole('button',{name:'Simular liquidações',exact:true}).click();
    await agenda.getByRole('checkbox',{name:'Simular Despesa alta para simulação'}).check();
    await agenda.getByRole('checkbox',{name:'Simular Mensalidade central B'}).check();
    await page.getByText('Simulação de liquidações · 2 selecionado(s)',{exact:true}).waitFor();
    await page.getByText(/Saldo após simulação.*Saldo negativo/).waitFor();
    assert.equal(await projected.innerText(),forecastBeforeSimulation);
    assert.equal(await agenda.getByRole('checkbox',{name:'Selecionar Mensalidade central B'}).isChecked(),false);
    await page.getByRole('button',{name:'Selecionar para simulação'}).click();
    await page.getByRole('menuitem',{name:'Selecionar somente faturas'}).click();
    await page.getByText('Simulação de liquidações · 1 selecionado(s)',{exact:true}).waitFor();
    const simulationHeader=agenda.getByRole('columnheader',{name:'Simular'}).getByRole('checkbox');
    assert.equal(await simulationHeader.getAttribute('aria-checked'),'mixed');
    await simulationHeader.click();
    assert.equal(await simulationHeader.isChecked(),true);
    await simulationHeader.click();
    await page.getByText('Simulação de liquidações · 0 selecionado(s)',{exact:true}).waitFor();
    const tagSearch=page.getByRole('combobox',{name:'Pesquisa com tags'});
    await tagSearch.fill('"Despesa alta para simulação"');
    await tagSearch.press('Enter');
    await line('Mensalidade central B').waitFor({state:'hidden'});
    await simulationHeader.click();
    await page.getByText('Simulação de liquidações · 1 selecionado(s)',{exact:true}).waitFor();
    assert.equal(await projected.innerText(),forecastBeforeSimulation);
    await page.getByRole('button',{name:'Encerrar simulação',exact:true}).click();
    await page.getByRole('button',{name:'Selecionar para simulação',exact:true}).waitFor({state:'hidden'});
    const afterSimulation=await request('financeiro/central');
    assert.deepEqual(afterSimulation.saldos,beforeSimulation.saldos);
    assert.deepEqual(afterSimulation.totalizadores,beforeSimulation.totalizadores);
  });
  await t.test('Vencimento rápido, competência adicional, intervalo e memória por tela',async()=>{
    await request('financeiro/lancar','POST',{chave:randomUUID(),natureza:'Despesa',descricao:'Pendência de fevereiro de 2024',
      ocorrencia:'2024-02-28',competencia:'2024-02-28',vencimento:'2024-02-29',valor:'25',
      rateios:[{categoria_id:expense.id,valor:'25'}]});
    await page.goto(paying);
    const month=page.getByRole('group',{name:'Filtro rápido · Vencimento'}).getByLabel('Vencimento',{exact:true});
    const selected=await month.inputValue();
    const heading=await page.getByRole('heading',{name:'Contas a pagar',exact:true}).boundingBox();
    const periodBlock=await page.getByRole('group',{name:'Filtro rápido · Vencimento'}).boundingBox();
    assert.ok(periodBlock.x>=heading.x+heading.width&&periodBlock.y<heading.y+heading.height);
    const old=grid.getByText('Pendência de fevereiro de 2024',{exact:true});
    await grid.getByText('Obrigação visual',{exact:true}).waitFor();
    assert.equal(await old.count(),0);
    await page.getByRole('button',{name:'Visualizar pendências anteriores'}).click();
    await old.waitFor();
    await page.getByRole('button',{name:'Voltar ao mês selecionado'}).click();
    await old.waitFor({state:'hidden'});
    const all=page.getByRole('checkbox',{name:'Exibir todos os registros'});
    const previous=page.getByRole('button',{name:'Mês anterior',exact:true});
    await month.fill('2024-12');
    await page.getByRole('button',{name:'Próximo mês',exact:true}).click();
    assert.equal(await month.inputValue(),'2025-01');
    await previous.click();
    await all.check();
    assert.equal(await previous.isDisabled(),true);
    assert.equal(await month.isDisabled(),true);
    await old.waitFor();
    await all.uncheck();
    assert.equal(await month.inputValue(),'2024-12');
    await page.goto(receiving);
    assert.equal(await month.inputValue(),selected);
    await page.goto(paying);
    assert.equal(await month.inputValue(),'2024-12');
    await page.getByRole('button',{name:'Filtros',exact:true}).click();
    await filters.getByLabel('Competência de').fill('2024-02-28');
    await filters.getByLabel('Competência até').fill('2024-02-28');
    await filters.getByLabel('Valor original mínimo (R$)',{exact:true}).fill('20');
    await filters.getByRole('button',{name:'Aplicar filtros'}).click();
    await page.getByText('Competência · de 28/02/2024 até 28/02/2024',{exact:true}).waitFor();
    assert.equal(await month.inputValue(),'2024-12');
    await old.waitFor({state:'hidden'});
    await page.getByRole('button',{name:'Filtros (3)',exact:true}).click();
    await filters.getByLabel('Vencimento de').fill('2024-02-29');
    await filters.getByLabel('Vencimento até').fill('2024-02-29');
    await filters.getByRole('button',{name:'Aplicar filtros'}).click();
    await page.getByText(/^Período personalizado/).waitFor();
    await old.waitFor();
    const tags=page.getByRole('combobox',{name:'Pesquisa com tags'});
    await tags.fill('"Pendência de fevereiro de 2024"');
    await tags.press('Enter');
    await old.waitFor();
    const totals=page.locator('[aria-label="Indicadores dos registros filtrados"]');
    await totals.getByText('R$ 25,00',{exact:true}).first().waitFor();
    await page.getByRole('button',{name:'Exportar',exact:true}).first().click();
    const exportDialog=page.getByRole('dialog',{name:'Exportar dados'});
    const [download]=await Promise.all([page.waitForEvent('download'),exportDialog.getByRole('button',{name:'Exportar',exact:true}).click()]);
    const csv=await readFile(await download.path(),'utf8');
    assert.match(csv,/Pendência de fevereiro de 2024/);
    assert.doesNotMatch(csv,/Obrigação visual/);
    await page.getByRole('button',{name:'Limpar filtros da tela'}).click();
    await page.reload();
    await page.getByText(/^Período personalizado/).waitFor();
    await page.getByRole('button',{name:'Filtros',exact:true}).click();
    await filters.getByRole('button',{name:'Restaurar filtros padrão'}).click();
    assert.equal(await month.inputValue(),selected);

    const february=url=>url.pathname==='/api/v1/financeiro/contas-a-pagar'&&url.searchParams.get('vencimentoDe')==='2024-02-01';
    let release;
    const held=new Promise(resolve=>{release=resolve;});
    await page.route(february,async route=>{await held;await route.continue();});
    const requested=page.waitForRequest(request=>february(new URL(request.url())));
    const late=page.waitForResponse(response=>february(new URL(response.url())));
    try{
      await month.fill('2024-02');
      await requested;
      await page.getByRole('button',{name:'Próximo mês',exact:true}).click();
      assert.equal(await month.inputValue(),'2024-03');
    }finally{release();}
    await late;
    await old.waitFor({state:'hidden'});
    await page.unroute(february);
    await page.getByRole('button',{name:'Mês atual',exact:true}).click();
    assert.equal(await month.inputValue(),selected);

    await page.goto(origin+'/movimentacoes/central-financeira');
    const centralMonth=page.getByRole('group',{name:'Filtro rápido · Vencimento'}).getByLabel('Vencimento',{exact:true});
    const centralGrid=page.getByRole('grid',{name:'Compromissos financeiros'});
    const oldCentral=centralGrid.getByText('Pendência de fevereiro de 2024',{exact:true});
    await centralGrid.getByText('Mensalidade central B',{exact:true}).waitFor();
    await oldCentral.waitFor({state:'hidden'});
    await centralMonth.fill('2024-02');
    await centralGrid.getByText('Mensalidade central B',{exact:true}).waitFor({state:'hidden'});
    await oldCentral.waitFor();
    await page.getByRole('button',{name:'Mês atual',exact:true}).click();
    await centralGrid.getByText('Mensalidade central B',{exact:true}).waitFor();
    await oldCentral.waitFor({state:'hidden'});
  });
  await t.test('Distingue faturas da competência daquelas na projeção de caixa',async()=>{
    const now=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
    const central=origin+'/movimentacoes/central-financeira';
    const totals=page.getByRole('complementary',{name:'Totais financeiros'});
    const indicators=page.getByRole('region',{name:'Indicadores do período'});
    const currentCompetency=now.slice(0,7);
    const [year,month]=currentCompetency.split('-').map(Number);
    const nextMonth=new Date(Date.UTC(year,month,1)).toISOString().slice(0,7);
    const projectedBeforeInvoice=await request('financeiro/central?data=competencia');
    const nextDueCard=await request('cadastros/cartoes_credito','POST',{nome:'Fatura do mês com vencimento seguinte',titular:'Titular',
      final:'7386',limite:'5000',fechamento:27,vencimento:8,conta_id:account.id,modalidade:'Consolidado'});
    await request('financeiro/salvar_fatura','POST',{chave:randomUUID(),cartao_id:nextDueCard.id,competencia:currentCompetency,
      fechamento:currentCompetency+'-27',vencimento:nextMonth+'-08',tipo:'Confirmado',valor:'4705.55',
      categoria_consolidada_id:expense.id,revisao:0,detalhado:'0.00'});
    const withNextDue=await request('financeiro/central?data=competencia');
    assert.equal(withNextDue.totalizadores.faturas,(Number(projectedBeforeInvoice.totalizadores.faturas)+4705.55).toFixed(2));
    assert.equal(withNextDue.projecao_disponivel.faturas,projectedBeforeInvoice.projecao_disponivel.faturas);
    await page.goto(paying);
    const titleMonth=page.getByRole('group',{name:'Filtro rápido · Vencimento'}).getByLabel('Vencimento',{exact:true});
    const invoice=grid.getByText(/Fatura · Fatura do mês com vencimento seguinte/);
    const openTotal=page.getByLabel('Indicadores dos registros filtrados').getByText('Total em aberto',{exact:true}).locator('..');
    const search=page.getByRole('combobox',{name:'Pesquisa com tags'});
    await search.fill('"Fatura do mês com vencimento seguinte"');
    await search.press('Enter');
    await titleMonth.fill(currentCompetency);
    await openTotal.getByText('R$ 0,00',{exact:true}).waitFor();
    await invoice.waitFor({state:'hidden'});
    await titleMonth.fill(nextMonth);
    await invoice.waitFor();
    await openTotal.getByText('R$ 4.705,55',{exact:true}).waitFor();
    await page.goto(central);
    const dueCurrent=await request('financeiro/central');
    const dueNext=await request('financeiro/central?de='+nextMonth+'-01&ate='+nextMonth+'-08');
    assert.equal(dueCurrent.rows.some(row=>row.cartao_id===nextDueCard.id&&row.fatura_id),false);
    assert.ok(dueNext.rows.some(row=>row.cartao_id===nextDueCard.id&&row.fatura_id&&row.valor==='4705.55'));
    const brl=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
    const cutoff=withNextDue.ate.split('-').reverse().join('/');
    await totals.getByRole('button',{name:/^Faturas de cartões/})
      .getByText(brl.format(Number(dueCurrent.totalizadores_vencimento.faturas)),{exact:true}).waitFor();
    const cashInvoices=indicators.getByRole('button',{name:new RegExp('^Faturas no caixa até '+cutoff.slice(0,5))});
    await cashInvoices.getByText(brl.format(Number(withNextDue.projecao_disponivel.faturas)),{exact:true}).waitFor();
    await cashInvoices.click();
    await dialog.getByText('A projeção de caixa considera as faturas pelo vencimento até '+cutoff+'.',{exact:true}).waitFor();
    await dialog.getByRole('button',{name:'Fechar',exact:true}).click();

    const olderDate=new Date(Date.UTC(year,month-1,0)).toISOString().slice(0,10);
    await request('financeiro/lancar','POST',{chave:randomUUID(),natureza:'Despesa',descricao:'Atraso de mês anterior',
      ocorrencia:olderDate,competencia:olderDate,vencimento:olderDate,valor:'81.29',
      rateios:[{categoria_id:expense.id,valor:'81.29'}]});
    const current=await request('financeiro/central');
    const monthlyTotal=brl.format(Number(current.totalizadores_vencimento.pagar));
    const olderTotal=brl.format(Number(current.atrasos_anteriores.vencido));
    assert.ok(Number(current.totalizadores.pagar)>Number(current.totalizadores_vencimento.pagar));
    await page.route(url=>url.pathname==='/api/v1/financeiro/central',async route=>{
      const response=await route.fetch();
      const legacy=await response.json();
      delete legacy.totalizadores_vencimento;
      delete legacy.atrasos_anteriores;
      await route.fulfill({response,json:legacy});
    },{times:1});
    await page.reload();
    await totals.getByRole('button',{name:/^Total a pagar R\$/}).getByText(monthlyTotal,{exact:true}).waitFor();
    const older=totals.getByRole('button',{name:/^Vencidos de períodos anteriores/});
    await older.getByText(olderTotal,{exact:true}).waitFor();
    await older.click();
    await page.getByRole('grid',{name:'Compromissos financeiros'}).getByText('Atraso de mês anterior',{exact:true}).waitFor();
  });
  assert.deepEqual(exceptions,[]);
});

