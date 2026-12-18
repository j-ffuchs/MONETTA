import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {chromium} from 'playwright-core';
import {build} from 'vite';

async function buildLookupFixture(){
  const fixture=fileURLToPath(new URL('./fixtures/lookup.jsx',import.meta.url));
  const bundle=await build({configFile:false,logLevel:'error',define:{'process.env.NODE_ENV':'"production"'},
    build:{write:false,minify:false,lib:{entry:fixture,name:'LookupFixture',formats:['iife']}}});
  return bundle[0].output.find(file=>file.isEntry).code;
}

test('MonettaLookup pesquisa e confirma somente IDs dentro de formulários',{skip:!process.env.CHROME_PATH},async t=>{
  const script=await buildLookupFixture();
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:760}});
  const exceptions=[];
  page.on('pageerror',error=>exceptions.push(error.message));
  await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div>');
  await page.addScriptTag({content:script});

  const dialog=page.getByRole('dialog',{name:'Seleção de registros'});
  const required=dialog.getByRole('combobox',{name:'Registro',exact:true});
  const optional=dialog.getByRole('combobox',{name:'Registro opcional'});
  const multiple=dialog.getByRole('combobox',{name:'Registros múltiplos'});
  const submit=dialog.getByRole('button',{name:'Salvar'});
  const id=name=>dialog.locator(`input[type=hidden][name=${name}]`).inputValue();
  const valid=field=>field.evaluate(input=>input.validity.valid);
  const identical=page.getByRole('option',{name:'Cartão de crédito Nubank',exact:true});
  const unchanged=await id('registro');
  assert.equal(unchanged,'');
  assert.equal(await valid(required),false);

  await required.click();
  await identical.last().waitFor();
  for(const term of ['Cartão','de CREDITO','nubank','  NUBANK   credito  ','credito nubank']){
    await required.fill(term);
    assert.equal(await identical.count(),2,term);
    assert.equal(await page.getByRole('option').count(),2,term);
    assert.equal(await id('registro'),'');
  }
  await required.fill('sem correspondência');
  await page.getByText('Nenhum registro encontrado').waitFor();
  await required.press('Enter');
  assert.equal(await dialog.locator('output').count(),0);
  await submit.click();
  assert.equal(await dialog.locator('output').count(),0);

  await required.fill('nubank credito');
  await required.press('ArrowDown');
  await required.press('ArrowDown');
  await required.press('Enter');
  assert.equal(await required.inputValue(),'Cartão de crédito Nubank');
  assert.equal(await id('registro'),'cartao-b');
  assert.equal(await dialog.locator('output').count(),0);
  await required.fill('busca descartada');
  await required.press('Escape');
  assert.equal(await required.inputValue(),'Cartão de crédito Nubank');
  await required.press('Tab');
  assert.equal(await optional.evaluate(input=>input===document.activeElement),true);

  await optional.click();
  await page.getByText('Carregando registros…').waitFor();
  await dialog.getByRole('button',{name:'Receber opções'}).click();
  assert.equal(await optional.inputValue(),'Conta financeira corrente');
  assert.equal(await id('opcional'),'conta');
  await optional.focus();
  await dialog.getByRole('button',{name:'Limpar seleção',exact:true}).first().click();
  assert.equal(await id('opcional'),'');
  await optional.fill('CORRENTE financeira');
  await page.getByRole('option',{name:'Conta financeira corrente'}).click();
  await optional.fill('nome que não foi selecionado');
  await optional.press('Tab');
  assert.equal(await optional.inputValue(),'Conta financeira corrente');

  await multiple.fill('corrente');
  await page.getByRole('option',{name:'Conta financeira corrente'}).click();
  await dialog.getByRole('button',{name:'Preencher registro'}).click();
  assert.equal(await id('registro'),'cartao-a');
  await submit.click();
  assert.deepEqual(JSON.parse(await dialog.locator('output').textContent()),[
    ['registro','cartao-a'],['opcional','conta'],['tags','cartao-b'],['tags','conta'],
  ]);
  assert.equal(await dialog.evaluate(element=>element.scrollWidth<=innerWidth),true);
  assert.deepEqual(exceptions,[]);
});

