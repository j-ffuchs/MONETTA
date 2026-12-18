import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {chromium} from 'playwright-core';
import {build} from 'vite';

test('Ações do MonettaGrid compartilham seleção, confirmação e escopo de teclado',{skip:!process.env.CHROME_PATH},async t=>{
  const fixture=fileURLToPath(new URL('./fixtures/grid-actions.jsx',import.meta.url));
  const bundle=await build({configFile:false,logLevel:'error',define:{'process.env.NODE_ENV':'"production"'},
    build:{write:false,minify:false,lib:{entry:fixture,name:'GridActionsFixture',formats:['iife']}}});
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  page.setDefaultTimeout(7000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.setContent('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div>');
  await page.addScriptTag({content:bundle[0].output.find(file=>file.isEntry).code});

  const grid=page.getByRole('grid',{name:'Lançamentos de teste'});
  const read=page.getByRole('grid',{name:'Consulta de teste'});
  const cell=(name,table=grid)=>table.getByRole('gridcell',{name,exact:true});
  const button=name=>page.getByRole('button',{name,exact:true});
  const dialog=name=>page.getByRole('dialog',{name});
  const selected=name=>grid.getByRole('row',{selected:true}).getByRole('gridcell',{name,exact:true});
  const toolbar=page.getByRole('toolbar',{name:'Ferramentas do grid'}).first();
  const layout=toolbar.getByRole('group',{name:'Layout do grid'});
  const layoutButton=name=>layout.getByRole('button',{name,exact:true});
  async function checkValueColors(red){
    const colorOf=locator=>locator.evaluate(element=>getComputedStyle(element).color);
    const value=(row,column)=>read.getByRole('row',{name:row,exact:true}).locator(`[data-column="${column}"] .tdg-text`);
    assert.equal(await colorOf(value('Somente consulta','saldo').locator('strong')),red);
    assert.equal(await colorOf(value('Somente consulta','variacao')),red);
    assert.notEqual(await colorOf(value('Somente consulta','codigo')),red);
    assert.notEqual(await colorOf(value('Valor positivo','saldo')),red);
    assert.notEqual(await colorOf(value('Valor positivo','variacao')),red);
    assert.notEqual(await colorOf(value('Valor vazio','saldo')),red);
    assert.equal(await colorOf(read.getByRole('gridcell',{name:/Saldo: Soma/}).locator('span')),red);
  }
  async function checkToolbar(){
    const first=toolbar.getByRole('button').first();
    assert.equal(await first.getAttribute('aria-label'),'Atualizar lista');
    assert.equal((await first.textContent()).trim(),'');
    assert.deepEqual(await layout.getByRole('button').evaluateAll(buttons=>buttons.map(item=>item.getAttribute('aria-label'))),[
      'Ajustar todas as colunas','Mostrar/ocultar colunas','Agrupar colunas…','Alternar densidade','Mais opções do grid',
    ]);
    assert.equal(await toolbar.getByRole('button').last().getAttribute('aria-label'),'Mais opções do grid');
    const rightGap=await layout.evaluate(group=>group.closest('[role="toolbar"]').getBoundingClientRect().right-group.getBoundingClientRect().right);
    assert.ok(rightGap>=0&&rightGap<24);
  }

  await grid.waitFor();
  await checkValueColors('rgb(185, 28, 28)');
  await checkToolbar();
  await button('Atualizar lista').click();
  await page.getByLabel('Atualizações').filter({hasText:'1'}).waitFor();
  const columnResize=grid.getByRole('columnheader',{name:/Nome/}).getByRole('separator');
  const originalWidth=await columnResize.getAttribute('aria-valuenow');
  await layoutButton('Ajustar todas as colunas').click();
  assert.notEqual(await columnResize.getAttribute('aria-valuenow'),originalWidth);
  assert.equal(await button('Alterar').isDisabled(),true);
  assert.equal(await button('Excluir').isDisabled(),true);
  await grid.press('Delete');
  assert.equal(await page.getByRole('dialog').count(),0);

  await button('Incluir').click();
  await dialog('Incluir lançamento').getByRole('button',{name:'Cancelar',exact:true}).click();
  await grid.press('Insert');
  const add=dialog('Incluir lançamento');
  await add.getByRole('textbox',{name:'Descrição'}).fill('Delta');
  await add.getByRole('textbox').press('Delete');
  await add.getByRole('button',{name:'Salvar',exact:true}).click();
  await selected('Delta').waitFor();
  assert.equal(await grid.evaluate(element=>element===document.activeElement),true);

  await cell('Alfa').click();
  for(const open of [()=>button('Alterar').click(),()=>grid.press('Enter'),()=>grid.press('F2'),()=>cell('Alfa').dblclick()]){
    await open();
    await dialog('Alterar Alfa').getByRole('button',{name:'Cancelar',exact:true}).click();
  }
  await button('Alterar').click();
  await dialog('Alterar Alfa').getByRole('button',{name:'Salvar',exact:true}).click();
  await selected('Alfa').waitFor();
  await grid.press('F5');
  await page.getByLabel('Atualizações').filter({hasText:'2'}).waitFor();
  await selected('Alfa').waitFor();
  await cell('Beta').click();
  assert.equal(await button('Alterar').isDisabled(),true);
  assert.equal(await button('Excluir').isDisabled(),true);
  await grid.press('Enter');
  await grid.press('Delete');
  assert.equal(await page.getByRole('dialog').count(),0);
  await grid.press('ArrowUp');
  await selected('Alfa').waitFor();
  await grid.dispatchEvent('keydown',{key:'Delete',repeat:true});
  assert.equal(await page.getByRole('dialog').count(),0);
  await grid.press('Shift+F10');
  await page.getByRole('menu',{name:'Menu de contexto do grid'}).waitFor();
  await page.keyboard.press('Escape');

  await cell('Alfa').click({button:'right'});
  await page.getByRole('menuitem',{name:/^Alterar/}).click();
  await dialog('Alterar Alfa').getByRole('button',{name:'Cancelar',exact:true}).click();
  await cell('10').click();
  const inline=grid.locator('[data-grid-cell-editor] input');
  await inline.fill('12');
  await inline.press('Delete');
  await inline.press('Enter');
  await page.getByLabel('Edições inline').filter({hasText:'1'}).waitFor();

  await button('Filtros').click();
  await dialog('Filtros').getByRole('textbox',{name:'Busca do filtro'}).press('Delete');
  await dialog('Filtros').getByRole('button',{name:'Cancelar',exact:true}).click();
  await cell('Somente consulta',read).click();
  await read.press('Delete');
  assert.equal(await page.getByRole('dialog').count(),0);
  await read.press('Enter');
  await dialog('Somente consulta').getByRole('button',{name:'Fechar',exact:true}).click();

  await cell('Alfa').click();
  await button('Ação assíncrona').click();
  await grid.press('Enter');
  await grid.press('Delete');
  assert.equal(await page.getByRole('dialog').count(),0);
  assert.equal(await page.getByLabel('Chamadas').textContent(),'1');
  await page.evaluate(()=>window.finishGridAction());
  await page.getByText('Falha do serviço de teste.').waitFor();

  await grid.press('Delete');
  const confirmation=page.getByRole('dialog');
  await confirmation.getByRole('button',{name:'Cancelar',exact:true}).click();
  await button('Excluir').click();
  await confirmation.getByRole('button',{name:'Excluir definitivamente',exact:true}).click();
  await selected('Beta').waitFor();
  assert.equal(await cell('Alfa').count(),0);
  await cell('Delta').click({button:'right'});
  await page.getByRole('menuitem',{name:/Excluir definitivamente/}).click();
  await confirmation.getByRole('button',{name:'Excluir definitivamente',exact:true}).click();
  await selected('Gama').waitFor();

  await page.setViewportSize({width:390,height:844});
  const gridBackground=()=>grid.evaluate(element=>getComputedStyle(element.closest('.MuiPaper-root')).backgroundColor);
  const light=await gridBackground();
  await button('Tema').click();
  assert.notEqual(await gridBackground(),light);
  await checkValueColors('rgb(252, 165, 165)');
  await checkToolbar();
  await button('Mais ações').first().click();
  await page.getByRole('menuitem',{name:'Ação assíncrona'}).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await layoutButton('Mostrar/ocultar colunas').click();
  await dialog('Colunas').waitFor();
  await page.keyboard.press('Escape');
  await layoutButton('Agrupar colunas…').click();
  await dialog('Agrupar colunas').waitFor();
  await page.keyboard.press('Escape');
  const density=layoutButton('Alternar densidade');
  assert.equal(await density.getAttribute('aria-pressed'),'false');
  await density.click();
  assert.equal(await density.getAttribute('aria-pressed'),'true');
  await layoutButton('Mais opções do grid').click();
  const fullMenu=page.getByRole('menu',{name:'Mais opções do grid'});
  await fullMenu.getByRole('menuitem',{name:'Ajustar todas as colunas'}).waitFor();
  await fullMenu.getByRole('menuitem',{name:'Restaurar layout padrão'}).waitFor();
  await fullMenu.getByRole('menuitemcheckbox',{name:'Quebra de linha (autoaltura)'}).waitFor();
  await page.keyboard.press('Escape');
  await button('Exportar').first().click();
  await page.getByRole('dialog',{name:/Exportar/}).waitFor();
  assert.deepEqual(errors,[]);
});
