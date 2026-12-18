ALTER TABLE lancamentos_financeiros ADD COLUMN liquidacao_automatica_desde date,
 ADD CHECK(liquidacao_automatica_desde IS NULL OR (cartao_id IS NULL AND conta_id IS NOT NULL
   AND pagamento_id IS NOT NULL AND (recorrencia_id IS NOT NULL OR receita_recorrente_id IS NOT NULL)));

ALTER TABLE despesas_recorrentes_vigencias ADD COLUMN liquidar_automaticamente boolean NOT NULL DEFAULT false,
 ADD CHECK(NOT liquidar_automaticamente OR (conta_id IS NOT NULL AND cartao_id IS NULL));
ALTER TABLE receitas_recorrentes_vigencias ADD COLUMN liquidar_automaticamente boolean NOT NULL DEFAULT false;

CREATE INDEX documentos_liquidacao_automatica ON lancamentos_financeiros(grupo_id,id)
 WHERE liquidacao_automatica_desde IS NOT NULL;
