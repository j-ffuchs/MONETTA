import {bloquearManutencao,exigirPermissao,reject} from './services.js';
import {condicaoPeriodo,lerCompetencia,lerPeriodo} from './competencia.js';
import {centavos,decimal,dia} from './valores.js';
import {dataDoMes,mes,referenciaFaturaSql} from './ciclos.js';
import {calcularPrevisoes} from './previsoes.js';

const hoje="(now() AT TIME ZONE 'America/Sao_Paulo')::date";
const inicioMes=`date_trunc('month',${hoje})::date`;
const fimMes=`(${inicioMes}+interval '1 month - 1 day')::date`;

function datas(query){
  const de=query.de===undefined?null:dia(query.de);
  const ate=query.ate===undefined?null:dia(query.ate);
  if(de&&ate&&de>ate) reject(400,'Período inválido.');
  return [de,ate];
}

export const detalhesTitulos=(central=false,realizacao=null)=>`SELECT t.*,t.vencimento::text,t.ultima_liquidacao::text AS data_liquidacao,
  ${referenciaFaturaSql('f.vencimento')} AS mes_referencia,
  CASE WHEN t.cancelado OR d.receita_recorrente_suprimida THEN 'Cancelado' WHEN t.saldo=0 AND t.valor=0 THEN 'Sem crédito'
    WHEN t.saldo=0 THEN 'Liquidado' WHEN t.baixado>0 THEN 'Parcial' ELSE 'Pendente' END AS situacao,
  CASE WHEN t.saldo<=0 OR t.cancelado THEN NULL WHEN t.vencimento<${hoje} THEN 'Vencido'
    WHEN t.vencimento=${hoje} THEN 'Vence hoje' ELSE 'A vencer' END AS prazo,
  CASE WHEN f.id IS NOT NULL THEN 'Fatura'
    WHEN EXISTS(SELECT 1 FROM objetivos x WHERE x.grupo_id=t.grupo_id AND x.documento_id=d.id AND x.tipo='divida')
      THEN 'Empréstimo ou financiamento'
    WHEN coalesce(d.recorrencia_id,d.receita_recorrente_id) IS NOT NULL THEN 'Recorrência'
    WHEN o.tipo='comprar_vista' THEN 'Compra à vista'
    WHEN dp.quantidade>1 THEN 'Parcelamento' ELSE 'Avulso' END AS origem,
  coalesce(d.descricao,concat_ws(' · ','Fatura',c.nome,to_char(f.vencimento,'MM/YYYY'))) AS descricao,
  coalesce(d.identificador_documento,d.id::text,'Fatura '||f.id) AS codigo,
  coalesce(d.competencia,f.competencia)::text AS competencia,d.ocorrencia::text,d.referencia,d.observacoes,
  d.contraparte_id,coalesce(p.nome,c.nome) AS contraparte,d.recorrencia_id,d.receita_recorrente_id,
  a.nome AS conta,m.nome AS pagamento,r.categorias,r.categoria_ids,${central?`c.nome AS cartao,
  fp.divergente,fp.incremento_previsto,fp.valor_previsto,fp.valor_informado,fp.valor_confirmado,fp.estado AS estado_fatura,
  fp.detalhado,fp.complemento,d.previsto,
  EXISTS(SELECT 1 FROM parcelas p JOIN lancamentos_financeiros cr ON cr.id=p.documento_id
    WHERE p.fatura_id=f.id AND p.cancelado<p.valor AND cr.recorrencia_id IS NOT NULL) AS contem_recorrencia,
  coalesce(a.projetar,true) AS projetar,`:''}
  b.nome AS instituicao_financeira,
  pa.numero,dp.quantidade,dp.versao,
  CASE WHEN o.tipo='comprar_vista' OR d.receita_recorrente_suprimida THEN NULL
    WHEN dp.edicao IS NOT NULL THEN dp.edicao WHEN dp.pendente>0 AND dp.baixado>0 AND dp.cancelado=0 THEN 'descritiva' END AS edicao,
  (o.tipo IS DISTINCT FROM 'comprar_vista' AND NOT coalesce(fp.divergente OR
    (fp.valor_previsto IS NOT NULL AND fp.valor_confirmado IS NULL),false)) AS baixa_direta,
  coalesce(lp.total,0) AS liquidado_periodo,lp.contas AS contas_liquidadas,lp.meios AS meios_liquidados
 FROM titulos_financeiros_posicao t
 LEFT JOIN lancamentos_financeiros d ON d.id=t.documento_id
 LEFT JOIN documentos_posicao dp ON dp.id=d.id
 LEFT JOIN operacoes_financeiras o ON o.id=d.operacao_id
 LEFT JOIN parcelas pa ON pa.id=t.parcela_id
 LEFT JOIN faturas_cartao f ON f.id=t.fatura_id
 LEFT JOIN posicao_faturas fp ON fp.id=t.fatura_id
 LEFT JOIN cartoes_credito c ON c.id=t.cartao_id
 LEFT JOIN bancos b ON b.id=c.banco_id
 LEFT JOIN contas_financeiras a ON a.id=t.conta_id LEFT JOIN tipos_pagamento m ON m.id=t.pagamento_id
 LEFT JOIN contrapartes p ON p.id=d.contraparte_id
 LEFT JOIN LATERAL (
   SELECT string_agg(cat.nome,', ' ORDER BY cat.nome) AS categorias,array_agg(cat.id::text) AS categoria_ids
   FROM (
     SELECT categoria_id FROM lancamentos_rateios WHERE documento_id=d.id
     UNION SELECT categoria_id FROM faturas_rateios WHERE fatura_id=f.id
     UNION SELECT fp.categoria_consolidada_id WHERE fp.complemento>0
     UNION SELECT lr.categoria_id FROM parcelas p JOIN lancamentos_rateios lr ON lr.documento_id=p.documento_id
        WHERE p.fatura_id=f.id AND p.cancelado<p.valor
   ) r JOIN categorias cat ON cat.id=r.categoria_id
 ) r ON true
 LEFT JOIN LATERAL (
   SELECT ${realizacao===null?`sum(valor) FILTER(WHERE data BETWEEN coalesce($3::date,${inicioMes}) AND coalesce($4::date,${fimMes}))`:'sum(valor)'} AS total,
      array_agg(DISTINCT conta_id::text) AS contas,array_agg(DISTINCT pagamento_id::text) AS meios FROM (
     ${realizacao===null?`SELECT l.valor,l.data,l.conta_id,l.pagamento_id FROM liquidacoes l WHERE l.parcela_id=t.parcela_id AND l.estorno_id IS NULL
     UNION ALL
     SELECT -e.valor,e.data,m.conta_id,e.pagamento_id FROM eventos_fatura e
     LEFT JOIN movimentacoes_conta m ON m.operacao_id=e.operacao_id
     WHERE e.fatura_id=t.fatura_id AND e.tipo='Pagamento'
       AND NOT EXISTS(SELECT 1 FROM eventos_fatura r WHERE r.pagamento_revertido=e.id)`:`
     SELECT l.valor,l.data,l.conta_id,l.pagamento_id FROM liquidacoes l WHERE l.parcela_id=t.parcela_id
     UNION ALL
     SELECT -l.valor,m.data_efetiva,l.conta_id,l.pagamento_id FROM liquidacoes l
     JOIN movimentacoes_conta m ON m.operacao_id=l.estorno_id AND m.conta_id=l.conta_id AND m.natureza='estorno'
     WHERE l.parcela_id=t.parcela_id
     UNION ALL
     SELECT -e.valor,m.data_efetiva,m.conta_id,e.pagamento_id FROM eventos_fatura e
     JOIN movimentacoes_conta m ON m.operacao_id=e.operacao_id
     WHERE e.fatura_id=t.fatura_id AND e.tipo IN ('Pagamento','Reversão de pagamento')`}
   ) valores${realizacao===null?'':' WHERE true'+realizacao}
 ) lp ON true`;

