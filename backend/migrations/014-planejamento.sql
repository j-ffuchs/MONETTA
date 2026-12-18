CREATE TABLE planos (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 grupo_id bigint NOT NULL REFERENCES grupos_financeiros,
 tipo text NOT NULL CHECK(tipo IN ('orcamento','previsao','provisao')),
 descricao text NOT NULL, data date NOT NULL,
 conta_id bigint, categoria_id bigint, documento_id bigint,
 valor numeric(18,2) NOT NULL CHECK(valor>=0),
 reservado numeric(18,2) NOT NULL CHECK(reservado BETWEEN 0 AND valor),
 historico integer NOT NULL CHECK(historico IN (0,3,6,12)),
 normal integer NOT NULL, critico integer NOT NULL CHECK(normal>0 AND normal<critico AND critico<=100),
 versao integer NOT NULL DEFAULT 1,
 FOREIGN KEY(grupo_id,conta_id) REFERENCES contas_financeiras(grupo_id,id),
 FOREIGN KEY(grupo_id,categoria_id) REFERENCES categorias(grupo_id,id),
 FOREIGN KEY(grupo_id,documento_id) REFERENCES lancamentos_financeiros(grupo_id,id)
);
CREATE UNIQUE INDEX plano_mes ON planos(grupo_id,tipo,categoria_id,date_trunc('month',data::timestamp))
 WHERE tipo<>'provisao';
CREATE UNIQUE INDEX plano_documento ON planos(documento_id) WHERE documento_id IS NOT NULL;
CREATE TABLE avisos_programados (
 grupo_id bigint NOT NULL,usuario_id bigint NOT NULL,titulo text NOT NULL,vencimento date NOT NULL,
 etapa text NOT NULL,lido boolean DEFAULT false NOT NULL,
 PRIMARY KEY(grupo_id,usuario_id,titulo,vencimento,etapa),
 FOREIGN KEY(usuario_id,grupo_id) REFERENCES usuarios_grupos
);
