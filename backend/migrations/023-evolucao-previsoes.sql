ALTER TABLE planos
 ADD COLUMN natureza text NOT NULL DEFAULT 'Despesa' CHECK(natureza IN ('Despesa','Receita')),
 ADD COLUMN periodicidade text NOT NULL DEFAULT 'unica' CHECK(periodicidade IN ('unica','semanal','quinzenal','mensal','bimestral','trimestral','semestral','anual')),
 ADD COLUMN fim date CHECK(fim>=data),
 ADD COLUMN metodo text NOT NULL DEFAULT 'media' CHECK(metodo IN ('media','mediana','maximo','ponderada')),
 ADD COLUMN margem integer NOT NULL DEFAULT 0 CHECK(margem BETWEEN 0 AND 100),
 ADD COLUMN distribuicao text NOT NULL DEFAULT 'data' CHECK(distribuicao IN ('data','inicio','fim','semanal','uniforme','personalizada')),
 ADD COLUMN dias_projetados smallint[],
 ADD COLUMN cartao_id bigint,
 ADD COLUMN restringir_consumo boolean NOT NULL DEFAULT false,
 ADD COLUMN situacao text NOT NULL DEFAULT 'Ativa' CHECK(situacao IN ('Ativa','Pausada','Encerrada','Cancelada')),
 ADD COLUMN observacoes text,
 ADD FOREIGN KEY(grupo_id,cartao_id) REFERENCES cartoes_credito(grupo_id,id),
 ADD CHECK(cartao_id IS NULL OR (natureza='Despesa' AND conta_id IS NULL)),
 ADD UNIQUE(grupo_id,id);

CREATE TABLE previsoes_competencias (
 grupo_id bigint NOT NULL,
 plano_id bigint NOT NULL,
 competencia date NOT NULL CHECK(extract(day from competencia)=1),
 revisao jsonb,
 fechamento jsonb,
 PRIMARY KEY(grupo_id,plano_id,competencia),
 FOREIGN KEY(grupo_id,plano_id) REFERENCES planos(grupo_id,id)
);

CREATE TABLE previsoes_pausas (
 grupo_id bigint NOT NULL,
 plano_id bigint NOT NULL,
 inicio date NOT NULL,
 retomada date CHECK(retomada>=inicio),
 PRIMARY KEY(grupo_id,plano_id,inicio),
 FOREIGN KEY(grupo_id,plano_id) REFERENCES planos(grupo_id,id)
);
