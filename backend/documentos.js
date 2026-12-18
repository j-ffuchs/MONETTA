import {condicaoCompetencia} from './competencia.js';
import {reject} from './services.js';
import {statusFatura} from './faturas.js';
import {referenciaFaturaSql} from './ciclos.js';

const hoje="(now() AT TIME ZONE 'America/Sao_Paulo')::date";
const statusParcela=`CASE WHEN p.valor=0 THEN CASE WHEN d.receita_recorrente_suprimida THEN 'Cancelada' ELSE 'Sem crédito' END
 WHEN p.pendente=0 AND p.cancelado>0 THEN 'Cancelada'
 WHEN p.pendente=0 THEN CASE WHEN p.natureza='Receita' THEN 'Recebida' ELSE 'Paga' END
 WHEN p.vencimento<${hoje} THEN 'Vencida' WHEN p.baixado>0 THEN 'Parcial'
 WHEN p.previsto THEN 'Prevista' ELSE 'Pendente' END`;
const edicao=`CASE WHEN d.receita_recorrente_suprimida AND d.valor=0 THEN NULL
 WHEN d.cartao_id IS NULL AND d.recorrencia_id IS NULL AND d.receita_recorrente_id IS NULL
 AND s.pendente>0 AND s.baixado>0 AND s.cancelado=0 THEN 'descritiva'
 ELSE s.edicao END AS edicao`;
const manutencao=`s.versao,${edicao},s.impedimento,s.previsto`;
const categorias=`(SELECT string_agg(cat.nome,', ' ORDER BY cat.nome) FROM lancamentos_rateios r
  JOIN categorias cat ON cat.id=r.categoria_id WHERE r.grupo_id=d.grupo_id AND r.documento_id=d.id) AS categorias`;

export function impedimento(doc){
  return doc.impedimento||(doc.previsto?'O documento está previsto.':null);
}

export function parcelasDiretas(q,grupo,natureza=null,competencia){
  const params=[grupo,natureza];
  const periodo=condicaoCompetencia("d.competencia",params,competencia);
  return q(`SELECT p.*,p.vencimento::text AS vencimento,${statusParcela} AS situacao,
    s.versao,${edicao},s.impedimento,d.contraparte_id,d.pagamento_id,d.observacoes,d.referencia,d.identificador_documento,
    d.ocorrencia::text,d.competencia::text,${categorias},
    d.recorrencia_id,d.receita_recorrente_id,d.receita_recorrente_competencia::text,
    d.receita_recorrente_regra->>'natureza_receita' AS natureza_receita,
    CASE WHEN coalesce(d.recorrencia_id,d.receita_recorrente_id) IS NOT NULL THEN 'Recorrente' WHEN s.quantidade>1 THEN 'Parcelada' ELSE 'Avulsa' END AS origem
    FROM parcelas_posicao p JOIN documentos_posicao s ON s.id=p.documento_id
    JOIN lancamentos_financeiros d ON d.id=p.documento_id
    WHERE p.grupo_id=$1 AND ($2::text IS NULL OR p.natureza=$2)${periodo} ORDER BY p.vencimento DESC,p.id DESC`,params);
}

export function comprasCartao(q,grupo,competencia){
  const params=[grupo];
  const periodo=condicaoCompetencia("d.competencia",params,competencia);
  return q(`SELECT d.id,d.id AS documento_id,d.natureza,d.descricao,d.ocorrencia::text AS data,d.valor,
    d.contraparte_id,d.cartao_id,c.nome AS cartao,p.nome AS pagamento,d.recorrencia_id,
    d.ocorrencia::text,d.competencia::text,d.observacoes,
    CASE WHEN d.recorrencia_id IS NOT NULL THEN 'Recorrente' WHEN s.quantidade>1 THEN 'Parcelada' ELSE 'Avulsa' END AS origem,
    s.quantidade,s.liquidadas,s.situacao,s.pendente,s.baixado,${manutencao},
    ${categorias}
    FROM lancamentos_financeiros d JOIN documentos_posicao s ON s.id=d.id
    JOIN cartoes_credito c ON c.id=d.cartao_id JOIN tipos_pagamento p ON p.id=d.pagamento_id
    WHERE d.grupo_id=$1${periodo} ORDER BY d.ocorrencia DESC,d.id DESC`,params);
}

export async function documento(q,grupo,id){
  const bind=[grupo,id];
  const [doc]=await q(`SELECT d.*,d.ocorrencia::text,d.competencia::text,d.processamento::text,
    d.primeira_competencia::text,d.receita_recorrente_competencia::text,s.quantidade,s.liquidadas,s.situacao,s.pendente,s.baixado,${manutencao},
    c.nome AS conta,p.nome AS pagamento,u.nome AS contraparte,cc.nome AS centro,ca.nome AS cartao
    FROM lancamentos_financeiros d JOIN documentos_posicao s ON s.id=d.id
    LEFT JOIN contas_financeiras c ON c.id=d.conta_id LEFT JOIN tipos_pagamento p ON p.id=d.pagamento_id
    LEFT JOIN contrapartes u ON u.id=d.contraparte_id LEFT JOIN centros_custo cc ON cc.id=d.centro_id
    LEFT JOIN cartoes_credito ca ON ca.id=d.cartao_id WHERE d.grupo_id=$1 AND d.id=$2`,bind);
  if(!doc) reject(404,'Documento não encontrado.');
  const rateios=await q('SELECT r.categoria_id,c.nome,r.valor FROM lancamentos_rateios r JOIN categorias c ON c.id=r.categoria_id WHERE r.grupo_id=$1 AND documento_id=$2 ORDER BY c.nome',bind);
  const tags=await q('SELECT t.id,t.nome FROM lancamentos_tags x JOIN tags t ON t.id=x.tag_id WHERE x.grupo_id=$1 AND documento_id=$2 ORDER BY t.nome',bind);
  const parcelas=await q(`
    SELECT p.id,p.numero,p.vencimento::text,p.valor,p.pendente,p.baixado,p.cancelado,
      null::bigint AS fatura_id,null::text AS competencia_fatura,null::text AS situacao_fatura,
      null::text AS mes_referencia_fatura,${statusParcela} AS situacao
    FROM parcelas_posicao p JOIN lancamentos_financeiros d ON d.id=p.documento_id
    WHERE p.grupo_id=$1 AND p.documento_id=$2
    UNION ALL
    SELECT p.id,p.numero,p.vencimento::text,p.valor,p.pendente,p.baixado,p.cancelado,
      f.id,f.competencia::text,${statusFatura},${referenciaFaturaSql('f.vencimento')},
      CASE WHEN p.cancelado=p.valor THEN 'Cancelada' WHEN p.pendente=0 THEN 'Paga'
        WHEN p.baixado>0 THEN 'Parcial' ELSE 'Pendente' END
    FROM posicao_parcelas_cartao p JOIN posicao_faturas f ON f.id=p.fatura_id
    WHERE p.grupo_id=$1 AND p.documento_id=$2 ORDER BY numero`,bind);
  return {...doc,rateios,tags,parcelas};
}
