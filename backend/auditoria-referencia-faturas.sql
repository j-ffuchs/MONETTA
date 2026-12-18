-- Execute com psql -X -v ON_ERROR_STOP=1 usando credenciais de leitura.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'UTC';
SET LOCAL datestyle TO 'ISO, YMD';

-- Resumo e redistribuição esperada por mês de vencimento.
SELECT grupo_id, count(*) AS faturas, sum(total) AS total, sum(pago) AS pago, sum(saldo) AS saldo
FROM posicao_faturas GROUP BY grupo_id ORDER BY grupo_id;
SELECT grupo_id, competencia AS ciclo, to_char(vencimento,'YYYY-MM') AS referencia,
       count(*) AS faturas, sum(total) AS total, sum(pago) AS pago, sum(saldo) AS saldo
FROM posicao_faturas GROUP BY 1,2,3 ORDER BY 1,2,3;
SELECT grupo_id, natureza, (cartao_id IS NOT NULL) AS compra_em_cartao, count(*) AS documentos
FROM lancamentos_financeiros GROUP BY 1,2,3 ORDER BY 1,2,3;
SELECT grupo_id, tipo, count(*) AS eventos, sum(valor) AS total
FROM eventos_fatura GROUP BY 1,2 ORDER BY 1,2;

-- Uma assinatura por registro detecta diferenças de valores, datas, estados e vínculos.
WITH registros(tipo,grupo_id,chave,registro) AS (
  SELECT 'cartao', grupo_id,id::text,to_jsonb(c) FROM cartoes_credito c
  UNION ALL SELECT 'fatura',grupo_id,id::text,to_jsonb(f) FROM posicao_faturas f
  UNION ALL SELECT 'documento',grupo_id,id::text,to_jsonb(d) FROM lancamentos_financeiros d
  UNION ALL SELECT 'parcela',grupo_id,id::text,to_jsonb(p) FROM parcelas p
  UNION ALL SELECT 'evento_fatura',grupo_id,id::text,to_jsonb(e) FROM eventos_fatura e
  UNION ALL SELECT 'liquidacao',grupo_id,id::text,to_jsonb(l) FROM liquidacoes l
  UNION ALL SELECT 'movimento',grupo_id,id::text,to_jsonb(m) FROM movimentacoes_conta m
  UNION ALL SELECT 'operacao',grupo_id,id::text,to_jsonb(o) FROM operacoes_financeiras o
  UNION ALL SELECT 'rateio_fatura',grupo_id,concat_ws('/',fatura_id,categoria_id),to_jsonb(r) FROM faturas_rateios r
  UNION ALL SELECT 'auditoria_financeira',grupo_id,id::text,to_jsonb(a) FROM auditoria a
    WHERE operacao NOT IN ('login','logout','alterar_senha','selecionar_grupo')
  UNION ALL SELECT 'conta',a.grupo_id,a.id::text,to_jsonb(a)||jsonb_build_object(
    'saldo_razão',coalesce((SELECT sum(m.valor) FROM movimentacoes_conta m
      WHERE m.grupo_id=a.grupo_id AND m.conta_id=a.id),0),
    'saldo_hoje',coalesce((SELECT sum(m.valor) FROM movimentacoes_conta m WHERE m.grupo_id=a.grupo_id
      AND m.conta_id=a.id AND m.data_efetiva<=(now() AT TIME ZONE 'America/Sao_Paulo')::date),0))
  FROM contas_financeiras a
)
SELECT tipo,grupo_id,chave,count(*) OVER(PARTITION BY tipo,grupo_id) AS quantidade,
       encode(sha256(convert_to(registro::text,'UTF8')),'hex') AS assinatura
FROM registros ORDER BY 1,2,3;

SELECT conrelid::regclass::text AS tabela,conname,convalidated,pg_get_constraintdef(oid) AS definicao
FROM pg_constraint
WHERE conrelid IN ('cartoes_credito'::regclass,'faturas_cartao'::regclass,'parcelas'::regclass,
  'lancamentos_financeiros'::regclass,'eventos_fatura'::regclass,'liquidacoes'::regclass,'movimentacoes_conta'::regclass)
ORDER BY 1,2;

-- Linhas retornadas exigem investigação. Mais de um ciclo no mesmo mês é possível.
SELECT grupo_id,id AS fatura_id,cartao_id,vencimento,
       CASE WHEN vencimento IS NULL THEN 'Vencimento ausente' ELSE 'Vencimento fora do intervalo aceito' END AS motivo
FROM faturas_cartao
WHERE vencimento IS NULL OR vencimento NOT BETWEEN DATE '1000-01-01' AND DATE '9999-12-31'
ORDER BY 1,2;

SELECT grupo_id,id,cartao_id,competencia,fechamento,vencimento,estado
FROM faturas_cartao
WHERE vencimento IS NULL OR vencimento NOT BETWEEN DATE '1000-01-01' AND DATE '9999-12-31'
   OR vencimento<fechamento OR date_trunc('month',fechamento)::date<>competencia
   OR CASE WHEN competencia BETWEEN DATE '1000-01-01' AND DATE '9999-12-31'
        THEN vencimento>=competencia+INTERVAL '2 months' ELSE true END
ORDER BY 1,2;
SELECT grupo_id,cartao_id,to_char(vencimento,'YYYY-MM') AS referencia,array_agg(id ORDER BY id) AS ciclos
FROM faturas_cartao WHERE vencimento BETWEEN DATE '1000-01-01' AND DATE '9999-12-31'
GROUP BY 1,2,3 HAVING count(*)>1 ORDER BY 1,2,3;

SELECT 'parcela_orfa_ou_cartao_divergente' AS problema,p.grupo_id,p.id FROM parcelas p
LEFT JOIN faturas_cartao f ON (f.grupo_id,f.id)=(p.grupo_id,p.fatura_id)
LEFT JOIN lancamentos_financeiros d ON (d.grupo_id,d.id)=(p.grupo_id,p.documento_id)
WHERE d.id IS NULL OR (p.fatura_id IS NOT NULL AND (f.id IS NULL OR d.cartao_id IS DISTINCT FROM f.cartao_id))
UNION ALL
SELECT 'fatura_sem_cartao',f.grupo_id,f.id FROM faturas_cartao f
LEFT JOIN cartoes_credito c ON (c.grupo_id,c.id)=(f.grupo_id,f.cartao_id) WHERE c.id IS NULL
UNION ALL
SELECT 'evento_sem_fatura',e.grupo_id,e.id FROM eventos_fatura e
LEFT JOIN faturas_cartao f ON (f.grupo_id,f.id)=(e.grupo_id,e.fatura_id) WHERE f.id IS NULL
UNION ALL
SELECT 'ciclo_duplicado',grupo_id,min(id) FROM faturas_cartao GROUP BY grupo_id,cartao_id,competencia HAVING count(*)>1
UNION ALL
SELECT 'parcela_duplicada',grupo_id,min(id) FROM parcelas GROUP BY grupo_id,documento_id,numero HAVING count(*)>1
UNION ALL
SELECT 'pagamento_fatura_duplicado',grupo_id,min(id) FROM eventos_fatura
WHERE tipo='Pagamento' GROUP BY grupo_id,operacao_id,fatura_id HAVING count(*)>1
ORDER BY 1,2,3;

COMMIT;
