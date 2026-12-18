CREATE TABLE operacoes_financeiras (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 grupo_id bigint NOT NULL REFERENCES grupos_financeiros, chave uuid NOT NULL,
 assinatura text NOT NULL, tipo text NOT NULL, criado_por bigint NOT NULL REFERENCES usuarios,
 criado_em timestamptz NOT NULL DEFAULT now(), resultado jsonb,
 UNIQUE(grupo_id,chave), UNIQUE(grupo_id,id)
);
CREATE TABLE lancamentos_financeiros (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, grupo_id bigint NOT NULL,
 operacao_id bigint NOT NULL UNIQUE, natureza text NOT NULL CHECK(natureza IN ('Receita','Despesa')),
 descricao text NOT NULL, ocorrencia date NOT NULL, competencia date NOT NULL,
 valor numeric(18,2) NOT NULL CHECK(valor>0), conta_id bigint NOT NULL,
 pagamento_id bigint NOT NULL, contraparte_id bigint, centro_id bigint, observacoes text,
 previsto boolean NOT NULL, UNIQUE(grupo_id,id),
 FOREIGN KEY(grupo_id,operacao_id) REFERENCES operacoes_financeiras(grupo_id,id),
 FOREIGN KEY(grupo_id,conta_id) REFERENCES contas_financeiras(grupo_id,id),
 FOREIGN KEY(grupo_id,pagamento_id) REFERENCES tipos_pagamento(grupo_id,id),
 FOREIGN KEY(grupo_id,contraparte_id) REFERENCES contrapartes(grupo_id,id),
 FOREIGN KEY(grupo_id,centro_id) REFERENCES centros_custo(grupo_id,id)
);
CREATE TABLE lancamentos_rateios (
 grupo_id bigint NOT NULL, documento_id bigint NOT NULL, categoria_id bigint NOT NULL,
 valor numeric(18,2) NOT NULL CHECK(valor>0), PRIMARY KEY(documento_id,categoria_id),
 FOREIGN KEY(grupo_id,documento_id) REFERENCES lancamentos_financeiros(grupo_id,id),
 FOREIGN KEY(grupo_id,categoria_id) REFERENCES categorias(grupo_id,id)
);
CREATE TABLE lancamentos_tags (
 grupo_id bigint NOT NULL, documento_id bigint NOT NULL, tag_id bigint NOT NULL, PRIMARY KEY(documento_id,tag_id),
 FOREIGN KEY(grupo_id,documento_id) REFERENCES lancamentos_financeiros(grupo_id,id),
 FOREIGN KEY(grupo_id,tag_id) REFERENCES tags(grupo_id,id)
);
CREATE TABLE parcelas (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, grupo_id bigint NOT NULL, documento_id bigint NOT NULL,
 numero integer NOT NULL CHECK(numero>0), vencimento date NOT NULL, valor numeric(18,2) NOT NULL CHECK(valor>0),
 cancelado numeric(18,2) NOT NULL DEFAULT 0 CHECK(cancelado BETWEEN 0 AND valor),
 UNIQUE(documento_id,numero), UNIQUE(grupo_id,id),
 FOREIGN KEY(grupo_id,documento_id) REFERENCES lancamentos_financeiros(grupo_id,id)
);
CREATE INDEX parcelas_prazo ON parcelas(grupo_id,vencimento,id);
CREATE TABLE liquidacoes (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, grupo_id bigint NOT NULL, parcela_id bigint NOT NULL,
 operacao_id bigint NOT NULL UNIQUE, conta_id bigint NOT NULL, data date NOT NULL,
 valor numeric(18,2) NOT NULL CHECK(valor>0), desconto numeric(18,2) NOT NULL CHECK(desconto>=0),
 estorno_id bigint UNIQUE, UNIQUE(grupo_id,id),
 FOREIGN KEY(grupo_id,operacao_id) REFERENCES operacoes_financeiras(grupo_id,id),
 FOREIGN KEY(grupo_id,estorno_id) REFERENCES operacoes_financeiras(grupo_id,id),
 FOREIGN KEY(grupo_id,parcela_id) REFERENCES parcelas(grupo_id,id),
 FOREIGN KEY(grupo_id,conta_id) REFERENCES contas_financeiras(grupo_id,id)
);
CREATE INDEX liquidacoes_parcela ON liquidacoes(parcela_id);
CREATE TABLE transferencias (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, grupo_id bigint NOT NULL,
 origem bigint NOT NULL, destino bigint NOT NULL CHECK(destino<>origem),
 valor numeric(18,2) NOT NULL CHECK(valor>0), data date NOT NULL, descricao text NOT NULL,
 situacao text NOT NULL CHECK(situacao IN ('Agendada','Efetivada','Cancelada')), UNIQUE(grupo_id,id),
 FOREIGN KEY(grupo_id,origem) REFERENCES contas_financeiras(grupo_id,id),
 FOREIGN KEY(grupo_id,destino) REFERENCES contas_financeiras(grupo_id,id)
);
ALTER TABLE movimentacoes_conta DROP CONSTRAINT movimentacoes_conta_natureza_check,
 ADD COLUMN operacao_id bigint, ADD COLUMN descricao text,
 ADD UNIQUE(grupo_id,id), ADD UNIQUE(operacao_id,conta_id),
 ADD FOREIGN KEY(grupo_id,operacao_id) REFERENCES operacoes_financeiras(grupo_id,id),
 ADD CHECK ((natureza='abertura' AND operacao_id IS NULL) OR
 (natureza IN ('recebimento','pagamento','transferencia','ajuste','estorno') AND operacao_id IS NOT NULL AND valor<>0));
CREATE TABLE conciliacoes (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, grupo_id bigint NOT NULL, conta_id bigint NOT NULL,
 operacao_id bigint NOT NULL UNIQUE, data date NOT NULL, informado numeric(18,2) NOT NULL,
 calculado numeric(24,2) NOT NULL, UNIQUE(grupo_id,conta_id,id),
 FOREIGN KEY(grupo_id,conta_id) REFERENCES contas_financeiras(grupo_id,id),
 FOREIGN KEY(grupo_id,operacao_id) REFERENCES operacoes_financeiras(grupo_id,id)
);
ALTER TABLE movimentacoes_conta ADD COLUMN conciliacao_id bigint,
 ADD FOREIGN KEY(grupo_id,conta_id,conciliacao_id) REFERENCES conciliacoes(grupo_id,conta_id,id);
CREATE VIEW parcelas_posicao AS
 SELECT p.*,d.descricao,d.natureza,d.conta_id,d.previsto,
 coalesce(l.baixado,0) AS baixado,p.valor-p.cancelado-coalesce(l.baixado,0) AS pendente
 FROM parcelas p JOIN lancamentos_financeiros d ON d.id=p.documento_id
 LEFT JOIN LATERAL (SELECT sum(valor+desconto) AS baixado FROM liquidacoes
 WHERE parcela_id=p.id AND estorno_id IS NULL) l ON true;
