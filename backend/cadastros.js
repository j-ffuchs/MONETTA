import catalogs from '../shared/cadastros.json' with {type:'json'};
import {catalogPageSizes} from '../shared/catalog-grid.mjs';
import {normalizedSearchText} from '../shared/grid-search-values.mjs';
import {audit,bloquearManutencao,digest,exigirPermissao,reject} from './services.js';
import {catalogDisplayColumns,catalogOrder,catalogSearch} from './catalog-grid.js';

const dependencias={
  bancos:[
    ['contas_financeiras','banco_id','contas financeiras'],['cartoes_credito','banco_id','cartões de crédito'],
  ],
  tipos_conta:[['contas_financeiras','tipo_id','contas financeiras']],
  contas_financeiras:[
    ['movimentacoes_conta','conta_id','movimentações financeiras, incluindo a abertura'],
    ['requisicoes_abertura','conta_id','registros de abertura'],['cartoes_credito','conta_id','cartões de crédito'],
    ['lancamentos_financeiros','conta_id','documentos financeiros'],['liquidacoes','conta_id','baixas'],
    ['transferencias','origem','transferências'],['transferencias','destino','transferências'],
    ['conciliacoes','conta_id','conciliações'],
    ['planos','conta_id','planejamento'],
  ],
  categorias:[
    ['objetivos','categoria_id','objetivos financeiros'],['planos','categoria_id','planejamento'],
    ['categorias','superior_id','subcategorias'],['contrapartes','categoria_id','contrapartes que usam esta categoria como padrão'],
    ['lancamentos_rateios','categoria_id','rateios de despesas ou receitas'],
    ['cartoes_credito','categoria_consolidada_id','categorias padrão de cartões'],
    ['faturas_cartao','categoria_consolidada_id','categorias de complementos de faturas'],
    ['faturas_rateios','categoria_id','rateios de faturas'],
    ['faturas_classificacao_previsoes_itens','categoria_id','classificações gerenciais de faturas'],
  ],
  tipos_pagamento:[
    ['lancamentos_financeiros','pagamento_id','documentos financeiros'],
    ['liquidacoes','pagamento_id','liquidações'],['eventos_fatura','pagamento_id','pagamentos de fatura'],
  ],
  contrapartes:[['lancamentos_financeiros','contraparte_id','documentos financeiros']],
  centros_custo:[['lancamentos_financeiros','centro_id','documentos financeiros']],
  tags:[['lancamentos_tags','tag_id','documentos financeiros']],
  cartoes_credito:[
    ['lancamentos_financeiros','cartao_id','compras'],['faturas_cartao','cartao_id','faturas'],
    ['ajustes_limite_cartao','cartao_id','ajustes de limite'],
    ['planos','cartao_id','previsões financeiras'],
  ],
};