async function listar({q,user,req},natureza){
  await bloquearManutencao(q,user.grupo_id,{leitura:true});
  const porRealizacao=req.query.realizacao!==undefined;
  if(porRealizacao&&req.query.realizacao!=='1')reject(400,'Filtro de realização inválido.');
  const params=[user.grupo_id,natureza,...(porRealizacao?[]:datas(req.query))];
  const competencia=condicaoPeriodo('coalesce(d.competencia,f.competencia)',params,lerCompetencia(req.query));
  const vencimento=condicaoPeriodo('t.vencimento',params,lerPeriodo(req.query,'vencimento'));
  const realizacao=porRealizacao?condicaoPeriodo('data',params,lerPeriodo(req.query,'realizacao')):null;
  let where=' WHERE t.grupo_id=$1 AND t.natureza=$2'+competencia+vencimento;
  if(porRealizacao)where+=' AND lp.total IS NOT NULL';
  if(req.query.pendentes!==undefined){
    if(req.query.pendentes!=='1')reject(400,'Filtro de pendências inválido.');
    where+=' AND t.saldo>0 AND NOT t.cancelado AND NOT coalesce(d.receita_recorrente_suprimida,false)';
  }
  if(req.query.titulo!==undefined){
    if(!tituloValido(req.query.titulo))reject(400,'Identificador inválido.');
    where+=' AND t.id=$'+params.push(req.query.titulo);
  }
  return q(detalhesTitulos(false,realizacao)+where+' ORDER BY t.vencimento,t.id',params);
}

