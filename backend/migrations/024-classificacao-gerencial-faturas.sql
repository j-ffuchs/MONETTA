
CREATE TABLE faturas_classificacao_previsoes (
 grupo_id bigint NOT NULL,
 fatura_id bigint NOT NULL,
 versao integer NOT NULL DEFAULT 1,
 PRIMARY KEY(grupo_id,fatura_id),
 FOREIGN KEY(grupo_id,fatura_id) REFERENCES faturas_cartao(grupo_id,id)
);

CREATE TABLE faturas_classificacao_previsoes_itens (
 grupo_id bigint NOT NULL,
 fatura_id bigint NOT NULL,
 categoria_id bigint NOT NULL,
 competencia date NOT NULL CHECK(extract(day from competencia)=1),
 valor numeric(18,2) NOT NULL CHECK(valor>0),
 PRIMARY KEY(grupo_id,fatura_id,categoria_id,competencia),
 FOREIGN KEY(grupo_id,fatura_id) REFERENCES faturas_classificacao_previsoes(grupo_id,fatura_id),
 FOREIGN KEY(grupo_id,categoria_id) REFERENCES categorias(grupo_id,id)
);

CREATE VIEW faturas_classificacao_previsoes_posicao AS
 SELECT f.grupo_id,f.id AS fatura_id,f.competencia,f.complemento,coalesce(h.versao,0) AS versao,
   coalesce(r.total,0) AS classificado,
   coalesce(r.total,0)>f.complemento AS revisar,
   f.complemento-CASE WHEN coalesce(r.total,0)<=f.complemento THEN coalesce(r.total,0) ELSE 0 END AS restante
 FROM posicao_faturas f
 LEFT JOIN faturas_classificacao_previsoes h ON h.grupo_id=f.grupo_id AND h.fatura_id=f.id
 LEFT JOIN LATERAL (
   SELECT sum(i.valor) AS total FROM faturas_classificacao_previsoes_itens i
   WHERE i.grupo_id=h.grupo_id AND i.fatura_id=h.fatura_id
 ) r ON true
 WHERE f.valor_confirmado IS NOT NULL AND f.estado<>'Cancelada';