function resource(name) {
  if (!Object.hasOwn(catalogs,name)) reject(404,'Cadastro desconhecido.');
  return catalogs[name];
}
function identifier(value) {
  if (!/^[1-9]\d{0,17}$/.test(String(value))) reject(400,'Identificador inválido.');
  return String(value);
}
function money(value,signed=false) {
  if(typeof value!=='string'||!(/^-?\d{1,16}(\.\d{1,2})?$/.test(value))||(!signed&&value.startsWith('-'))) reject(400,'Valor monetário inválido.');
  return value;
}
function validate(field,value) {
  const {label,type,required}=field;
  if(value==null||value===''){
    if(required) reject(400,'Preencha '+label+'.');
    if(type==='money') return '0';
    if(type==='bool'||type==='yes') return type==='yes';
    if(type.includes('|')) return type.split('|')[0];
    return null;
  }
  if(type==='bool'||type==='yes'){
    if(typeof value!=='boolean') reject(400,label+' inválido.');
    return value;
  }
  if(type.startsWith('@')) return identifier(value);
  if(type==='money') return money(value);
  const text=String(value).trim();
  if(!text||text.length>(label==='Observações'?1000:140)) reject(400,label+' inválido.');
  if(type.includes('|')&&!type.split('|').includes(text)) reject(400,label+' inválido.');
  if(type==='dia'&&!/^(?:[1-9]|[12]\d|3[01])$/.test(text)) reject(400,label+' inválido.');
  if(type==='final'&&!/^\d{4}$/.test(text)) reject(400,'Informe somente os quatro últimos dígitos.');
  if(type==='color'&&!/^#[\da-f]{6}$/i.test(text)) reject(400,'Cor inválida.');
  return text;
}
function date(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)) reject(400,'Data do saldo inicial inválida.');
  const d=new Date(value+'T12:00:00Z');
  if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==value) reject(400,'Data do saldo inicial inválida.');
  return value;
}
async function list({req,user,q}){
  const t=req.params.tipo; resource(t);
  const page=Number(req.query.pagina??1),size=Number(req.query.tamanho??20);
  if(!Number.isSafeInteger(page)||page<1||page>1000000) reject(400,'Página inválida.');
  if(!catalogPageSizes.includes(size))reject(400,'Tamanho de página inválido.');
  const {situacao:status,ordem,ordenar,tags,integral}=req.query;
  if(integral!==undefined&&integral!=='1')reject(400,'Modo de consulta inválido.');
  const order=catalogOrder(t,ordenar,ordem==='desc'?'DESC':'ASC');
  const bind=[user.grupo_id],where=['c.grupo_id=$1'];
  const term=String(req.query.busca??'').slice(0,140);
  if(term){bind.push(term);where.push(`strpos(lower(c.nome),lower($${bind.length}))>0`);}
  if(status==='ativo'||status==='inativo'){bind.push(status==='ativo');where.push(`c.ativo=$${bind.length}`);}
  where.push(...catalogSearch(t,tags,bind));
  const scope=' FROM '+t+' c WHERE '+where.join(' AND ');
  const select=`SELECT c.*${catalogDisplayColumns(t)}${scope} ORDER BY ${order},c.id`;
  if(integral==='1'){
    const rows=await q(select,bind);
    return {rows,total:rows.length};
  }
  const [count]=await q('SELECT count(*)::integer AS total'+scope,bind);
  const rows=await q(`${select} LIMIT $${bind.length+1} OFFSET $${bind.length+2}`,[...bind,size,(page-1)*size]);
  return {rows,total:count.total};
}
async function save({req,user,q}){
  const t=req.params.tipo,{fields}=resource(t),body=req.body;
  if(!body||typeof body!=='object'||Array.isArray(body)) reject(400,'Cadastro inválido.');
  await exigirPermissao(q,user,'movimentar');
  const group=user.grupo_id,id=req.params.id&&identifier(req.params.id);
  await bloquearManutencao(q,group);
  let before;
  if(id){
    [before]=await q('SELECT * FROM '+t+' WHERE grupo_id=$1 AND id=$2 FOR UPDATE',[group,id]);
    if(!before) reject(404,'Registro não encontrado.');
    if(body.versao!==before.versao) reject(409,'Cadastro atualizado por outro usuário. Reabra o registro.');
  }
  const values={};
  for(const [key,field] of Object.entries(fields)){
    const v=validate(field,body[key]===undefined?before?.[key]:body[key]);values[key]=v;
    if(field.type.startsWith('@')&&v!=null){
      const [ref]=await q('SELECT ativo FROM '+field.type.slice(1)+' WHERE grupo_id=$1 AND id=$2 FOR SHARE',[group,v]);
      if(!ref||(!ref.ativo&&before?.[key]!==v)) reject(400,field.label+' indisponível.');
    }
  }
  if(t==='categorias'){
    if(!id&&body.cadastro_integrado===true){
      const candidates=await q('SELECT id,nome FROM categorias WHERE grupo_id=$1 AND natureza=$2 '+
        'AND superior_id IS NOT DISTINCT FROM $3 ORDER BY ativo DESC,id',[group,values.natureza,values.superior_id]);
      const match=candidates.find(item=>normalizedSearchText(item.nome)===normalizedSearchText(values.nome));
      if(match) throw Object.assign(new Error('Já existe uma categoria equivalente nesta natureza e hierarquia.'),
        {status:409,categoriaEquivalente:match.id});
    }
    if(id&&(await q('SELECT 1 FROM categorias WHERE grupo_id=$1 AND superior_id=$2 AND natureza<>$3 LIMIT 1',[group,id,values.natureza])).length) reject(400,'A natureza precisa coincidir com a das subcategorias.');
    if(before?.natureza==='Despesa'&&values.natureza!=='Despesa'&&(await q(`SELECT 1 FROM (
      SELECT categoria_consolidada_id AS categoria_id FROM cartoes_credito WHERE grupo_id=$1
      UNION ALL SELECT categoria_consolidada_id FROM faturas_cartao WHERE grupo_id=$1
      UNION ALL SELECT categoria_id FROM faturas_rateios WHERE grupo_id=$1
      UNION ALL SELECT categoria_id FROM faturas_classificacao_previsoes_itens WHERE grupo_id=$1
    ) refs WHERE categoria_id=$2 LIMIT 1`,[group,id])).length) reject(409,'A categoria está vinculada a faturas de cartões.');
    if(before&&before.natureza!==values.natureza&&(await q(`SELECT id FROM planos
      WHERE grupo_id=$1 AND categoria_id=$2 AND natureza<>$3 LIMIT 1`,[group,id,values.natureza])).length)
      reject(409,'A categoria está vinculada ao planejamento financeiro.');
    if(values.superior_id){
      const ancestors=await q('WITH RECURSIVE ramo AS (SELECT id,superior_id,natureza FROM categorias WHERE grupo_id=$1 AND id=$2 UNION SELECT c.id,c.superior_id,c.natureza FROM categorias c JOIN ramo r ON c.id=r.superior_id WHERE c.grupo_id=$1) SELECT * FROM ramo',[group,values.superior_id]);
      if(ancestors.some(a=>a.id===id||a.natureza!==values.natureza)) reject(400,'Hierarquia ou natureza incompatível.');
    }
  }
  if(t==='tipos_conta'&&before&&values.beneficio!==before.beneficio){
    const [used]=await q('SELECT 1 FROM contas_financeiras WHERE grupo_id=$1 AND tipo_id=$2 LIMIT 1',[group,id]);
    if(used) reject(409,'O tipo já está em uso. Cadastre um novo tipo para alterar a classificação do recurso.');
  }
  if(t==='contas_financeiras'&&before&&values.tipo_id!==before.tipo_id){
    const [kinds]=await q('SELECT count(DISTINCT beneficio)::int AS total FROM tipos_conta WHERE grupo_id=$1 AND id IN ($2,$3)',[group,before.tipo_id,values.tipo_id]);
    if(kinds.total>1) reject(409,'A conta já possui histórico. Abra outra conta para usar a nova classificação.');
  }
  if(t==='cartoes_credito'&&values.conta_id){
    const [account]=await q(`SELECT t.beneficio FROM contas_financeiras a JOIN tipos_conta t ON t.id=a.tipo_id
      WHERE a.grupo_id=$1 AND a.id=$2`,[group,values.conta_id]);
    if(account.beneficio) reject(400,'Selecione uma conta financeira de livre utilização para a fatura.');
  }
  if(t==='cartoes_credito'&&values.categoria_consolidada_id){
    const [category]=await q('SELECT natureza FROM categorias WHERE grupo_id=$1 AND id=$2',[group,values.categoria_consolidada_id]);
    if(category.natureza!=='Despesa') reject(400,'Selecione uma categoria de despesa.');
  }
  if(id&&t==='contas_financeiras'&&('saldo_inicial' in body||'data_inicial' in body)) reject(400,'A abertura da conta está registrada no histórico.');
  let signature;
  if(!id&&t==='contas_financeiras'){
    if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(body.chave??'')) reject(400,'Identificador de abertura inválido.');
    // O valor padrão mantém recuperáveis as aberturas registradas antes da migração.
    const {saldo_disponivel,...legacyValues}=values;
    signature=digest(JSON.stringify([saldo_disponivel?legacyValues:values,money(body.saldo_inicial??'0',true),date(body.data_inicial)]));
    const [past]=await q('SELECT assinatura,conta_id FROM requisicoes_abertura WHERE grupo_id=$1 AND chave=$2',[group,body.chave]);
    if(past){
      if(signature!==past.assinatura) reject(409,'A solicitação de abertura já foi utilizada.');
      return (await q('SELECT * FROM contas_financeiras WHERE id=$1 AND grupo_id=$2',[past.conta_id,group]))[0];
    }
  }
  const keys=Object.keys(values),bind=Object.values(values),params=keys.map((_,i)=>'$'+(i+1));
  bind.push(user.id,group);
  const actor='$'+(keys.length+1),family='$'+(keys.length+2);
  let statement;
  if(id){
    bind.push(id);
    statement='UPDATE '+t+' SET '+keys.map((k,i)=>k+'='+params[i]).join(',')+',alterado_por='+actor+',alterado_em=now(),versao=versao+1 WHERE grupo_id='+family+' AND id=$'+bind.length;
  }else{
    statement='INSERT INTO '+t+' ('+[...keys,'criado_por','alterado_por','grupo_id'].join(',')+') VALUES ('+[...params,actor,actor,family].join(',')+')';
  }
  const [record]=await q(statement+' RETURNING *',bind);
  if(!id&&t==='contas_financeiras'){
    const opening=money(body.saldo_inicial??'0',true),day=date(body.data_inicial);
    await q("INSERT INTO movimentacoes_conta(grupo_id,conta_id,natureza,data_efetiva,valor,criado_por) VALUES($1,$2,'abertura',$3,$4,$5) RETURNING id",[group,record.id,day,opening,user.id]);
    await audit(q,user,'saldo_inicial',record.id,{valor:opening,data:day});
    await q('INSERT INTO requisicoes_abertura VALUES($1,$2,$3,$4) RETURNING conta_id',[group,body.chave,signature,record.id]);
  }
  const auditData=row=>row&&Object.fromEntries(Object.entries(row).filter(([k])=>k!=='documento'));
  await audit(q,user,(id?'alterar_':'criar_')+t,record.id,{antes:auditData(before),depois:auditData(record)});
  return record;
}
async function excluir({req,user,q}){
  const t=req.params.tipo;
  resource(t);
  const bind=[user.grupo_id,identifier(req.params.id)];
  await bloquearManutencao(q,user.grupo_id);
  const [row]=await q('SELECT * FROM '+t+' WHERE grupo_id=$1 AND id=$2 FOR UPDATE',bind);
  if(!row) reject(404,'Cadastro não encontrado.');
  if(row.versao!==req.body?.versao) reject(409,'Cadastro atualizado por outro usuário. Reabra o registro.');
  for(const [tabela,coluna,rotulo] of dependencias[t]){
    const [vinculo]=await q('SELECT 1 FROM '+tabela+' WHERE grupo_id=$1 AND '+coluna+'=$2 LIMIT 1',bind);
    if(vinculo) reject(409,'Não é possível excluir '+row.nome+'. Este cadastro tem vínculos com '+rotulo+'.');
  }
  try{
    await q('DELETE FROM '+t+' WHERE grupo_id=$1 AND id=$2 RETURNING id',bind);
  }catch(error){
    if(error.original?.code==='23503') reject(409,'Existem registros vinculados a este cadastro.');
    throw error;
  }
  const {documento:_documento,...antes}=row;
  await audit(q,user,'excluir_'+t,row.id,{entidade:t,antes});
  return {id:row.id};
}
export function catalogRoutes(api,handle){
  api.get('/cadastros/:tipo',handle(list));
  api.get('/cadastros/:tipo/opcoes',handle(({req,user,q})=>{
    const t=req.params.tipo;resource(t);
    if(t==='categorias') return q(`WITH RECURSIVE arvore AS (
      SELECT id,nome,nome AS caminho,ativo,natureza FROM categorias WHERE grupo_id=$1 AND superior_id IS NULL
      UNION ALL SELECT c.id,c.nome,a.caminho || ' / ' || c.nome,c.ativo,c.natureza FROM categorias c
      JOIN arvore a ON a.id=c.superior_id WHERE c.grupo_id=$1
    ) SELECT id,caminho AS nome,ativo,natureza FROM arvore ORDER BY caminho,id`,[user.grupo_id]);
    if(t==='contas_financeiras') return q(`SELECT a.id,a.nome,a.ativo,t.beneficio FROM contas_financeiras a
      JOIN tipos_conta t ON t.id=a.tipo_id WHERE a.grupo_id=$1 ORDER BY a.nome,a.id`,[user.grupo_id]);
    return q('SELECT id,nome,ativo'+(t==='tipos_conta'?',imediata,beneficio':t==='tipos_pagamento'?',exige_cartao,parcelamento,imediato':t==='contrapartes'?',categoria_id':'')+' FROM '+t+' WHERE grupo_id=$1 ORDER BY nome,id',[user.grupo_id]);
  }));
  api.get('/cadastros/:tipo/:id',handle(async ({req,user,q})=>{
    const {tipo,id}=req.params;resource(tipo);
    const [record]=await q('SELECT * FROM '+tipo+' WHERE grupo_id=$1 AND id=$2',[user.grupo_id,identifier(id)]);
    if(!record) reject(404,'Registro não encontrado.');
    return record;
  }));
  api.post('/cadastros/:tipo',handle(save));
  api.put('/cadastros/:tipo/:id',handle(save));
  api.delete('/cadastros/:tipo/:id',handle(excluir,{exclusao:true}));
}