const tituloValido=value=>typeof value==='string'&&/^(parcela|fatura)-[1-9]\d{0,17}$/.test(value);

async function historico({q,user,req}){
  if(!tituloValido(req.params.id)) reject(400,'Identificador inválido.');
  await bloquearManutencao(q,user.grupo_id,{leitura:true});
  const bind=[user.grupo_id,req.params.id];
  const [t]=await q('SELECT * FROM titulos_financeiros_posicao WHERE grupo_id=$1 AND id=$2',bind);
  if(!t) reject(404,'Título não encontrado.');
  if(t.fatura_id){
    const rows=await q(`SELECT e.id,e.tipo AS evento,e.descricao,e.data::text,o.criado_em AS instante,u.nome AS usuario,abs(e.valor) AS efetivo,
      a.nome AS conta,p.nome AS pagamento,m.id AS movimento_id,m.conciliacao_id,e.observacoes,e.comprovante,
      (e.tipo='Pagamento' AND NOT EXISTS(SELECT 1 FROM eventos_fatura r WHERE r.pagamento_revertido=e.id)) AS estornavel
      FROM eventos_fatura e JOIN operacoes_financeiras o ON o.id=e.operacao_id JOIN usuarios u ON u.id=o.criado_por
      LEFT JOIN movimentacoes_conta m ON m.operacao_id=e.operacao_id LEFT JOIN contas_financeiras a ON a.id=m.conta_id
      LEFT JOIN tipos_pagamento p ON p.id=e.pagamento_id
      WHERE e.grupo_id=$1 AND e.fatura_id=$2 ORDER BY o.criado_em,e.id`,[user.grupo_id,t.fatura_id]);
    return {eventos:rows,liquidacoes:rows.filter(row=>row.evento==='Pagamento')};
  }
  const ids=[user.grupo_id,t.documento_id,t.parcela_id];
  const liquidacoes=await q(`SELECT l.id,l.data::text,l.principal,l.valor AS efetivo,l.juros,l.multa,l.desconto,l.observacoes,l.comprovante,
    l.estorno_id,o.criado_em AS instante,u.nome AS usuario,m.id AS movimento_id,m.conciliacao_id,
    a.nome AS conta,p.nome AS pagamento,e.criado_em AS estornado_em,ue.nome AS estornado_por,
    (l.estorno_id IS NULL AND o.tipo<>'comprar_vista') AS estornavel
    FROM liquidacoes l JOIN operacoes_financeiras o ON o.id=l.operacao_id JOIN usuarios u ON u.id=o.criado_por
    JOIN contas_financeiras a ON a.id=l.conta_id JOIN tipos_pagamento p ON p.id=l.pagamento_id
    LEFT JOIN movimentacoes_conta m ON m.operacao_id=l.operacao_id
    LEFT JOIN operacoes_financeiras e ON e.id=l.estorno_id LEFT JOIN usuarios ue ON ue.id=e.criado_por
    WHERE l.grupo_id=$1 AND l.parcela_id=$2 ORDER BY o.criado_em,l.id`,[user.grupo_id,t.parcela_id]);
  const eventos=await q(`SELECT * FROM (
    SELECT 'origem' AS id,o.criado_em AS instante,u.nome AS usuario,
      CASE WHEN d.recorrencia_id IS NOT NULL OR d.receita_recorrente_id IS NOT NULL THEN 'gerar_titulo_recorrente' ELSE 'lancar' END AS evento,
      coalesce(a.detalhes,jsonb_build_object('documento_id',d.id)) AS detalhes
    FROM lancamentos_financeiros d JOIN operacoes_financeiras o ON o.id=d.operacao_id JOIN usuarios u ON u.id=o.criado_por
    LEFT JOIN LATERAL (
      SELECT detalhes FROM auditoria WHERE grupo_id=d.grupo_id AND alvo=d.id::text
        AND operacao IN ('incluir_titulo','gerar_titulo_recorrente') ORDER BY id LIMIT 1
    ) a ON true
    WHERE d.grupo_id=$1 AND d.id=$2
    UNION ALL
    SELECT a.id::text,a.instante,u.nome,a.operacao,a.detalhes FROM auditoria a JOIN usuarios u ON u.id=a.usuario_id
    WHERE a.grupo_id=$1 AND (
      (a.alvo=$2::text AND a.operacao IN ('alterar_documento','alterar_compra','cancelar_compra','gerar_parcelas','alterar_por_recorrencia','cancelar_por_recorrencia')) OR
      (a.operacao IN ('liquidar','estornar') AND EXISTS(
        SELECT 1 FROM liquidacoes l WHERE l.grupo_id=$1 AND l.parcela_id=$3 AND l.id::text=a.alvo)) OR
      (a.alvo=$3::text AND a.operacao IN ('cancelar','reprogramar'))
    )
  ) h ORDER BY instante,(id<>'origem'),CASE WHEN id<>'origem' THEN id::bigint END`,ids);
  return {eventos,liquidacoes};
}

