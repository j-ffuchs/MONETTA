import test from 'node:test';
import assert from 'node:assert/strict';
import {getListaTags,processarTextoParaTags} from '../../frontend/shared/components/TagSearchPanel/utils/parser.ts';

test('TagSearchPanel reconhece frases, valores em reais, exclusões e datas',()=>{
  const agora=new Date('2026-12-02T01:30:00Z');
  const tags=getListaTags(processarTextoParaTags('"Despesa corrigida" >R$ 25,00 -cotidiana >=2000 HOJE ONTEM',[],agora));
  assert.deepEqual(tags,[
    {valor:'Despesa corrigida',operador:'=',tipo:'S'},
    {valor:'R$ 25,00',operador:'>',tipo:'F'},
    {valor:'cotidiana',operador:'<>',tipo:'S'},
    {valor:'2000',operador:'>=',tipo:'I'},
    {valor:'01/12/2026',operador:'=',tipo:'D'},
    {valor:'30/11/2026',operador:'=',tipo:'D'},
  ]);
});
