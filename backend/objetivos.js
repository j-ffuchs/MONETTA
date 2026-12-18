import {randomUUID} from 'node:crypto';
import {bloquearManutencao,clean,exigirPermissao,reject} from './services.js';
import {centavos,decimal,dia} from './valores.js';
import {configuracao,decidir,ident,necessidades} from './decision.js';

async function preferencia(q,user){
  const [row]=await q('SELECT configuracao FROM preferencias_decision WHERE usuario_id=$1 AND grupo_id=$2',[user.id,user.grupo_id]);
  return row?.configuracao??configuracao();
}

function detalhesDesejo(b){
  const necessidade=b.necessidade||null,prioridade=Number(b.prioridade??3),reflexao=Number(b.reflexao??0);
  const situacao=b.situacao||'Em análise';
  if(necessidade&&!necessidades.includes(necessidade)||!Number.isInteger(prioridade)||prioridade<1||prioridade>5||
    !Number.isInteger(reflexao)||reflexao<0||reflexao>366||!['Em análise','Aguardando oportunidade financeira','Compra planejada','Desistência','Cancelada'].includes(situacao))
    reject(400,'Confira necessidade, prioridade, reflexão e situação.');
  const url=b.url?clean(b.url,500):null;
  if(url){
    let parsed;
    try{parsed=new URL(url);}catch{reject(400,'Informe uma URL de produto válida.');}
    if(!['https:','http:'].includes(parsed.protocol))reject(400,'Use uma URL HTTP ou HTTPS.');
  }
  const quantidade=Number(b.quantidade??1);
  if(!Number.isInteger(quantidade)||quantidade<1||quantidade>120)reject(400,'Quantidade de parcelas inválida.');
  return {necessidade,prioridade,reflexao,situacao,url,quantidade,
    contraparte_id:b.contraparte_id?ident(b.contraparte_id):null,pagamento_id:b.pagamento_id?ident(b.pagamento_id):null,observacoes:b.observacoes?clean(b.observacoes,500):null};
}