async function projecao(q,group,de,ate){
  const [row]=await q(`WITH periodo AS (
    SELECT ${hoje} AS hoje,coalesce($2::date,${hoje}) AS de,coalesce($3::date,${hoje}+30) AS ate
  ), realizado AS (
    SELECT coalesce(sum(m.valor) FILTER (WHERE NOT t.beneficio),0) AS livre,
      coalesce(sum(m.valor) FILTER (WHERE t.beneficio),0) AS beneficios
    FROM movimentacoes_conta m JOIN contas_financeiras a ON a.id=m.conta_id JOIN tipos_conta t ON t.id=a.tipo_id
    CROSS JOIN periodo p WHERE m.grupo_id=$1 AND m.data_efetiva<=p.hoje
  ), abertos AS (
    SELECT t.* FROM titulos_financeiros_posicao t WHERE t.grupo_id=$1 AND t.saldo>0 AND NOT t.cancelado
  ), selecionados AS (
    SELECT t.natureza,t.saldo,t.beneficio,greatest(t.vencimento,p.de,p.hoje) AS dia
    FROM (
      SELECT natureza,saldo,beneficio,vencimento FROM abertos
      UNION ALL SELECT 'Despesa',valor,false,vencimento FROM faturas_projecao_incremento WHERE grupo_id=$1
    ) t CROSS JOIN periodo p WHERE t.vencimento<p.hoje OR t.vencimento BETWEEN p.de AND p.ate
  ), dias AS (
    SELECT dia,sum(CASE WHEN natureza='Receita' THEN saldo ELSE -saldo END) AS valor
    FROM selecionados WHERE NOT beneficio GROUP BY dia
  ), fluxo AS (
    SELECT dia,r.livre+sum(valor) OVER (ORDER BY dia) AS saldo FROM dias CROSS JOIN realizado r
  )
  SELECT p.hoje::text,p.de::text,p.ate::text,r.livre AS saldo_realizado,r.beneficios AS saldo_beneficios,
    (SELECT coalesce(sum(saldo),0) FROM abertos WHERE natureza='Despesa') AS a_pagar,
    (SELECT coalesce(sum(saldo),0) FROM abertos WHERE natureza='Receita') AS a_receber,
    (SELECT coalesce(sum(saldo),0) FROM abertos WHERE natureza='Despesa' AND vencimento<p.hoje) AS pagar_vencido,
    (SELECT coalesce(sum(saldo),0) FROM abertos WHERE natureza='Receita' AND vencimento<p.hoje) AS receber_vencido,
    coalesce(sum(s.saldo) FILTER (WHERE s.natureza='Receita' AND NOT s.beneficio),0) AS entradas,
    coalesce(sum(s.saldo) FILTER (WHERE s.natureza='Despesa' AND NOT s.beneficio),0) AS saidas,
    r.livre+coalesce(sum(CASE WHEN s.natureza='Receita' THEN s.saldo ELSE -s.saldo END) FILTER(WHERE NOT s.beneficio),0) AS saldo_projetado,
    r.beneficios+coalesce(sum(CASE WHEN s.natureza='Receita' THEN s.saldo ELSE -s.saldo END) FILTER(WHERE s.beneficio),0) AS beneficios_projetados,
    (CASE WHEN r.livre<0 THEN p.hoje ELSE (SELECT min(dia) FROM fluxo WHERE saldo<0) END)::text AS primeiro_deficit,
    (SELECT jsonb_agg(jsonb_build_object('dia',dia,'valor',valor::text) ORDER BY dia) FROM dias) AS movimentos_previstos
  FROM periodo p CROSS JOIN realizado r LEFT JOIN selecionados s ON true
  GROUP BY p.hoje,p.de,p.ate,r.livre,r.beneficios`,[group,de,ate]);
  const proximos=await q(`SELECT t.id,t.natureza,t.vencimento::text,t.saldo+coalesce(pr.valor,0) AS saldo,
    coalesce(d.descricao,'Fatura · '||c.nome) AS descricao,(pr.valor IS NOT NULL) AS estimativa,
    CASE WHEN t.fatura_id IS NOT NULL THEN ${referenciaFaturaSql('t.vencimento')} END AS mes_referencia
    FROM titulos_financeiros_posicao t LEFT JOIN lancamentos_financeiros d ON d.id=t.documento_id
    LEFT JOIN cartoes_credito c ON c.id=t.cartao_id
    LEFT JOIN faturas_projecao_incremento pr ON pr.fatura_id=t.fatura_id
    WHERE t.grupo_id=$1 AND t.saldo>0 AND NOT t.cancelado AND t.vencimento BETWEEN $2 AND $3
    UNION ALL
    SELECT 'fatura-'||pr.fatura_id,'Despesa',pr.vencimento::text,pr.valor,'Previsão de fatura · '||c.nome,true,
      ${referenciaFaturaSql('f.vencimento')}
    FROM faturas_projecao_incremento pr JOIN faturas_cartao f ON f.id=pr.fatura_id JOIN cartoes_credito c ON c.id=f.cartao_id
    WHERE pr.grupo_id=$1 AND pr.vencimento BETWEEN $2 AND $3
      AND NOT EXISTS(SELECT 1 FROM titulos_financeiros_posicao t WHERE t.fatura_id=pr.fatura_id AND t.saldo>0 AND NOT t.cancelado)
    ORDER BY 3,1`,[group,row.de,row.ate]);
  const {movimentos_previstos,...summary}=row;
  if(row.ate<row.hoje)return {...summary,proximos};
  const horizon=dataDoMes(mes(row.hoje.slice(0,7),11),31);
  const forecastEnd=row.ate<horizon?row.ate:horizon;
  const forecast=await calcularPrevisoes({q,group,inicio:row.hoje,fim:forecastEnd});
  if(!forecast.eventos.length)return {...summary,proximos};
  const accounts=await q(`SELECT a.id FROM contas_financeiras a JOIN tipos_conta t ON t.id=a.tipo_id
    WHERE a.grupo_id=$1 AND a.projetar AND NOT t.beneficio`,[group]);
  const ids=new Set(accounts.map(a=>a.id));
  const impacts=forecast.eventos.filter(e=>e.data>=row.de&&(!e.conta_id||ids.has(e.conta_id)));
  const daily=new Map((movimentos_previstos??[]).map(e=>[e.dia,centavos(e.valor,true,20)]));
  for(const e of impacts)daily.set(e.data,(daily.get(e.data)??0n)+centavos(e.valor,true,20));
  let balance=centavos(row.saldo_realizado,true,20),deficit=balance<0n?row.hoje:null;
  for(const [date,value] of [...daily.entries()].sort(([a],[b])=>a.localeCompare(b))){
    balance+=value;
    if(balance<0n&&!deficit)deficit=date;
  }
  return {...summary,proximos,saldo_projetado_com_previsoes:decimal(balance),primeiro_deficit_com_previsoes:deficit,
    previsoes_ate:forecastEnd};
}

