ALTER TABLE objetivos
 ADD COLUMN entrada_id bigint,
 ADD FOREIGN KEY(grupo_id,entrada_id) REFERENCES lancamentos_financeiros(grupo_id,id),
 ADD COLUMN encargos numeric(18,2) NOT NULL DEFAULT 0 CHECK(encargos>=0 AND encargos<valor);
CREATE TABLE aportes_meta (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 grupo_id bigint NOT NULL, objetivo_id bigint NOT NULL, conta_id bigint NOT NULL,
 operacao_id bigint NOT NULL, valor numeric(18,2) NOT NULL CHECK(valor<>0),
 saldo numeric(18,2) NOT NULL CHECK(saldo>=0), registrado_em timestamptz DEFAULT now(),
 FOREIGN KEY(grupo_id,objetivo_id) REFERENCES objetivos(grupo_id,id),
 FOREIGN KEY(grupo_id,conta_id) REFERENCES contas_financeiras(grupo_id,id),
 FOREIGN KEY(grupo_id,operacao_id) REFERENCES operacoes_financeiras(grupo_id,id)
);