export function rotasObjetivos(api,handle,recorrencias){
  api.get('/financeiro/decision/configuracao',handle(async({q,user})=>{
    await exigirPermissao(q,user,'consultar');
    return preferencia(q,user);
  }));
  api.put('/financeiro/decision/configuracao',handle(async({q,user,req})=>{
    await exigirPermissao(q,user,'consultar');
    await bloquearManutencao(q,user.grupo_id);
    const settings=configuracao(req.body);
    const contas=await q(`SELECT a.id FROM contas_financeiras a JOIN tipos_conta t ON t.id=a.tipo_id WHERE a.grupo_id=$1 AND a.ativo AND a.projetar AND NOT t.beneficio`,[user.grupo_id]);
    if(settings.protegidas.some(id=>!contas.some(a=>a.id===id)))reject(400,'Confira as contas protegidas.');
    await q(`INSERT INTO preferencias_decision(usuario_id,grupo_id,configuracao) VALUES($1,$2,$3) ON CONFLICT(usuario_id,grupo_id) DO UPDATE SET configuracao=excluded.configuracao RETURNING usuario_id`,
      [user.id,user.grupo_id,JSON.stringify(settings)]);
    return settings;
  }));
  api.post('/financeiro/decision/simular',handle(async({q,user,req})=>{
    await exigirPermissao(q,user,'consultar');
    await bloquearManutencao(q,user.grupo_id,{leitura:true});
    return decidir({q,user,group:user.grupo_id,recorrencias},{...req.body,configuracao:req.body.configuracao??await preferencia(q,user)});
  }));
  api.post('/financeiro/decision/desejos',handle(async({q,user,req})=>{
    await exigirPermissao(q,user,'consultar');
    await bloquearManutencao(q,user.grupo_id,{leitura:true});
    const ids=req.body.ids;
    if(!Array.isArray(ids)||ids.length<2||ids.length>20||new Set(ids).size!==ids.length)reject(400,'Selecione de dois a vinte desejos.');
    const rows=await q("SELECT id,valor,descricao,detalhes_decision FROM objetivos WHERE grupo_id=$1 AND id=ANY($2::bigint[]) AND tipo='desejo' AND NOT encerrado AND documento_id IS NULL",[user.grupo_id,ids.map(ident)]);
    if(rows.length!==ids.length||rows.some(r=>['Desistência','Cancelada'].includes(r.detalhes_decision?.situacao)))reject(409,'Um dos desejos está indisponível.');
    const valor=decimal(rows.reduce((total,r)=>total+centavos(r.valor),0n));
    const result=await decidir({q,user,group:user.grupo_id,recorrencias},{descricao:'Desejos selecionados',valor,
      data:req.body.data,conta_id:req.body.conta_id,configuracao:await preferencia(q,user)},false);
    const {assinatura,...report}=result;
    return {...report,desejos:rows.map(({id,descricao,valor})=>({id,descricao,valor}))};
  }));
  api.post('/financeiro/decision/poder-de-compra',handle(async({q,user,req})=>{
    await exigirPermissao(q,user,'consultar');
    await bloquearManutencao(q,user.grupo_id,{leitura:true});
    return decidir({q,user,group:user.grupo_id,recorrencias},{valor:'120.00',configuracao:req.body.configuracao??await preferencia(q,user)},true,true);
  }));
  api.get('/financeiro/decision/indicadores',handle(async({q,user})=>{
    await exigirPermissao(q,user,'consultar');
    const [row]=await q(`SELECT count(*)::int intencoes,coalesce(sum(o.valor),0) total_intencoes,
      count(*) FILTER(WHERE o.documento_id IS NOT NULL)::int compradas,
      coalesce(sum(d.valor+coalesce(e.valor,0)) FILTER(WHERE o.documento_id IS NOT NULL),0) total_compras,
      count(*) FILTER(WHERE o.documento_id IS NULL AND o.detalhes_decision->>'situacao'='Aguardando oportunidade financeira')::int adiadas,
      count(*) FILTER(WHERE o.documento_id IS NULL AND o.detalhes_decision->>'situacao'='Desistência')::int desistencias,
      coalesce(sum(o.valor) FILTER(WHERE o.documento_id IS NULL AND o.detalhes_decision->>'situacao'='Desistência'),0) total_desistencias
      FROM objetivos o LEFT JOIN lancamentos_financeiros d ON d.id=o.documento_id
      LEFT JOIN lancamentos_financeiros e ON e.id=o.entrada_id WHERE o.grupo_id=$1 AND o.tipo='desejo'`,[user.grupo_id]);
    return row;
  }));
  api.get('/financeiro/objetivos',handle(async({q,user,req})=>{
    await exigirPermissao(q,user,'consultar');
    const group=user.grupo_id;
    if(req.query.historico){
      const id=ident(req.query.historico);
      const [item]=await q('SELECT * FROM objetivos WHERE grupo_id=$1 AND id=$2',[group,id]);
      if(!item)reject(404,'Registro indisponível.');
      if(item.tipo==='meta')return q(`SELECT h.id,(h.registrado_em AT TIME ZONE 'America/Sao_Paulo')::date::text data,
        a.nome conta,h.valor,h.saldo FROM aportes_meta h JOIN contas_financeiras a ON a.id=h.conta_id
        WHERE h.grupo_id=$1 AND h.objetivo_id=$2 ORDER BY h.id DESC`,[group,id]);
      if(item.tipo!=='divida')reject(400,'Histórico indisponível.');
      return q(`WITH valores AS (
        SELECT p.*,sum(p.valor) OVER (ORDER BY p.numero) acumulado,sum(p.valor) OVER () total
        FROM parcelas_posicao p WHERE p.grupo_id=$1 AND p.documento_id=$2
      ), rateio AS (
        SELECT *,round($3::numeric*acumulado/total,2)-round($3::numeric*(acumulado-valor)/total,2) encargos FROM valores
      ) SELECT id,numero,vencimento::text data,valor,valor-encargos principal,encargos,pendente saldo FROM rateio ORDER BY numero`,
      [group,item.documento_id,item.encargos]);
    }
    if(req.query.id){
      const [row]=await q('SELECT fotografia FROM objetivos WHERE grupo_id=$1 AND id=$2',[group,ident(req.query.id)]);
      if(!row?.fotografia)reject(404,'Simulação indisponível.');
      return row.fotografia;
    }
    const rows=await q(`SELECT o.id,o.descricao,o.tipo,o.data::text,o.valor,o.reservado,o.versao,o.encerrado,
      o.conta_id,o.categoria_id,o.documento_id,o.detalhes_decision,o.registrado_em,(o.registrado_em AT TIME ZONE 'America/Sao_Paulo')::date::text avaliacao,a.nome conta,c.nome categoria,o.fotografia->>'status' diagnostico,
      greatest(1,1+12*(extract(year from o.data)-extract(year from current_date))+extract(month from o.data)-extract(month from current_date))::int meses,
      t.saldo,t.proximo::text,t.titulo,t.atraso,o.encargos,credor.nome credor
      FROM objetivos o LEFT JOIN contas_financeiras a ON a.id=o.conta_id LEFT JOIN categorias c ON c.id=o.categoria_id
      LEFT JOIN lancamentos_financeiros doc ON doc.id=o.documento_id LEFT JOIN contrapartes credor ON credor.id=doc.contraparte_id
      LEFT JOIN LATERAL (SELECT sum(saldo) saldo,min(vencimento) proximo,(array_agg(id ORDER BY vencimento,id))[1] titulo,
        bool_or(vencimento<current_date) atraso FROM titulos_financeiros_posicao
        WHERE grupo_id=o.grupo_id AND documento_id=o.documento_id AND saldo>0 AND NOT cancelado) t ON true
      WHERE o.grupo_id=$1 ORDER BY o.data,o.id`,[group]);
    const balances=await q(`SELECT a.id,coalesce(sum(m.valor),0)-
      coalesce((SELECT sum(p.reservado) FROM planos p WHERE p.conta_id=a.id AND p.tipo='provisao' AND p.documento_id IS NULL),0)-
      coalesce((SELECT sum(o.reservado) FROM objetivos o WHERE o.conta_id=a.id AND o.tipo='meta' AND NOT encerrado),0) livre
      FROM contas_financeiras a LEFT JOIN movimentacoes_conta m ON m.conta_id=a.id
      AND m.data_efetiva<=(now() AT TIME ZONE 'America/Sao_Paulo')::date WHERE a.grupo_id=$1 GROUP BY a.id`,[group]);
    return rows.map(r=>{
      const n=BigInt(r.meses),restante=centavos(r.valor)-centavos(r.reservado);
      const insuficiente=r.tipo==='meta'&&!r.encerrado&&balances.some(a=>a.id===r.conta_id&&Number(a.livre)<0);
      const details=r.detalhes_decision;
      const reavaliar=r.registrado_em&&details?.reflexao?new Date(Date.parse(r.registrado_em)+details.reflexao*86400000).toISOString():null;
      const desejo=details?.situacao==='Em análise'&&reavaliar?(Date.parse(reavaliar)>Date.now()?'Em período de reflexão':'Disponível para reavaliação'):details?.situacao;
      return {...r,reavaliar,aporte:decimal((restante+n-1n)/n),status:insuficiente?'Reserva sem cobertura':r.tipo==='divida'?(r.atraso?'Em atraso':r.saldo?'Em aberto':'Encerrada'):
        r.documento_id?'Convertida':r.encerrado?'Arquivado':r.diagnostico||desejo||(r.tipo==='desejo'?'Em análise':null)||(!restante?'Atingida':'Em andamento')};
    });
  }));
}

