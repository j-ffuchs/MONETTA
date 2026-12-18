CREATE VIEW posicao_parcelas_cartao AS
WITH itens AS (
 SELECT p.*,coalesce(sum(p.valor) OVER (
  PARTITION BY p.fatura_id ORDER BY p.vencimento,p.id
  ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) AS anteriores
 FROM parcelas p WHERE p.fatura_id IS NOT NULL
), cobertura AS (
 SELECT f.id,coalesce(sum(-e.valor) FILTER (WHERE e.valor<0 OR e.tipo='Reversão de pagamento'),0) AS valor
 FROM faturas_cartao f LEFT JOIN eventos_fatura e ON e.fatura_id=f.id GROUP BY f.id
)
SELECT i.id,i.documento_id,i.grupo_id,i.fatura_id,i.numero,i.vencimento,i.valor,i.cancelado,
 greatest(0,least(i.valor,c.valor-i.anteriores)) AS baixado,
 i.valor-greatest(0,least(i.valor,c.valor-i.anteriores)) AS pendente
FROM itens i JOIN cobertura c ON c.id=i.fatura_id;
