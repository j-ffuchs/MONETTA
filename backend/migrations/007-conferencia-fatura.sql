ALTER TABLE faturas_cartao ADD COLUMN total_conferido numeric(18,2);
COMMENT ON COLUMN faturas_cartao.total_conferido IS 'Total informado pelo emissor no fechamento mais recente. O histórico de reaberturas é preservado na auditoria.';
