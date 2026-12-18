CREATE TABLE faturas_cartao (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, grupo_id bigint NOT NULL, cartao_id bigint NOT NULL,
 competencia date NOT NULL CHECK(extract(day from competencia)=1), inicio date NOT NULL,
 fechamento date NOT NULL, vencimento date NOT NULL CHECK(vencimento>=fechamento),
 estado text NOT NULL DEFAULT 'Aberta' CHECK(estado IN ('Aberta','Fechada','Cancelada')),
 regra_dia text NOT NULL CHECK(regra_dia IN ('Ciclo atual','Próximo ciclo')),
 UNIQUE(cartao_id,competencia), UNIQUE(grupo_id,id),
 FOREIGN KEY(grupo_id,cartao_id) REFERENCES cartoes_credito(grupo_id,id)
);
ALTER TABLE lancamentos_financeiros ALTER COLUMN conta_id DROP NOT NULL,
 ADD COLUMN cartao_id bigint, ADD COLUMN processamento date,
 ADD FOREIGN KEY(grupo_id,cartao_id) REFERENCES cartoes_credito(grupo_id,id),
 ADD CHECK(conta_id IS NOT NULL OR cartao_id IS NOT NULL);
ALTER TABLE parcelas ADD COLUMN fatura_id bigint,
 ADD FOREIGN KEY(grupo_id,fatura_id) REFERENCES faturas_cartao(grupo_id,id);
CREATE INDEX parcelas_fatura ON parcelas(fatura_id) WHERE fatura_id IS NOT NULL;
CREATE TABLE eventos_fatura (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, grupo_id bigint NOT NULL, fatura_id bigint NOT NULL,
 operacao_id bigint NOT NULL, tipo text NOT NULL CHECK(tipo IN ('Pagamento','Crédito','Estorno','Juros','Multa','Encargo','Abertura','Principal refinanciado','Reclassificação','Reversão de pagamento')),
 valor numeric(18,2) NOT NULL CHECK(valor<>0), descricao text NOT NULL, data date NOT NULL,
 parcela_id bigint, origem_id bigint, pagamento_revertido bigint UNIQUE,
 UNIQUE(grupo_id,id),
 FOREIGN KEY(grupo_id,fatura_id) REFERENCES faturas_cartao(grupo_id,id),
 FOREIGN KEY(grupo_id,operacao_id) REFERENCES operacoes_financeiras(grupo_id,id),
 FOREIGN KEY(grupo_id,parcela_id) REFERENCES parcelas(grupo_id,id),
 FOREIGN KEY(grupo_id,origem_id) REFERENCES faturas_cartao(grupo_id,id),
 FOREIGN KEY(grupo_id,pagamento_revertido) REFERENCES eventos_fatura(grupo_id,id)
);
CREATE INDEX eventos_por_fatura ON eventos_fatura(fatura_id);
CREATE TABLE ajustes_limite_cartao (
 operacao_id bigint PRIMARY KEY, grupo_id bigint NOT NULL, cartao_id bigint NOT NULL,
 valor numeric(18,2) NOT NULL, motivo text NOT NULL,
 FOREIGN KEY(grupo_id,cartao_id) REFERENCES cartoes_credito(grupo_id,id),
 FOREIGN KEY(grupo_id,operacao_id) REFERENCES operacoes_financeiras(grupo_id,id)
);
CREATE VIEW posicao_faturas AS
 SELECT f.*,p.compras,e.creditos,e.encargos,e.principal,e.pago,
 p.compras+e.creditos+e.encargos+e.principal AS total,
 p.compras+e.creditos+e.encargos+e.principal-e.pago AS saldo
 FROM faturas_cartao f
 CROSS JOIN LATERAL (SELECT coalesce(sum(valor),0) compras FROM parcelas WHERE fatura_id=f.id) p
 CROSS JOIN LATERAL (SELECT
 coalesce(sum(valor) FILTER(WHERE tipo IN ('Crédito','Estorno')),0) creditos,
 coalesce(sum(valor) FILTER(WHERE tipo IN ('Juros','Multa','Encargo')),0) encargos,
 coalesce(sum(valor) FILTER(WHERE tipo IN ('Abertura','Principal refinanciado','Reclassificação')),0) principal,
 -coalesce(sum(valor) FILTER(WHERE tipo IN ('Pagamento','Reversão de pagamento')),0) pago
 FROM eventos_fatura WHERE fatura_id=f.id) e;
CREATE OR REPLACE VIEW parcelas_posicao AS
 SELECT p.id,p.grupo_id,p.documento_id,p.numero,p.vencimento,p.valor,p.cancelado,d.descricao,d.natureza,d.conta_id,d.previsto,
 coalesce(l.baixado,0) AS baixado,p.valor-p.cancelado-coalesce(l.baixado,0) AS pendente
 FROM parcelas p JOIN lancamentos_financeiros d ON d.id=p.documento_id
 LEFT JOIN LATERAL (SELECT sum(valor+desconto) AS baixado FROM liquidacoes
 WHERE parcela_id=p.id AND estorno_id IS NULL) l ON true
 WHERE p.fatura_id IS NULL;
