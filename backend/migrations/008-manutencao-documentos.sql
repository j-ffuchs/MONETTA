ALTER TABLE lancamentos_financeiros ADD COLUMN primeira_competencia date,
 ADD COLUMN motivo_ciclo text,
 ADD CHECK (primeira_competencia IS NULL OR (cartao_id IS NOT NULL AND extract(day from primeira_competencia)=1 AND motivo_ciclo IS NOT NULL));

-- Recupera somente atribuições registradas pelo comando original, sem inferir compras ou ciclos.
UPDATE lancamentos_financeiros d SET
 primeira_competencia=(a.detalhes->>'competencia' || '-01')::date,
 motivo_ciclo=a.detalhes->>'motivo'
FROM auditoria a WHERE a.grupo_id=d.grupo_id AND a.alvo=d.id::text AND d.cartao_id IS NOT NULL
 AND a.operacao='atribuir_primeira_fatura';

CREATE VIEW documentos_posicao AS
WITH posicao AS (
 SELECT id, documento_id, valor, pendente, baixado FROM parcelas_posicao
 UNION ALL
 SELECT id, documento_id, valor, pendente, baixado FROM posicao_parcelas_cartao
), agregados AS (
 SELECT p.documento_id, count(*)::integer AS quantidade,
 count(*) FILTER (WHERE s.pendente=0 AND p.cancelado=0)::integer AS liquidadas,
 sum(p.valor) AS parcelado, sum(s.pendente) AS pendente, sum(s.baixado) AS baixado, sum(p.cancelado) AS cancelado,
 bool_or(d.cartao_id IS DISTINCT FROM f.cartao_id) AS vinculo_invalido,
 bool_or(f.estado IS DISTINCT FROM 'Aberta' AND f.id IS NOT NULL) AS ciclo_encerrado,
 bool_or(EXISTS (SELECT 1 FROM liquidacoes l WHERE l.parcela_id=p.id)) AS tem_baixa,
 bool_or(EXISTS (SELECT 1 FROM eventos_fatura e WHERE e.parcela_id=p.id OR (e.fatura_id=f.id AND
   (e.valor<0 OR e.tipo='Reversão de pagamento')) OR (e.origem_id=f.id AND e.tipo IN ('Reclassificação','Principal refinanciado')))) AS tem_evento,
 string_agg(p.xmin::text, ',' ORDER BY p.numero) AS versoes
 FROM parcelas p JOIN posicao s ON s.id=p.id
 JOIN lancamentos_financeiros d ON d.id=p.documento_id
 LEFT JOIN faturas_cartao f ON f.id=p.fatura_id
 GROUP BY p.documento_id
), avaliados AS (
 SELECT d.id,d.grupo_id,d.cartao_id,coalesce(a.quantidade,0) AS quantidade,coalesce(a.liquidadas,0) AS liquidadas,
 coalesce(a.pendente,0) AS pendente,coalesce(a.baixado,0) AS baixado,coalesce(a.cancelado,0) AS cancelado,
 md5(d.xmin::text || ':' || coalesce(a.versoes,'')) AS versao,
 CASE WHEN a.pendente=0 AND a.cancelado>0 THEN 'Cancelada'
   WHEN a.pendente=0 THEN CASE WHEN d.natureza='Receita' THEN 'Recebida' ELSE 'Paga' END
   WHEN a.baixado>0 THEN 'Parcialmente paga' WHEN d.previsto THEN 'Prevista' ELSE 'Pendente' END AS situacao,
 CASE WHEN a.parcelado IS DISTINCT FROM d.valor OR a.vinculo_invalido THEN 'O documento possui parcelas inconsistentes.'
   WHEN a.cancelado>0 THEN 'O documento possui parcelas canceladas.'
   WHEN a.tem_baixa THEN 'O documento possui histórico de pagamentos ou recebimentos.'
   WHEN a.ciclo_encerrado THEN 'O documento possui parcelas em fatura encerrada.'
   WHEN a.tem_evento OR a.baixado>0 THEN 'O documento possui parcelas comprometidas por operações da fatura.' END AS impedimento,
 (a.parcelado=d.valor AND NOT a.vinculo_invalido AND a.pendente>0 AND a.cancelado=0) AS permite_descricao,
 d.previsto
 FROM lancamentos_financeiros d LEFT JOIN agregados a ON a.documento_id=d.id
)
SELECT a.*, CASE WHEN impedimento IS NULL AND NOT previsto THEN 'integral'
 WHEN cartao_id IS NOT NULL AND permite_descricao THEN 'descritiva' END AS edicao
FROM avaliados a;

CREATE INDEX eventos_fatura_parcela ON eventos_fatura(parcela_id) WHERE parcela_id IS NOT NULL;
CREATE INDEX eventos_fatura_origem ON eventos_fatura(origem_id) WHERE origem_id IS NOT NULL;

INSERT INTO permissoes VALUES ('excluir_definitivamente');
INSERT INTO perfis_permissoes VALUES ('Administrador','excluir_definitivamente');
