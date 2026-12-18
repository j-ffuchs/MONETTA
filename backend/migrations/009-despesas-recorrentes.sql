CREATE TABLE despesas_recorrentes (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 grupo_id bigint NOT NULL REFERENCES grupos_financeiros,
 criado_por bigint NOT NULL REFERENCES usuarios,
 inicio date NOT NULL CHECK(extract(day FROM inicio)=1),
 fim date CHECK(fim>=inicio AND extract(day FROM fim)=1),
 interrupcao date CHECK(extract(day FROM interrupcao)=1),
 motivo_interrupcao text CHECK(motivo_interrupcao IN ('Encerrada','Cancelada')),
 versao integer NOT NULL DEFAULT 1,
 erro_geracao text,
 UNIQUE(grupo_id,id),
 CHECK((interrupcao IS NULL)=(motivo_interrupcao IS NULL))
);

CREATE TABLE despesas_recorrentes_vigencias (
 grupo_id bigint NOT NULL, recorrencia_id bigint NOT NULL,
 vigencia date NOT NULL CHECK(extract(day FROM vigencia)=1),
 ancora date NOT NULL CHECK(extract(day FROM ancora)=1 AND ancora<=vigencia),
 descricao text NOT NULL, observacoes text,
 contraparte_id bigint, categoria_id bigint NOT NULL,
 conta_id bigint, pagamento_id bigint NOT NULL, cartao_id bigint,
 valor numeric(18,2) NOT NULL CHECK(valor>0),
 dia_vencimento integer NOT NULL CHECK(dia_vencimento BETWEEN 1 AND 31),
 periodicidade integer NOT NULL CHECK(periodicidade IN (1,2,3,6,12)),
 PRIMARY KEY(recorrencia_id,vigencia),
 FOREIGN KEY(grupo_id,recorrencia_id) REFERENCES despesas_recorrentes(grupo_id,id) ON DELETE CASCADE,
 FOREIGN KEY(grupo_id,contraparte_id) REFERENCES contrapartes(grupo_id,id),
 FOREIGN KEY(grupo_id,categoria_id) REFERENCES categorias(grupo_id,id),
 FOREIGN KEY(grupo_id,conta_id) REFERENCES contas_financeiras(grupo_id,id),
 FOREIGN KEY(grupo_id,pagamento_id) REFERENCES tipos_pagamento(grupo_id,id),
 FOREIGN KEY(grupo_id,cartao_id) REFERENCES cartoes_credito(grupo_id,id),
 CHECK((conta_id IS NULL)<>(cartao_id IS NULL))
);

CREATE TABLE despesas_recorrentes_suspensoes (
 grupo_id bigint NOT NULL, recorrencia_id bigint NOT NULL,
 inicio date NOT NULL CHECK(extract(day FROM inicio)=1),
 retomada date CHECK(retomada>=inicio AND extract(day FROM retomada)=1),
 PRIMARY KEY(recorrencia_id,inicio),
 FOREIGN KEY(grupo_id,recorrencia_id) REFERENCES despesas_recorrentes(grupo_id,id) ON DELETE CASCADE
);

ALTER TABLE lancamentos_financeiros
 ADD COLUMN recorrencia_id bigint,
 ADD COLUMN recorrencia_competencia date,
 ADD COLUMN recorrencia_dia integer,
 ADD COLUMN recorrencia_excecao boolean NOT NULL DEFAULT false,
 ADD COLUMN recorrencia_suprimida boolean NOT NULL DEFAULT false,
 ADD FOREIGN KEY(grupo_id,recorrencia_id) REFERENCES despesas_recorrentes(grupo_id,id),
 ADD CHECK ((recorrencia_id IS NULL AND recorrencia_competencia IS NULL AND recorrencia_dia IS NULL
   AND NOT recorrencia_excecao AND NOT recorrencia_suprimida) OR
   (recorrencia_id IS NOT NULL AND recorrencia_competencia IS NOT NULL AND extract(day FROM recorrencia_competencia)=1
    AND recorrencia_dia IS NOT NULL AND recorrencia_dia BETWEEN 1 AND 31 AND
    natureza='Despesa' AND date_trunc('month',competencia)::date=recorrencia_competencia));
CREATE UNIQUE INDEX ocorrencias_recorrentes_unicas
 ON lancamentos_financeiros(recorrencia_id,recorrencia_competencia) WHERE recorrencia_id IS NOT NULL;
CREATE INDEX recorrencias_geracao ON despesas_recorrentes(grupo_id,id)
 WHERE fim IS NULL AND interrupcao IS NULL;
CREATE INDEX recorrencias_auditoria ON auditoria(grupo_id,alvo,id DESC) WHERE operacao LIKE 'recorrencia_%';

-- Uma cobrança cancelada conserva a parcela e deixa de compor a fatura.
CREATE OR REPLACE VIEW posicao_faturas AS
 SELECT f.id,f.grupo_id,f.cartao_id,f.competencia,f.inicio,f.fechamento,f.vencimento,f.estado,f.regra_dia,
 p.compras,e.creditos,e.encargos,e.principal,e.pago,
 p.compras+e.creditos+e.encargos+e.principal AS total,
 p.compras+e.creditos+e.encargos+e.principal-e.pago AS saldo
 FROM faturas_cartao f
 CROSS JOIN LATERAL (SELECT coalesce(sum(valor-cancelado),0) compras FROM parcelas WHERE fatura_id=f.id) p
 CROSS JOIN LATERAL (SELECT
 coalesce(sum(valor) FILTER(WHERE tipo IN ('Crédito','Estorno')),0) creditos,
 coalesce(sum(valor) FILTER(WHERE tipo IN ('Juros','Multa','Encargo')),0) encargos,
 coalesce(sum(valor) FILTER(WHERE tipo IN ('Abertura','Principal refinanciado','Reclassificação')),0) principal,
 -coalesce(sum(valor) FILTER(WHERE tipo IN ('Pagamento','Reversão de pagamento')),0) pago
 FROM eventos_fatura WHERE fatura_id=f.id) e;

CREATE OR REPLACE VIEW posicao_parcelas_cartao AS
WITH itens AS (
 SELECT p.*,coalesce(sum(p.valor-p.cancelado) OVER (
  PARTITION BY p.fatura_id ORDER BY p.vencimento,p.id
  ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) AS anteriores
 FROM parcelas p WHERE p.fatura_id IS NOT NULL
), cobertura AS (
 SELECT f.id,coalesce(sum(-e.valor) FILTER (WHERE e.valor<0 OR e.tipo='Reversão de pagamento'),0) AS valor
 FROM faturas_cartao f LEFT JOIN eventos_fatura e ON e.fatura_id=f.id GROUP BY f.id
)
SELECT i.id,i.documento_id,i.grupo_id,i.fatura_id,i.numero,i.vencimento,i.valor,i.cancelado,
 greatest(0,least(i.valor-i.cancelado,c.valor-i.anteriores)) AS baixado,
 i.valor-i.cancelado-greatest(0,least(i.valor-i.cancelado,c.valor-i.anteriores)) AS pendente
FROM itens i JOIN cobertura c ON c.id=i.fatura_id;
