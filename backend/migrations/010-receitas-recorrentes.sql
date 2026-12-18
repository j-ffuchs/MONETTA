ALTER TABLE tipos_conta ADD COLUMN beneficio boolean NOT NULL DEFAULT false;

CREATE TABLE receitas_recorrentes (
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
CREATE TABLE receitas_recorrentes_vigencias (
 grupo_id bigint NOT NULL, recorrencia_id bigint NOT NULL,
 vigencia date NOT NULL CHECK(extract(day FROM vigencia)=1),
 ancora date NOT NULL CHECK(extract(day FROM ancora)=1 AND ancora<=vigencia),
 descricao text NOT NULL, observacoes text,
 contraparte_id bigint, categoria_id bigint NOT NULL, conta_id bigint NOT NULL, pagamento_id bigint NOT NULL,
 valor numeric(18,2) NOT NULL CHECK(valor>0),
 periodicidade integer NOT NULL CHECK(periodicidade IN (1,2,3,6,12)),
 natureza_receita text NOT NULL CHECK(natureza_receita IN ('Financeira','Benefício')),
 tipo_calculo text NOT NULL CHECK(tipo_calculo IN ('Fixo','Dia útil','Estimado')),
 regra_data text NOT NULL CHECK(regra_data IN ('fixo','primeiro_util','dia_util','ultimo_util','ultimo_dia')),
 dia_vencimento integer,
 deslocamento integer NOT NULL CHECK(deslocamento BETWEEN -1 AND 1),
 ajuste_data text NOT NULL CHECK(ajuste_data IN ('manter','antecipar','postergar')),
 sabado_pagamento boolean NOT NULL,
 descontar_feriados boolean NOT NULL,
 descontar_folgas boolean NOT NULL,
 uf text CHECK(uf ~ '^[A-Z]{2}$'), municipio text CHECK(municipio IS NULL OR uf IS NOT NULL),
 PRIMARY KEY(recorrencia_id,vigencia),
 FOREIGN KEY(grupo_id,recorrencia_id) REFERENCES receitas_recorrentes(grupo_id,id) ON DELETE CASCADE,
 FOREIGN KEY(grupo_id,contraparte_id) REFERENCES contrapartes(grupo_id,id),
 FOREIGN KEY(grupo_id,categoria_id) REFERENCES categorias(grupo_id,id),
 FOREIGN KEY(grupo_id,conta_id) REFERENCES contas_financeiras(grupo_id,id),
 FOREIGN KEY(grupo_id,pagamento_id) REFERENCES tipos_pagamento(grupo_id,id),
 CHECK (CASE regra_data WHEN 'fixo' THEN dia_vencimento IS NOT NULL AND dia_vencimento BETWEEN 1 AND 31
   WHEN 'dia_util' THEN dia_vencimento IS NOT NULL AND dia_vencimento BETWEEN 1 AND 27
   ELSE dia_vencimento IS NULL END)
);
CREATE TABLE receitas_recorrentes_suspensoes (
 grupo_id bigint NOT NULL, recorrencia_id bigint NOT NULL,
 inicio date NOT NULL CHECK(extract(day FROM inicio)=1),
 retomada date CHECK(retomada>=inicio AND extract(day FROM retomada)=1),
 PRIMARY KEY(recorrencia_id,inicio),
 FOREIGN KEY(grupo_id,recorrencia_id) REFERENCES receitas_recorrentes(grupo_id,id) ON DELETE CASCADE
);
CREATE INDEX receitas_recorrentes_geracao ON receitas_recorrentes(grupo_id,id)
 WHERE fim IS NULL AND interrupcao IS NULL;

CREATE TABLE calendario_receitas (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 grupo_id bigint NOT NULL REFERENCES grupos_financeiros,
 data date NOT NULL, descricao text NOT NULL,
 tipo text NOT NULL CHECK(tipo IN ('Nacional','Estadual','Municipal','Não trabalhado')),
 uf text CHECK(uf ~ '^[A-Z]{2}$'), municipio text,
 versao integer NOT NULL DEFAULT 1,
 CHECK(CASE tipo
   WHEN 'Estadual' THEN uf IS NOT NULL AND municipio IS NULL
   WHEN 'Municipal' THEN uf IS NOT NULL AND municipio IS NOT NULL
   ELSE uf IS NULL AND municipio IS NULL END),
 UNIQUE NULLS NOT DISTINCT(grupo_id,data,tipo,uf,municipio)
);

ALTER TABLE lancamentos_financeiros
 ADD COLUMN receita_recorrente_id bigint,
 ADD COLUMN receita_recorrente_competencia date,
 ADD COLUMN receita_recorrente_regra jsonb,
 ADD COLUMN receita_recorrente_memoria jsonb,
 ADD COLUMN receita_recorrente_excecao boolean NOT NULL DEFAULT false,
 ADD COLUMN receita_recorrente_suprimida boolean NOT NULL DEFAULT false,
 ADD FOREIGN KEY(grupo_id,receita_recorrente_id) REFERENCES receitas_recorrentes(grupo_id,id),
 ADD CHECK ((receita_recorrente_id IS NULL AND receita_recorrente_competencia IS NULL
   AND receita_recorrente_regra IS NULL AND receita_recorrente_memoria IS NULL
   AND NOT receita_recorrente_excecao AND NOT receita_recorrente_suprimida) OR
   (receita_recorrente_id IS NOT NULL AND natureza='Receita' AND cartao_id IS NULL AND conta_id IS NOT NULL
    AND receita_recorrente_competencia IS NOT NULL AND competencia=receita_recorrente_competencia
    AND extract(day FROM receita_recorrente_competencia)=1
    AND receita_recorrente_regra IS NOT NULL AND jsonb_typeof(receita_recorrente_regra)='object'
    AND receita_recorrente_regra->>'natureza_receita' IS NOT NULL
    AND receita_recorrente_regra->>'natureza_receita' IN ('Financeira','Benefício')));
CREATE UNIQUE INDEX ocorrencias_receitas_recorrentes_unicas
 ON lancamentos_financeiros(receita_recorrente_id,receita_recorrente_competencia) WHERE receita_recorrente_id IS NOT NULL;

-- Uma competência sem dias considerados continua consultável e editável.
ALTER TABLE lancamentos_financeiros DROP CONSTRAINT lancamentos_financeiros_valor_check,
 ADD CHECK(valor>0 OR (valor=0 AND receita_recorrente_id IS NOT NULL));
ALTER TABLE parcelas DROP CONSTRAINT parcelas_valor_check, ADD CHECK(valor>=0);
ALTER TABLE lancamentos_rateios DROP CONSTRAINT lancamentos_rateios_valor_check, ADD CHECK(valor>=0);
CREATE FUNCTION validar_valor_zero_receita_recorrente() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM lancamentos_financeiros d WHERE d.id=NEW.documento_id
    AND d.grupo_id=NEW.grupo_id AND d.receita_recorrente_id IS NOT NULL AND d.valor=0) THEN
   RAISE EXCEPTION 'Valor zero exige receita recorrente sem crédito' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END