async function alertas({q,user}){
  const bind=[user.grupo_id,user.id];
  await bloquearManutencao(q,user.grupo_id,{leitura:true});
  const [pref]=await q('SELECT antecedencia FROM preferencias_alertas_financeiros WHERE grupo_id=$1 AND usuario_id=$2',bind);
  const antecedencia=pref?.antecedencia??3;
  const avisos=await q(`SELECT t.id,t.natureza,t.vencimento::text,t.saldo,
    CASE WHEN t.fatura_id IS NOT NULL THEN ${referenciaFaturaSql('t.vencimento')} END AS mes_referencia,
    coalesce(d.descricao,'Fatura · '||c.nome) AS descricao,
    CASE WHEN t.vencimento<${hoje} THEN 'Vencido' WHEN t.vencimento=${hoje} THEN 'Vence hoje' ELSE 'A vencer' END AS prazo
    FROM titulos_financeiros_posicao t LEFT JOIN lancamentos_financeiros d ON d.id=t.documento_id
    LEFT JOIN cartoes_credito c ON c.id=t.cartao_id
    WHERE t.grupo_id=$1 AND t.saldo>0 AND NOT t.cancelado AND t.vencimento<=${hoje}+$2::integer
    ORDER BY t.vencimento,t.id`,[user.grupo_id,antecedencia]);
  const projection=await projecao(q,user.grupo_id,null,null);
  const primeiro_deficit=projection.saldo_projetado_com_previsoes==null?projection.primeiro_deficit:projection.primeiro_deficit_com_previsoes;
  return {antecedencia,avisos,primeiro_deficit};
}

