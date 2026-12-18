ALTER TABLE lancamentos_financeiros
 DROP CONSTRAINT lancamentos_financeiros_check,
 ALTER COLUMN pagamento_id DROP NOT NULL,
 ADD COLUMN identificador_documento varchar(100),
 ADD COLUMN referencia varchar(100),
 ADD CHECK(cartao_id IS NULL OR pagamento_id IS NOT NULL);

ALTER TABLE liquidacoes
 DROP CONSTRAINT liquidacoes_valor_check,
 ADD COLUMN principal numeric(18,2),
 ADD COLUMN juros numeric(18,2) NOT NULL DEFAULT 0 CHECK(juros>=0),
 ADD COLUMN multa numeric(18,2) NOT NULL DEFAULT 0 CHECK(multa>=0),
 ADD COLUMN pagamento_id bigint,
 ADD COLUMN observacoes varchar(1000),
 ADD COLUMN comprovante varchar(100),
 ADD FOREIGN KEY(grupo_id,pagamento_id) REFERENCES tipos_pagamento(grupo_id,id);

-- As baixas anteriores reduziam o saldo pelo caixa acrescido do desconto.
UPDATE liquidacoes l SET principal=l.valor+l.desconto,pagamento_id=d.pagamento_id
FROM parcelas p JOIN lancamentos_financeiros d ON d.id=p.documento_id
WHERE p.id=l.parcela_id;

ALTER TABLE liquidacoes ALTER COLUMN principal SET NOT NULL,
 ALTER COLUMN pagamento_id SET NOT NULL,
 ADD CHECK(principal>0 AND valor>=0 AND valor=principal+juros+multa-desconto);

ALTER TABLE eventos_fatura ADD COLUMN pagamento_id bigint,
 ADD FOREIGN KEY(grupo_id,pagamento_id) REFERENCES tipos_pagamento(grupo_id,id);

CREATE OR REPLACE VIEW parcelas_posicao AS
 SELECT p.id,p.grupo_id,p.documento_id,p.numero,p.vencimento,p.valor,p.cancelado,
 d.descricao,d.natureza,d.conta_id,d.previsto,coalesce(l.baixado,0) AS baixado,
 CASE WHEN l.encerrada THEN 0 ELSE p.valor-p.cancelado-coalesce(l.baixado,0) END AS pendente,
 coalesce(l.efetivo,0) AS efetivo,coalesce(l.juros,0) AS juros,coalesce(l.multa,0) AS multa,
 coalesce(l.desconto,0) AS desconto,l.ultima_liquidacao
 FROM parcelas p JOIN lancamentos_financeiros d ON d.id=p.documento_id
 LEFT JOIN LATERAL (
   SELECT sum(principal) AS baixado,bool_or(encerra_previsao) AS encerrada,sum(valor) AS efetivo,
     sum(juros) AS juros,sum(multa) AS multa,sum(desconto) AS desconto,max(data) AS ultima_liquidacao
   FROM liquidacoes WHERE parcela_id=p.id AND estorno_id IS NULL
 ) l ON true WHERE p.fatura_id IS NULL;

CREATE VIEW titulos_financeiros_posicao AS
 SELECT 'parcela-'||p.id AS id,p.grupo_id,p.id AS parcela_id,NULL::bigint AS fatura_id,
   p.documento_id,NULL::bigint AS cartao_id,p.natureza,p.vencimento,p.valor,p.pendente AS saldo,
   p.baixado,p.efetivo,p.juros,p.multa,p.desconto,p.ultima_liquidacao,
   ((p.cancelado>0 AND p.pendente=0) OR d.receita_recorrente_suprimida) AS cancelado,
   p.conta_id,d.pagamento_id,
   coalesce(d.receita_recorrente_regra->>'natureza_receita'='Benefício',t.beneficio,false) AS beneficio
 FROM parcelas_posicao p JOIN lancamentos_financeiros d ON d.id=p.documento_id
 LEFT JOIN contas_financeiras a ON a.id=p.conta_id LEFT JOIN tipos_conta t ON t.id=a.tipo_id
 UNION ALL
 SELECT 'fatura-'||f.id,f.grupo_id,NULL,f.id,NULL,f.cartao_id,'Despesa',f.vencimento,
   greatest(f.total,0),greatest(f.saldo,0),f.pago,f.pago,
   coalesce(e.juros,0),coalesce(e.multa,0),0,e.ultima_liquidacao,f.estado='Cancelada',
   c.conta_id,NULL,false
 FROM posicao_faturas f JOIN cartoes_credito c ON c.id=f.cartao_id
 LEFT JOIN LATERAL (
   SELECT sum(valor) FILTER(WHERE tipo='Juros') AS juros,sum(valor) FILTER(WHERE tipo='Multa') AS multa,
     max(data) FILTER(WHERE tipo='Pagamento' AND NOT EXISTS(
       SELECT 1 FROM eventos_fatura r WHERE r.pagamento_revertido=e.id
     )) AS ultima_liquidacao FROM eventos_fatura e WHERE e.fatura_id=f.id
 ) e ON true
 WHERE f.total>0 OR f.pago>0 OR f.estado='Cancelada';

CREATE INDEX liquidacoes_grupo_data ON liquidacoes(grupo_id,data) WHERE estorno_id IS NULL;
CREATE INDEX auditoria_titulos_alvo ON auditoria(grupo_id,alvo,operacao,id);

CREATE TABLE preferencias_alertas_financeiros (
 grupo_id bigint NOT NULL, usuario_id bigint NOT NULL,
 antecedencia smallint NOT NULL CHECK(antecedencia IN (1,3,5,7)),
 PRIMARY KEY(grupo_id,usuario_id),
 FOREIGN KEY(usuario_id,grupo_id) REFERENCES usuarios_grupos(usuario_id,grupo_id)
);
