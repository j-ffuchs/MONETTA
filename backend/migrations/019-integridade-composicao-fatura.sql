CREATE OR REPLACE VIEW posicao_faturas AS
 SELECT f.id,f.grupo_id,f.cartao_id,f.competencia,f.inicio,f.fechamento,f.vencimento,f.estado,f.regra_dia,
 p.compras,e.creditos,e.encargos,e.principal,e.pago,tot.total,tot.total-e.pago AS saldo,
 f.valor_previsto,f.valor_informado,f.valor_confirmado,f.revisao,f.categoria_consolidada_id,f.observacoes,
 d.detalhado,calc.complemento,
 (coalesce(f.valor_informado,f.valor_confirmado,f.valor_previsto)<d.detalhado OR
   (f.valor_informado IS NOT NULL AND f.valor_confirmado IS DISTINCT FROM f.valor_informado)) IS TRUE AS divergente,
 coalesce(r.valor<>calc.complemento,false) AS revisar_rateio,
 (f.conciliado OR (f.estado='Fechada' AND f.total_conferido=tot.total)) AS conciliado,
 CASE WHEN f.valor_confirmado IS NULL AND f.estado='Aberta'
   THEN greatest(coalesce(f.valor_previsto,0)-greatest(tot.total,0),0) ELSE 0 END AS incremento_previsto
 FROM faturas_cartao f
 CROSS JOIN LATERAL (SELECT coalesce(sum(valor-cancelado),0) compras FROM parcelas WHERE fatura_id=f.id) p
 CROSS JOIN LATERAL (SELECT
 coalesce(sum(valor) FILTER(WHERE tipo IN ('Crédito','Estorno')),0) creditos,
 coalesce(sum(valor) FILTER(WHERE tipo IN ('Juros','Multa','Encargo')),0) encargos,
 coalesce(sum(valor) FILTER(WHERE tipo IN ('Abertura','Principal refinanciado','Reclassificação')),0) principal,
 coalesce(sum(valor) FILTER(WHERE tipo='Reclassificação' AND (origem_id IS NULL OR valor>0)),0) reclassificado,
 -coalesce(sum(valor) FILTER(WHERE tipo IN ('Pagamento','Reversão de pagamento')),0) pago
 FROM eventos_fatura WHERE fatura_id=f.id) e
 CROSS JOIN LATERAL (SELECT p.compras+e.creditos+e.encargos+e.principal-e.reclassificado AS detalhado) d
 CROSS JOIN LATERAL (SELECT CASE WHEN f.estado<>'Cancelada' THEN
   greatest(coalesce(f.valor_confirmado-d.detalhado,0),0) ELSE 0 END AS complemento) calc
 CROSS JOIN LATERAL (SELECT CASE WHEN f.estado='Cancelada' THEN 0
   ELSE coalesce(f.valor_confirmado,d.detalhado)+e.reclassificado END AS total) tot
 LEFT JOIN LATERAL (SELECT sum(valor) AS valor FROM faturas_rateios WHERE fatura_id=f.id) r ON true;

CREATE VIEW faturas_consumo_ajustes AS
 SELECT f.grupo_id,f.competencia,coalesce(f.categoria_consolidada_id,c.categoria_consolidada_id,cat.categoria_id) AS categoria_id,
   e.valor
 FROM faturas_cartao f JOIN cartoes_credito c ON c.id=f.cartao_id
 JOIN eventos_fatura e ON e.fatura_id=f.id
 LEFT JOIN LATERAL (
   SELECT r.categoria_id FROM parcelas p JOIN lancamentos_rateios r ON r.documento_id=p.documento_id
   WHERE p.fatura_id=f.id ORDER BY (p.id=e.parcela_id) DESC NULLS LAST,r.valor DESC,r.categoria_id LIMIT 1
 ) cat ON true
 WHERE f.valor_confirmado IS NOT NULL AND f.estado<>'Cancelada'
   AND e.tipo IN ('Crédito','Estorno','Juros','Multa','Encargo');

CREATE FUNCTION proteger_composicao_fatura_paga() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 anterior bigint;
 posterior bigint;
BEGIN
 IF TG_OP<>'INSERT' THEN anterior:=OLD.fatura_id; END IF;
 IF TG_OP<>'DELETE' THEN posterior:=NEW.fatura_id; END IF;
 IF TG_OP='UPDATE' AND anterior IS NOT DISTINCT FROM posterior AND OLD.valor=NEW.valor AND OLD.cancelado=NEW.cancelado THEN
   RETURN NEW;
 END IF;
 IF EXISTS(SELECT 1 FROM faturas_cartao f WHERE f.id IN (anterior,posterior) AND f.valor_confirmado IS NOT NULL
   AND (SELECT coalesce(sum(e.valor),0) FROM eventos_fatura e
     WHERE e.fatura_id=f.id AND e.tipo IN ('Pagamento','Reversão de pagamento'))<0) THEN
   RAISE EXCEPTION USING ERRCODE='P7501',MESSAGE='Estorne os pagamentos antes de alterar a composição da fatura.';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER proteger_composicao_fatura_paga BEFORE INSERT OR UPDATE OR DELETE ON parcelas
 FOR EACH ROW EXECUTE FUNCTION proteger_composicao_fatura_paga();