function despesa(p,valor,quantidade,vencimento){
  return {natureza:'Despesa',descricao:p.descricao,conta_id:p.conta_id,valor,quantidade,ocorrencia:p.data,
    competencia:p.data,vencimento,contraparte_id:p.contraparte_id,observacoes:p.observacoes,rateios:[{categoria_id:p.categoria_id,valor}]};
}
export function comandosObjetivos(lancar,recorrencias){
  async function objetivo(ctx,b){
    const {q,group}=ctx;
    let old;
    if(b.id){
      [old]=await q('SELECT * FROM objetivos WHERE grupo_id=$1 AND id=$2 FOR UPDATE',[group,ident(b.id)]);
      if(!old||old.versao!==b.versao||old.encerrado||old.tipo!==b.tipo||old.documento_id)reject(409,'Registro indisponível ou alterado.');
      if(b.arquivar){
        if(old.tipo==='meta')await registrarAporte(ctx,old.id,old.conta_id,centavos(old.reservado),0n);
        return (await q('UPDATE objetivos SET encerrado=true,reservado=0,versao=versao+1 WHERE id=$1 RETURNING id',[old.id]))[0];
      }
    }
    const {tipo}=b;
    if(!['meta','divida','desejo','simulacao'].includes(tipo)||old&&!['meta','desejo'].includes(tipo))reject(400,'Operação inválida.');
    const foto=tipo==='simulacao'?await decidir({...ctx,recorrencias},b):null;
    if(foto&&(!foto.assinatura||!foto.premissas.categoria_id||foto.assinatura!==b.assinatura))reject(409,'O cenário mudou. Simule novamente.');
    const p=foto?.premissas||b;
    const wish=tipo==='desejo'?detalhesDesejo(b):null;
    if(wish?.contraparte_id&&!(await q('SELECT 1 FROM contrapartes WHERE grupo_id=$1 AND id=$2 AND ativo',[group,wish.contraparte_id])).length)
      reject(400,'Estabelecimento indisponível.');
    if(wish?.pagamento_id&&!(await q('SELECT 1 FROM tipos_pagamento WHERE grupo_id=$1 AND id=$2 AND ativo',[group,wish.pagamento_id])).length)
      reject(400,'Meio de pagamento indisponível.');
    const details=wish?JSON.stringify(wish):null;
    const data=dia(p.data),valor=centavos(foto?p.total:p.valor),descricao=clean(p.descricao);
    const reserva=tipo==='meta'?centavos(b.reservado||'0'):0n;
    if(!valor||reserva>valor)reject(400,'Confira o valor e a reserva.');
    const conta=tipo==='desejo'?null:ident(p.conta_id),categoria=tipo==='meta'?null:ident(p.categoria_id);
    if(conta&&!(await q(`SELECT 1 FROM contas_financeiras a JOIN tipos_conta t ON t.id=a.tipo_id
      WHERE a.id=$1 AND a.grupo_id=$2 AND a.ativo AND a.projetar AND NOT t.beneficio`,[conta,group])).length)reject(400,'Conta indisponível para projeção.');
    if(categoria&&!(await q("SELECT 1 FROM categorias WHERE grupo_id=$1 AND id=$2 AND natureza='Despesa' AND ativo",[group,categoria])).length)reject(400,'Categoria indisponível.');
    if(tipo==='divida'&&dia(b.vencimento)<data)reject(400,'O vencimento deve ser igual ou posterior à contratação.');
    const encargos=tipo==='divida'?centavos(b.encargos||'0'):0n;
    if(encargos>=valor)reject(400,'Os encargos devem ser menores que o total.');
    const doc=tipo==='divida'?await lancar(ctx,{...despesa({...p,descricao},decimal(valor),Number(b.quantidade),dia(b.vencimento)),
      contraparte_id:b.contraparte_id||null}):null;
    const values=[descricao,data,decimal(valor),decimal(reserva),conta,categoria];
    const result=old?(await q(`UPDATE objetivos SET descricao=$1,data=$2,valor=$3,reservado=$4,conta_id=$5,categoria_id=$6,
      detalhes_decision=coalesce($8,detalhes_decision),versao=versao+1 WHERE id=$7 RETURNING id,versao`,[...values,old.id,details]))[0]:
      (await q(`INSERT INTO objetivos(descricao,data,valor,reservado,conta_id,categoria_id,grupo_id,tipo,documento_id,fotografia,origem_id,encargos,detalhes_decision)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id,documento_id`,[...values,group,tipo,doc?.id||null,foto?JSON.stringify(foto):null,foto?.premissas.origem_id||null,decimal(encargos),details]))[0];
    if(tipo==='meta'){
      if(old&&old.conta_id!==conta)await registrarAporte(ctx,result.id,old.conta_id,centavos(old.reservado),0n);
      await registrarAporte(ctx,result.id,conta,old?.conta_id===conta?centavos(old.reservado):0n,reserva);
    }
    return result;
  }
  async function converter(ctx,b){
    const {q,group,user}=ctx;
    if(b.confirmar!==true)reject(400,'Confirme a conversão.');
    const [s]=await q("SELECT * FROM objetivos WHERE grupo_id=$1 AND id=$2 AND tipo='simulacao' AND NOT encerrado FOR UPDATE",[group,ident(b.id)]);
    if(!s||s.documento_id)reject(409,'Simulação indisponível ou já convertida.');
    if(s.fotografia.versao_motor!==2)reject(409,'Reavalie a fotografia com a versão atual antes de registrar a compra.');
    const r=await decidir({...ctx,recorrencias},s.fotografia.premissas,false);
    if(r.assinatura!==s.fotografia.assinatura)reject(409,'Saldo ou condições mudaram. Simule e salve novamente.');
    if(['Não recomendada','Dados insuficientes'].includes(r.status))reject(409,'Revise o cenário antes de converter.');
    const p=r.premissas,entry=centavos(p.entrada);
    let entrada=null;
    if(entry){
      const [op]=await q(`INSERT INTO operacoes_financeiras(grupo_id,chave,assinatura,tipo,criado_por)
        VALUES($1,$2,$3,'entrada_decision',$4) RETURNING id`,[group,randomUUID(),r.assinatura,user.id]);
      entrada=await lancar({...ctx,op:op.id},despesa({...p,descricao:'Entrada · '+p.descricao},p.entrada,1,p.data));
      await q('UPDATE operacoes_financeiras SET resultado=$1 WHERE id=$2 RETURNING id',[JSON.stringify(entrada),op.id]);
    }
    const book=despesa(p,decimal(centavos(p.total)-entry),p.quantidade,p.vencimento);
    if(!p.cartao_id&&r.pagamento_id)book.pagamento_id=r.pagamento_id;
    if(p.cartao_id)Object.assign(book,{cartao_id:p.cartao_id,pagamento_id:r.pagamento_id,
      previa:r.parcelas.filter(x=>x.numero).map(x=>[x.competencia,x.vencimento,x.valor,x.fechamento])});
    const doc=await lancar(ctx,book);
    await q('UPDATE objetivos SET documento_id=$1,entrada_id=$5,encerrado=true,versao=versao+1 WHERE grupo_id=$2 AND id IN ($3,$4) RETURNING id',[doc.id,group,s.id,s.origem_id,entrada?.id||null]);
    return {id:s.id,documento_id:doc.id,entrada_id:entrada?.id||null};
  }
  return {objetivo,converter};
}

async function registrarAporte({q,group,op},id,conta,antes,depois){
  if(antes!==depois)await q(`INSERT INTO aportes_meta(grupo_id,objetivo_id,conta_id,operacao_id,valor,saldo)
    VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,[group,id,conta,op,decimal(depois-antes),decimal(depois)]);
}
