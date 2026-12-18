import assert from 'node:assert/strict';
import test from 'node:test';
import {competencyParams,currentMonth,matchesCompetency,monthEnd,monthSelection,periodParams,shiftMonth,validMonth} from '../../frontend/competencia.js';
import {condicaoCompetencia,lerCompetencia,lerPeriodo} from '../competencia.js';

test('O mês civil local inicial e as setas preservam virada de ano e fevereiro bissexto',()=>{
  assert.equal(currentMonth(new Date(2027,0,1,0,15)),'2027-01');
  assert.equal(shiftMonth('2026-12',1),'2027-01');
  assert.equal(shiftMonth('2027-01',-1),'2026-12');
  assert.equal(monthEnd('2024-02'),'2024-02-29');
  assert.equal(monthEnd('2025-02'),'2025-02-28');
  assert.equal(validMonth('2026-13'),false);
  const february=monthSelection('2024-02');
  assert.deepEqual(competencyParams(february),{competenciaDe:'2024-02-01',competenciaAntes:'2024-03-01'});
  assert.equal(matchesCompetency('2024-02-29',february),true);
  assert.equal(matchesCompetency('2024-03-01',february),false);
  assert.equal(matchesCompetency(null,february),false);
  assert.equal(matchesCompetency(null,{...february,mode:'all'}),true);
  const last=monthSelection('9999-12');
  assert.equal(matchesCompetency('9999-12-31',last),true);
  assert.equal(lerCompetencia(competencyParams(last)).antes,'10000-01-01');
});

test('A faixa personalizada é independente e os limites da API usam parâmetros',()=>{
  const selected={...monthSelection('2024-03'),mode:'range',from:'2024-02-03',until:'2024-02-29'};
  assert.equal(matchesCompetency('2024-02-29',selected),true);
  assert.equal(matchesCompetency('2024-03-01',selected),false);
  const params=['família'];
  assert.equal(condicaoCompetencia('d.competencia',params,lerCompetencia(competencyParams(selected))),
    ' AND d.competencia>=$2::date AND d.competencia<=$3::date');
  assert.deepEqual(params,['família','2024-02-03','2024-02-29']);
  assert.equal(condicaoCompetencia('d.competencia',params,lerCompetencia({})),'');
});

test('Vencimento e realização usam limites civis parametrizados e independentes',()=>{
  const december=periodParams(monthSelection('2026-12'),'vencimento');
  const february=periodParams(monthSelection('2028-02'),'realizacao');
  const params=[];
  assert.equal(condicaoCompetencia('t.vencimento',params,lerPeriodo(december,'vencimento')),
    ' AND t.vencimento>=$1::date AND t.vencimento<$2::date');
  assert.equal(condicaoCompetencia('data',params,lerPeriodo(february,'realizacao')),
    ' AND data>=$3::date AND data<$4::date');
  assert.deepEqual(params,['2026-12-01','2027-01-01','2028-02-01','2028-03-01']);
  assert.deepEqual(periodParams({mode:'all'},'vencimento'),{});
});
