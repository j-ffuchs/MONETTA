import {reject} from './services.js';

const hoje="(now() AT TIME ZONE 'America/Sao_Paulo')::date";

export const fluxoPrevistoSql=`
  SELECT t.vencimento,t.conta_id,t.beneficio,CASE WHEN t.natureza='Receita' THEN t.saldo ELSE -t.saldo END AS valor
  FROM titulos_financeiros_posicao t LEFT JOIN contas_financeiras a ON a.id=t.conta_id
  WHERE t.grupo_id=$1 AND t.saldo>0 AND NOT t.cancelado AND coalesce(a.projetar,true)
  UNION ALL
  SELECT vencimento,conta_id,false,-valor FROM faturas_projecao_incremento WHERE grupo_id=$1
  UNION ALL
  SELECT x.data,a.id,t.beneficio,l.valor FROM transferencias x
  CROSS JOIN LATERAL (VALUES(x.origem,-x.valor),(x.destino,x.valor)) l(conta_id,valor)
  JOIN contas_financeiras a ON a.id=l.conta_id JOIN tipos_conta t ON t.id=a.tipo_id
  WHERE x.grupo_id=$1 AND x.situacao='Agendada' AND a.projetar
`;

export async function indicadoresReceitas(ctx,req){
  const account=req.query.conta??null;
  if(account!==null&&!/^[1-9]\d{0,17}$/.test(account)){
    reject(400,'Identificador inválido.');
  }
  const [summary]=await ctx.q(`WITH calendario AS (
    SELECT date_trunc('month',${hoje})::date AS inicio
  ), receitas AS (
    SELECT d.id,p.id AS parcela_id,p.vencimento,p.valor-p.cancelado AS valor,p.valor AS valor_original,p.pendente,p.baixado,
      (d.receita_recorrente_regra->>'natureza_receita'='Benefício') AS beneficio
    FROM lancamentos_financeiros d JOIN parcelas_posicao p ON p.documento_id=d.id
    WHERE d.grupo_id=$1 AND d.receita_recorrente_id IS NOT NULL
  ), despesas AS (
    SELECT p.vencimento,p.valor-p.cancelado AS valor,coalesce(t.beneficio,false) AS beneficio
    FROM lancamentos_financeiros d JOIN parcelas p ON p.documento_id=d.id
    LEFT JOIN contas_financeiras a ON a.id=d.conta_id LEFT JOIN tipos_conta t ON t.id=a.tipo_id
    WHERE d.grupo_id=$1 AND d.recorrencia_id IS NOT NULL
  ), fluxo AS (${fluxoPrevistoSql}), meses AS (
    SELECT m AS inicio,m+interval '1 month' AS fim
    FROM calendario c CROSS JOIN LATERAL generate_series(c.inicio,c.inicio+interval '11 months',interval '1 month') m
  ), valores AS (
    SELECT m.inicio,
      coalesce(sum(r.valor) FILTER(WHERE NOT r.beneficio),0) AS receitas,
      coalesce(sum(r.valor) FILTER(WHERE r.beneficio),0) AS beneficios,
      coalesce(sum(r.pendente),0) AS pendente
    FROM meses m LEFT JOIN receitas r ON r.vencimento>=m.inicio AND r.vencimento<m.fim GROUP BY m.inicio
  ), movimentos AS (
    SELECT m.inicio,
      coalesce(sum(f.valor) FILTER(WHERE NOT f.beneficio),0) AS livre,
      coalesce(sum(f.valor) FILTER(WHERE f.beneficio),0) AS beneficio,
      coalesce(sum(f.valor) FILTER(WHERE f.conta_id=$2),0) AS conta
    FROM meses m CROSS JOIN calendario c LEFT JOIN fluxo f ON f.vencimento<m.fim
      AND (m.inicio=c.inicio OR f.vencimento>=m.inicio) GROUP BY m.inicio
  ), conta AS (
    SELECT a.id,a.nome,a.projetar,coalesce(sum(m.valor),0) AS saldo
    FROM contas_financeiras a LEFT JOIN movimentacoes_conta m ON m.conta_id=a.id AND m.data_efetiva<=${hoje}
    WHERE a.grupo_id=$1 AND a.id=$2 GROUP BY a.id
  ), gasto AS (
    SELECT coalesce(sum(l.valor),0) AS valor FROM liquidacoes l JOIN parcelas p ON p.id=l.parcela_id
    JOIN lancamentos_financeiros d ON d.id=p.documento_id JOIN contas_financeiras a ON a.id=l.conta_id
    JOIN tipos_conta t ON t.id=a.tipo_id CROSS JOIN calendario c
    WHERE l.grupo_id=$1 AND l.estorno_id IS NULL AND t.beneficio AND d.natureza='Despesa'
      AND l.data>=c.inicio AND l.data<c.inicio+interval '1 month'
  ), realizado_mes AS (
    SELECT coalesce(sum(l.valor),0) AS recebido,
      coalesce(sum(l.valor) FILTER(WHERE r.beneficio),0) AS beneficio_recebido
    FROM liquidacoes l JOIN receitas r ON r.parcela_id=l.parcela_id CROSS JOIN calendario c
    WHERE l.grupo_id=$1 AND l.estorno_id IS NULL AND l.data>=c.inicio AND l.data<c.inicio+interval '1 month'
  )
  SELECT to_char(c.inicio,'YYYY-MM') AS competencia,v.receitas,v.beneficios,v.pendente,
    rm.recebido,rm.beneficio_recebido,g.valor AS beneficios_utilizados,
    v.receitas+v.beneficios AS previsto,
    (SELECT coalesce(sum(pendente),0) FROM receitas WHERE vencimento<${hoje}) AS vencido,
    (SELECT coalesce(sum(baixado-valor_original),0) FROM receitas
      WHERE vencimento>=c.inicio AND vencimento<c.inicio+interval '1 month' AND pendente=0 AND baixado>0) AS diferenca,
    v.receitas-d.livre AS resultado_recorrente,v.beneficios-d.beneficio AS resultado_beneficios,
    CASE WHEN v.receitas>0 THEN round(d.livre*100/v.receitas,1) END AS comprometimento,
    (SELECT coalesce(sum(receitas),0) FROM valores) AS projecao_financeira,
    (SELECT coalesce(sum(beneficios),0) FROM valores) AS projecao_beneficios,
    (SELECT count(*)::int FROM receitas_recorrentes a WHERE a.grupo_id=$1 AND a.inicio<=c.inicio
      AND (a.fim IS NULL OR a.fim>=c.inicio) AND (a.interrupcao IS NULL OR a.interrupcao>c.inicio)
      AND NOT EXISTS(SELECT 1 FROM receitas_recorrentes_suspensoes s WHERE s.recorrencia_id=a.id
        AND s.inicio<=c.inicio AND (s.retomada IS NULL OR s.retomada>c.inicio))) AS ativas,
    (SELECT count(*)::int FROM receitas_recorrentes a WHERE a.grupo_id=$1 AND a.erro_geracao IS NOT NULL) AS falhas,
    (SELECT count(*)::int FROM receitas_recorrentes a WHERE a.grupo_id=$1 AND coalesce(a.interrupcao,a.fim)>=c.inicio
      AND coalesce(a.interrupcao,a.fim)<c.inicio+interval '3 months') AS encerramentos,
    (SELECT row_to_json(a) FROM (SELECT id,nome,projetar,saldo::text FROM conta) a) AS conta,
    (SELECT jsonb_agg(row_to_json(s) ORDER BY s.mes) FROM (
      SELECT to_char(v.inicio,'YYYY-MM') AS mes,v.receitas::text,v.beneficios::text,m.livre::text AS fluxo_livre,
        m.beneficio::text AS fluxo_beneficio,
        ((SELECT saldo FROM conta)+sum(m.conta) OVER(ORDER BY m.inicio))::text AS saldo_projetado
      FROM valores v JOIN movimentos m ON m.inicio=v.inicio
    ) s) AS meses
  FROM calendario c JOIN valores v ON v.inicio=c.inicio CROSS JOIN realizado_mes rm CROSS JOIN gasto g
  CROSS JOIN LATERAL (
    SELECT coalesce(sum(valor) FILTER(WHERE NOT beneficio),0) AS livre,
      coalesce(sum(valor) FILTER(WHERE beneficio),0) AS beneficio
    FROM despesas WHERE vencimento>=c.inicio AND vencimento<c.inicio+interval '1 month'
  ) d`,[ctx.group,account]);
  if(account!==null&&!summary.conta) reject(404,'Conta não encontrada nesta família.');
  return summary;
}