test('Cadastro integrado encadeia editores, preserva a origem e seleciona registros elegíveis',
  {skip:!process.env.CHROME_PATH},async t=>{
  const script=await buildLookupFixture();
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:760}});
  const exceptions=[];
  page.on('pageerror',error=>exceptions.push(error.message));
  await page.route('https://monetta.test/**',route=>route.fulfill({
    contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width"><div id="root"></div>',
  }));
  await page.goto('https://monetta.test/?theme=dark#integrated');
  await page.addScriptTag({content:script});
  const origin=page.getByRole('dialog',{name:'Lançar despesa'});
  const readonly=origin.getByRole('combobox',{name:'Somente leitura'});
  await page.waitForFunction(()=>document.querySelector('input[readonly][role=combobox]')?.value==='Despesa existente');
  assert.equal(await readonly.inputValue(),'Despesa existente');
  await origin.getByRole('textbox',{name:'Descrição da despesa'}).fill('Compra preservada');
  const creditorInput=origin.getByRole('combobox',{name:'Credor',exact:true});
  await creditorInput.fill('Serviços de Março');
  await page.getByRole('option',{name:'Cadastrar “Serviços de Março”'}).click();
  const creditor=page.getByRole('dialog',{name:'Nova contraparte'});
  const creditorName=creditor.getByRole('textbox',{name:'Nome',exact:true});
  assert.equal(await creditorName.inputValue(),'Serviços de Março');
  await creditor.getByRole('button',{name:'Nova categoria'}).click();
  const category=page.getByRole('dialog',{name:'Nova categoria'});
  assert.equal(await category.getByRole('button',{name:'Nova categoria'}).count(),0);
  await page.keyboard.press('Escape');
  await category.waitFor({state:'hidden'});
  assert.equal(await creditorName.inputValue(),'Serviços de Março');
  await creditor.getByRole('button',{name:'Nova categoria'}).click();
  const nature=category.getByRole('combobox',{name:/^Natureza/});
  const parent=category.getByRole('combobox',{name:'Categoria superior',exact:true});
  assert.equal(await nature.evaluate(input=>Boolean(input.compareDocumentPosition(
    input.closest('form').querySelector('input[role=combobox]'))&Node.DOCUMENT_POSITION_FOLLOWING)),true);
  await parent.fill('Grupo superior');
  await page.getByRole('option',{name:'Grupo superior de despesa'}).click();
  await nature.click();
  await page.getByRole('option',{name:'Receita',exact:true}).click();
  assert.equal(await parent.inputValue(),'');
  await parent.fill('Grupo superior');
  await page.getByRole('option',{name:'Grupo superior de receita'}).waitFor();
  assert.equal(await page.getByRole('option',{name:'Grupo superior de despesa'}).count(),0);
  await page.getByRole('option',{name:'Grupo superior de receita'}).click();
  await nature.click();
  await page.getByRole('option',{name:'Despesa',exact:true}).click();
  assert.equal(await parent.inputValue(),'');
  await category.getByRole('textbox',{name:'Nome',exact:true}).fill('Manutenção de março');
  await category.getByRole('button',{name:'Salvar',exact:true}).click();
  await category.waitFor({state:'hidden'});
  assert.equal(await creditor.getByRole('combobox',{name:'Categoria padrão'}).inputValue(),'Manutenção de março');
  await creditorName.fill('Falha simulada');
  await creditor.getByRole('button',{name:'Salvar',exact:true}).click();
  await creditor.getByText('Cadastro temporariamente indisponível.').waitFor();
  await creditorName.fill('Serviços de Março');
  await creditor.getByRole('button',{name:'Salvar',exact:true}).click();
  await creditor.waitFor({state:'hidden'});
  assert.equal(await creditorInput.inputValue(),'Serviços de Março');
  assert.equal(await origin.getByRole('combobox',{name:'Categoria da despesa'}).inputValue(),'Manutenção de março');
  assert.equal(await origin.getByRole('textbox',{name:'Descrição da despesa'}).inputValue(),'Compra preservada');

  await origin.getByRole('button',{name:'Nova categoria'}).click();
  await category.getByRole('textbox',{name:'Nome',exact:true}).fill('Venda eventual');
  await category.getByRole('combobox',{name:'Natureza'}).click();
  await page.getByRole('option',{name:'Receita',exact:true}).click();
  await category.getByRole('button',{name:'Salvar',exact:true}).click();
  await category.waitFor({state:'hidden'});
  await page.getByText(/fora dos critérios deste campo/).waitFor();
  assert.equal(await origin.getByRole('combobox',{name:'Categoria da despesa'}).inputValue(),'Manutenção de março');

  await origin.getByRole('button',{name:'Nova categoria'}).click();
  await category.getByRole('textbox',{name:'Nome',exact:true}).fill('Despesa existente');
  await category.getByRole('button',{name:'Salvar',exact:true}).click();
  await category.getByRole('button',{name:'Usar categoria existente'}).click();
  await category.waitFor({state:'hidden'});
  assert.equal(await origin.getByRole('combobox',{name:'Categoria da despesa'}).inputValue(),'Despesa existente');

  await page.setViewportSize({width:1280,height:820});
  await origin.getByRole('button',{name:'Editar contraparte'}).click();
  const edit=page.getByRole('dialog',{name:'Editar contraparte'});
  await edit.getByRole('textbox',{name:'Nome',exact:true}).fill('Serviços de Abril');
  await edit.getByRole('button',{name:'Salvar',exact:true}).click();
  await edit.waitFor({state:'hidden'});
  assert.equal(await creditorInput.inputValue(),'Serviços de Abril');
  await origin.getByRole('button',{name:'Fechar',exact:true}).click();
  await page.getByRole('button',{name:'Abrir lançamento'}).click();
  await creditorInput.fill('abril serviços');
  await page.getByRole('option',{name:'Serviços de Abril'}).waitFor();
  assert.deepEqual(exceptions,[]);

  await page.goto('https://monetta.test/?role=Consulta#integrated');
  await page.addScriptTag({content:script});
  await origin.waitFor();
  assert.equal(await origin.getByRole('button',{name:/Nova categoria|Nova contraparte|Editar categoria/}).count(),0);
});
