ALTER TABLE cartoes_credito
 ADD COLUMN modalidade text NOT NULL DEFAULT 'Detalhado' CHECK(modalidade IN ('Detalhado','Consolidado','Híbrido')),
 ADD COLUMN categoria_consolidada_id bigint,
 ADD COLUMN gasto_planejado numeric(18,2) NOT NULL DEFAULT 0 CHECK(gasto_planejado>=0),
 ADD COLUMN alerta_mensal numeric(18,2) NOT NULL DEFAULT 0 CHECK(alerta_mensal>=0),
 ADD FOREIGN KEY(grupo_id,categoria_consolidada_id) REFERENCES categorias(grupo_id,id);
ALTER TABLE cartoes_credito ALTER COLUMN modalidade SET DEFAULT 'Híbrido';

ALTER TABLE faturas_cartao
 ADD COLUMN valor_previsto numeric(18,2) CHECK(valor_previsto>=0),
 ADD COLUMN valor_informado numeric(18,2) CHECK(valor_informado>=0),
 ADD COLUMN valor_confirmado numeric(18,2) CHECK(valor_confirmado>=0),
 ADD COLUMN categoria_consolidada_id bigint,
 ADD COLUMN conciliado boolean NOT NULL DEFAULT false,
 ADD COLUMN revisao integer NOT NULL DEFAULT 0 CHECK(revisao>=0),
 ADD COLUMN observacoes text CHECK(length(observacoes)<=1000),
 ADD FOREIGN KEY(grupo_id,categoria_consolidada_id) REFERENCES categorias(grupo_id,id);

CREATE TABLE faturas_rateios (
 grupo_id bigint NOT NULL, fatura_id bigint NOT NULL, categoria_id bigint NOT NULL,
 valor numeric(18,2) NOT NULL CHECK(valor>0),
 PRIMARY KEY(fatura_id,categoria_id),
 FOREIGN KEY(grupo_id,fatura_id) REFERENCES faturas_cartao(grupo_id,id),
 FOREIGN KEY(grupo_id,categoria_id) REFERENCES categorias(grupo_id,id)
);

CREATE TABLE faturas_anexos (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 grupo_id bigint NOT NULL, fatura_id bigint NOT NULL, evento_id bigint,
 nome text NOT NULL CHECK(length(nome) BETWEEN 1 AND 180),
 formato text NOT NULL CHECK(formato IN ('application/pdf','image/png','image/jpeg','text/plain','text/csv','application/octet-stream')),
 conteudo bytea NOT NULL CHECK(octet_length(conteudo) BETWEEN 1 AND 2097152),
 criado_em timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(grupo_id,fatura_id) REFERENCES faturas_cartao(grupo_id,id),
 FOREIGN KEY(grupo_id,evento_id) REFERENCES eventos_fatura(grupo_id,id)
);
CREATE INDEX faturas_anexos_fatura ON faturas_anexos(grupo_id,fatura_id);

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
 coalesce(sum(valor) FILTER(WHERE tipo='Reclassificação'),0) reclassificado,
 -coalesce(sum(valor) FILTER(WHERE tipo IN ('Pagamento','Reversão de pagamento')),0) pago
 FROM eventos_fatura WHERE fatura_id=f.id) e
 CROSS JOIN LATERAL (SELECT p.compras+e.creditos+e.encargos+e.principal-e.reclassificado AS detalhado) d
 CROSS JOIN LATERAL (SELECT CASE WHEN f.estado<>'Cancelada' THEN
   greatest(coalesce(f.valor_confirmado-d.detalhado,0),0) ELSE 0 END AS complemento) calc
 CROSS JOIN LATERAL (SELECT CASE WHEN f.estado='Cancelada' THEN 0
   ELSE coalesce(f.valor_confirmado,d.detalhado)+e.reclassificado END AS total) tot
 LEFT JOIN LATERAL (SELECT sum(valor) AS valor FROM faturas_rateios WHERE fatura_id=f.id) r ON true;

CREATE VIEW faturas_consumo_consolidado AS
 SELECT f.grupo_id,f.competencia,r.categoria_id,r.valor
 FROM posicao_faturas f JOIN faturas_rateios r ON r.fatura_id=f.id
 WHERE f.complemento>0 AND NOT f.revisar_rateio
 UNION ALL
 SELECT f.grupo_id,f.competencia,f.categoria_consolidada_id,f.complemento
 FROM posicao_faturas f WHERE f.complemento>0 AND (f.revisar_rateio OR
   NOT EXISTS(SELECT 1 FROM faturas_rateios r WHERE r.fatura_id=f.id));

CREATE VIEW faturas_projecao_incremento AS
 SELECT f.grupo_id,f.id AS fatura_id,f.vencimento,c.conta_id,f.incremento_previsto AS valor
 FROM posicao_faturas f JOIN cartoes_credito c ON c.id=f.cartao_id
 LEFT JOIN contas_financeiras a ON a.id=c.conta_id
 WHERE f.incremento_previsto>0 AND coalesce(a.projetar,true);