$$;
CREATE TRIGGER validar_parcela_zero BEFORE INSERT OR UPDATE ON parcelas FOR EACH ROW
 WHEN (NEW.valor=0) EXECUTE FUNCTION validar_valor_zero_receita_recorrente();
CREATE TRIGGER validar_rateio_zero BEFORE INSERT OR UPDATE ON lancamentos_rateios FOR EACH ROW
 WHEN (NEW.valor=0) EXECUTE FUNCTION validar_valor_zero_receita_recorrente();

ALTER TABLE liquidacoes ADD COLUMN encerra_previsao boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX liquidacao_encerra_previsao ON liquidacoes(parcela_id)
 WHERE encerra_previsao AND estorno_id IS NULL;
CREATE OR REPLACE VIEW parcelas_posicao AS
 SELECT p.id,p.grupo_id,p.documento_id,p.numero,p.vencimento,p.valor,p.cancelado,
 d.descricao,d.natureza,d.conta_id,d.previsto,coalesce(l.baixado,0) AS baixado,
 CASE WHEN l.encerrada THEN 0 ELSE p.valor-p.cancelado-coalesce(l.baixado,0) END AS pendente
 FROM parcelas p JOIN lancamentos_financeiros d ON d.id=p.documento_id
 LEFT JOIN LATERAL (SELECT sum(valor+desconto) AS baixado,bool_or(encerra_previsao) AS encerrada FROM liquidacoes
 WHERE parcela_id=p.id AND estorno_id IS NULL) l ON true
 WHERE p.fatura_id IS NULL;