export function rotasTitulos(api,handle){
  const leitura=fn=>handle(async ctx=>{
    await exigirPermissao(ctx.q,ctx.user,'consultar');
    return fn(ctx);
  });
  api.get('/financeiro/contas-a-pagar',leitura(ctx=>listar(ctx,'Despesa')));
  api.get('/financeiro/contas-a-receber',leitura(ctx=>listar(ctx,'Receita')));
  api.get('/financeiro/titulos/:id/historico',leitura(historico));
  api.get('/financeiro/projecao',leitura(async({q,user,req})=>{
    await bloquearManutencao(q,user.grupo_id,{leitura:true});
    return projecao(q,user.grupo_id,...datas(req.query));
  }));
  api.get('/financeiro/alertas',leitura(alertas));
  api.put('/financeiro/alertas',leitura(async({q,user,req})=>{
    const dias=req.body?.antecedencia;
    if(![1,3,5,7].includes(dias)) reject(400,'Selecione 1, 3, 5 ou 7 dias.');
    const [pref]=await q(`INSERT INTO preferencias_alertas_financeiros(grupo_id,usuario_id,antecedencia) VALUES($1,$2,$3)
      ON CONFLICT(grupo_id,usuario_id) DO UPDATE SET antecedencia=excluded.antecedencia RETURNING antecedencia`,[user.grupo_id,user.id,dias]);
    return pref;
  }));
}
