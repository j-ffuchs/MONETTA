CREATE TABLE objetivos (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 grupo_id bigint NOT NULL REFERENCES grupos_financeiros,
 tipo text NOT NULL CHECK(tipo IN ('meta','desejo','divida','simulacao')),
 descricao text NOT NULL, data date NOT NULL, valor numeric(18,2) NOT NULL CHECK(valor>0),
 conta_id bigint, categoria_id bigint, reservado numeric(18,2) NOT NULL DEFAULT 0 CHECK(reservado BETWEEN 0 AND valor),
 versao integer NOT NULL DEFAULT 1, encerrado boolean NOT NULL DEFAULT false,
 documento_id bigint, fotografia jsonb, origem_id bigint,
 UNIQUE(grupo_id,id),
 FOREIGN KEY(grupo_id,origem_id) REFERENCES objetivos(grupo_id,id),
 FOREIGN KEY(grupo_id,conta_id) REFERENCES contas_financeiras(grupo_id,id),
 FOREIGN KEY(grupo_id,categoria_id) REFERENCES categorias(grupo_id,id),
 FOREIGN KEY(grupo_id,documento_id) REFERENCES lancamentos_financeiros(grupo_id,id)
);
CREATE INDEX objetivos_familia ON objetivos(grupo_id,tipo,data);
