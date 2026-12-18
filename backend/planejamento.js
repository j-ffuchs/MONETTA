import {condicaoCompetencia,lerCompetencia} from './competencia.js';
import {bloquearManutencao,clean,exigirPermissao,reject} from './services.js';
import {centavos,decimal,dia} from './valores.js';
import {calcularPrevisoes,hoje,manterOcorrencia,opcoesPrevisao} from './previsoes.js';
import {dataDoMes,mes} from './ciclos.js';

function id(v){
  if(!/^[1-9]\d{0,17}$/.test(String(v))) reject(400,'Identificador inválido.');
  return v;
}
export async function planejar({q,group},b){
  const {tipo}=b;
  if(!['orcamento','previsao','provisao'].includes(tipo)) reject(400,'Tipo inválido.');
  const forecast=tipo==='previsao';
  let old;
  if(b.id){
    [old]=await q('SELECT * FROM planos WHERE grupo_id=$1 AND id=$2 AND tipo=$3 FOR UPDATE',[group,id(b.id),tipo]);
    if(!old||old.versao!==b.versao) reject(409,'Plano alterado ou indisponível. Atualize a lista.');
    if(forecast&&(b.acao||b.excluir===true))return manterOcorrencia(q,group,old,b);
    if(b.excluir===true){
      await q('DELETE FROM planos WHERE id=$1 RETURNING id',[old.id]);
      return {id:old.id,excluido:true};
    }
  }
  const prov=tipo==='provisao',budget=tipo==='orcamento';
  const conta=budget||forecast&&!b.conta_id?null:id(b.conta_id),cat=prov?null:id(b.categoria_id);
  const date=dia(b.data);
  const options=forecast?opcoesPrevisao(b,date):{};
  const future=Boolean(old&&forecast&&b.alcance==='futuras');
  if(future&&(old.periodicidade==='unica'||date.slice(0,7)<=old.data.slice(0,7)||old.fim&&old.fim<date))
    reject(400,'Escolha uma ocorrência posterior à competência inicial da regra.');
  if(options.cartao_id&&!(await q('SELECT 1 FROM cartoes_credito WHERE grupo_id=$1 AND id=$2 AND ativo',
    [group,id(options.cartao_id)])).length)reject(400,'Escolha um cartão ativo desta família.');
  const doc=prov&&b.documento_id?id(b.documento_id):null;
  const hist=tipo==='previsao'?Number(b.historico||0):0;
  const valor=centavos(b.valor||(hist?'0':b.valor)),res=prov?centavos(b.reservado||'0'):0n;
  const normal=budget?Number(b.normal??70):70,critico=budget?Number(b.critico??90):90;
  if(![0,3,6,12].includes(hist)||(!hist&&!valor)||res>valor||![normal,critico].every(Number.isInteger)
    ||normal<1||normal>=critico||critico>100) reject(400,'Confira valor, reserva, histórico e limites percentuais.');
  if(conta&&!(await q(`SELECT 1 FROM contas_financeiras a JOIN tipos_conta t ON t.id=a.tipo_id
    WHERE a.grupo_id=$1 AND a.id=$2 AND a.ativo AND a.projetar AND NOT t.beneficio`,[group,conta])).length)
    reject(400,'Escolha uma conta ativa de projeção sem benefício.');
  if(cat&&!(await q("SELECT 1 FROM categorias WHERE grupo_id=$1 AND id=$2 AND ativo AND natureza=$3",
    [group,cat,options.natureza??'Despesa'])).length)
    reject(400,'Escolha uma categoria ativa da natureza selecionada.');
  if(doc&&!(await q(`SELECT 1 FROM titulos_financeiros_posicao WHERE grupo_id=$1 AND documento_id=$2 AND conta_id=$3
    AND natureza='Despesa' AND saldo>0 AND NOT cancelado`,[group,doc,conta])).length)
    reject(400,'Escolha uma despesa aberta da conta.');
  if((await q(`SELECT 1 FROM planos WHERE grupo_id=$1 AND tipo=$2 AND id<>$3 AND
    ((categoria_id=$4 AND date_trunc('month',data)=date_trunc('month',$5::date)) OR documento_id=$6)`,
    [group,tipo,b.id||0,cat,date,doc])).length) reject(409,'Já existe um plano para essa categoria no mês ou para esse documento.');
  const fields=['grupo_id','tipo','descricao','data','conta_id','categoria_id','documento_id','valor','reservado',
    'historico','normal','critico',...Object.keys(options)].join(',');
  const values=[group,tipo,clean(b.descricao,100),date,conta,cat,doc,decimal(valor),decimal(res),hist,normal,critico,...Object.values(options)];
  const params=values.map((_,i)=>'$'+(i+1)).join(',');
  const update=b.id&&!future;
  if(future)await q(`UPDATE planos SET fim=$2::date-1,versao=versao+1 WHERE id=$1 RETURNING id`,
    [old.id,date.slice(0,7)+'-01']);
  const [row]=await q(update?`UPDATE planos SET (${fields})=(${params}),versao=versao+1 WHERE id=$${values.length+1} RETURNING id`:
    `INSERT INTO planos(${fields}) VALUES(${params}) RETURNING id`,update?[...values,b.id]:values);
  if(future){
    await q(`UPDATE previsoes_competencias SET plano_id=$3 WHERE grupo_id=$1 AND plano_id=$2 AND competencia>=$4
      AND fechamento IS NULL RETURNING plano_id`,[group,old.id,row.id,date.slice(0,7)+'-01']);
  }
  return forecast?{...row,anterior:old??null,novo:{...options,valor:decimal(valor),historico:hist,data:date}}:row;
}

const planosSql=`WITH consumo AS (
 SELECT r.categoria_id,date_trunc('month',d.competencia) mes,d.previsto,
   round(r.valor*sum(p.valor-p.cancelado)/d.valor,2) valor
 FROM lancamentos_financeiros d JOIN lancamentos_rateios r ON r.documento_id=d.id
 JOIN parcelas p ON p.documento_id=d.id
 WHERE d.grupo_id=$1 AND d.natureza='Despesa'
 GROUP BY d.id,r.categoria_id,r.valor
 UNION ALL
 SELECT categoria_id,competencia,false,valor FROM faturas_consumo_consolidado WHERE grupo_id=$1
 UNION ALL
 SELECT categoria_id,competencia,false,valor FROM faturas_consumo_ajustes WHERE grupo_id=$1
)
SELECT p.*,p.data::text AS data,a.nome conta,c.nome categoria,d.descricao documento,
 coalesce(s.realizado,0) realizado,coalesce(s.compromisso,0) compromisso,
 CASE WHEN p.historico=0 THEN p.valor ELSE round(s.passado/nullif(p.historico,0),2) END estimativa,
 greatest(1,1+12*(extract(year from p.data)-extract(year from ${hoje}))+extract(month from p.data)-extract(month from ${hoje}))::int aportes
 FROM planos p LEFT JOIN contas_financeiras a ON a.id=p.conta_id LEFT JOIN categorias c ON c.id=p.categoria_id
 LEFT JOIN lancamentos_financeiros d ON d.id=p.documento_id
 LEFT JOIN LATERAL (
   SELECT sum(valor) FILTER(WHERE mes=date_trunc('month',p.data) AND NOT previsto) realizado,
    sum(valor) FILTER(WHERE mes=date_trunc('month',p.data) AND previsto) compromisso,
    sum(valor) FILTER(WHERE mes<date_trunc('month',p.data) AND NOT previsto AND valor>0) passado
   FROM consumo WHERE categoria_id=p.categoria_id AND mes>=date_trunc('month',p.data)-make_interval(months=>p.historico)
 ) s ON true WHERE p.grupo_id=$1`;
const ordemPlanos=' ORDER BY p.data,p.id';

export async function listarOrcamentos({q,user,req}){
  await exigirPermissao(q,user,'consultar');
  await bloquearManutencao(q,user.grupo_id,{leitura:true});
  const params=[user.grupo_id];
  const competencia=condicaoCompetencia('p.data',params,lerCompetencia(req.query));
  const rows=await q(planosSql+" AND p.tipo='orcamento'"+competencia+ordemPlanos,params);
  return rows.map(row=>calcularPlano(row,100));
}

export function calcularPlano(p,cenario){
  const valor=centavos(p.valor),res=centavos(p.reservado);
  if(p.tipo==='provisao'){
    const n=BigInt(p.aportes);
    return {...p,aporte:decimal((valor-res+n-1n)/n),status:p.documento_id?'Vinculada':res===valor?'Reservada':'Em formação'};
  }
  const gasto=centavos(p.realizado)+centavos(p.compromisso);
  if(p.tipo==='orcamento'){
    const status=gasto>valor?'Excedido':gasto*100n>=valor*BigInt(p.critico)?'Crítico':
      gasto*100n>valor*BigInt(p.normal)?'Atenção':'Normal';
    return {...p,status,disponivel:decimal(valor-gasto)};
  }
  if(p.estimativa==null)return {...p,status:'Sem histórico',complemento:'0.00'};
  const estimativa=(centavos(p.estimativa)*BigInt(cenario)+50n)/100n;
  return {...p,estimativa:decimal(estimativa),complemento:decimal(estimativa>gasto?estimativa-gasto:0n),
    status:estimativa>gasto?'Projetada':'Coberta'};
}

export function serie(contas,eventos,planos,inicio,fim,detalhar=false){
  const states=new Map(contas.map(a=>[a.id,{...a,saldo:centavos(a.saldo,true),res:0n}]));
  const dias=new Map();
  for(const e of eventos){
    const data=e.data<inicio?inicio:e.data;
    if(!dias.has(data))dias.set(data,[]);
    dias.get(data).push(e);
  }
  for(const p of planos.filter(p=>['provisao','meta'].includes(p.tipo))){
    const a=states.get(p.conta_id);
    if(a)a.res+=centavos(p.reservado);
  }
  const rows=[];
  for(let date=new Date(inicio);date.toISOString().slice(0,10)<=fim;date.setUTCDate(date.getUTCDate()+1)){
    const data=date.toISOString().slice(0,10),items=dias.get(data)||[];
    let entradas=0n,saidas=0n,saldo=0n,reserva=0n,imediato=0n,beneficios=0n;
    for(const e of items){
      const a=states.get(e.conta_id),v=centavos(e.valor,true,20);
      if(!a)continue;
      a.saldo+=v;
      if(e.liberar)a.res-=centavos(e.liberar);
      if(!a.beneficio){if(v>0n)entradas+=v;else saidas-=v;}
    }
    const alertas=[],posicoes={};
    for(const a of states.values()){
      if(a.beneficio){beneficios+=a.saldo;continue;}
      saldo+=a.saldo;
      if(a.imediata)imediato+=a.saldo;
      reserva+=a.res;
      if(detalhar)posicoes[a.id]=decimal(a.saldo-a.res);
      if(a.id!=null&&a.saldo-a.res<centavos(a.minimo))alertas.push(a.nome);
    }
    rows.push({id:data,data,...(detalhar?{posicoes}:{}),entradas:decimal(entradas),saidas:decimal(saidas),saldo:decimal(saldo),
      imediato:decimal(imediato),beneficios:decimal(beneficios),reserva:decimal(reserva),livre:decimal(saldo-reserva),
      alertas:alertas.join(', '),origens:items.map(i=>i.descricao).join(' · ')});
  }
  return rows;
}

export async function planejamento({q,user,req},horizonte,obrigacoes){
  await exigirPermissao(q,user,'consultar');
  const group=user.grupo_id,{conta,cenario='100'}=req.query;
  const periodoCalendario=lerCompetencia(req.query);
  if(!['90','100','110'].includes(cenario))reject(400,'Cenário inválido.');
  await bloquearManutencao(q,group,{leitura:true});
  const [{inicio,fim:janela}]=await q(`SELECT ${hoje}::text inicio,(date_trunc('month',${hoje})+make_interval(months=>$1)-interval '1 day')::date::text fim`,[Math.min(12,Number(process.env.RECORRENCIAS_JANELA_MESES||12))]);
  const fim=horizonte||janela;
  const contas=await q(`SELECT a.id,a.nome,a.ativo,a.minimo,a.imediata,t.beneficio,coalesce(sum(m.valor),0) saldo
    FROM contas_financeiras a JOIN tipos_conta t ON t.id=a.tipo_id
    LEFT JOIN movimentacoes_conta m ON m.conta_id=a.id AND m.data_efetiva<=$2
    WHERE a.grupo_id=$1 AND a.projetar GROUP BY a.id,t.beneficio ORDER BY a.nome`,[group,inicio]);
  if(conta&&!contas.some(a=>a.id===conta))reject(400,'Conta indisponível.');
  const planos=(await q(planosSql+" AND p.tipo<>'previsao'"+ordemPlanos,[group])).map(p=>calcularPlano(p,cenario));
  planos.push(...await q("SELECT id,tipo,descricao,data::text,valor,reservado,conta_id FROM objetivos WHERE grupo_id=$1 AND tipo='meta' AND NOT encerrado ORDER BY id",[group]));
  const transferenciasSql=`SELECT 'trans-'||x.id||'-'||l.conta,x.data::text,l.conta,NULL,'Transferência agendada','Transferência',l.valor,x.data::text competencia
    FROM transferencias x CROSS JOIN LATERAL (VALUES(x.origem,-x.valor),(x.destino,x.valor)) l(conta,valor)
    WHERE x.grupo_id=$1 AND x.situacao='Agendada' ORDER BY 2,1`;
  const eventos=obrigacoes?[...await obrigacoes({contas,inicio,fim}),...await q(transferenciasSql,[group])]
    .sort((a,b)=>a.data.localeCompare(b.data)||a.id.localeCompare(b.id)):
    await q(`SELECT t.id,t.vencimento::text data,t.conta_id,t.documento_id,
    coalesce(d.descricao,(CASE WHEN pr.valor IS NULL THEN 'Fatura · ' ELSE 'Previsão de fatura · ' END)||c.nome) descricao,t.natureza,
    CASE WHEN t.natureza='Receita' THEN t.saldo ELSE -t.saldo-coalesce(pr.valor,0) END valor,
    CASE WHEN t.fatura_id IS NOT NULL THEN date_trunc('month',t.vencimento)::date::text ELSE d.competencia::text END competencia
    FROM titulos_financeiros_posicao t LEFT JOIN lancamentos_financeiros d ON d.id=t.documento_id
    LEFT JOIN cartoes_credito c ON c.id=t.cartao_id
    LEFT JOIN faturas_projecao_incremento pr ON pr.fatura_id=t.fatura_id
    WHERE t.grupo_id=$1 AND NOT t.cancelado AND t.saldo>0
    UNION ALL SELECT 'fatura-'||pr.fatura_id,pr.vencimento::text,pr.conta_id,NULL,'Previsão de fatura · '||c.nome,'Previsão',-pr.valor,
      date_trunc('month',pr.vencimento)::date::text
    FROM faturas_projecao_incremento pr JOIN faturas_cartao f ON f.id=pr.fatura_id JOIN cartoes_credito c ON c.id=f.cartao_id
    WHERE pr.grupo_id=$1 AND NOT EXISTS(
      SELECT 1 FROM titulos_financeiros_posicao t WHERE t.fatura_id=pr.fatura_id AND t.saldo>0 AND NOT t.cancelado
    )
    UNION ALL ${transferenciasSql}`,[group]);
  const forecast=await calcularPrevisoes({q,group,inicio,fim,cenario,sugerir:req.query.previsoes==='1',
    virtuais:eventos.flatMap(e=>e.consumo_virtual??[])});
  if(req.query.previsoes==='1'){
    const month=inicio.slice(0,7);
    const de=periodoCalendario.de??mes(month,-12)+'-01';
    const last=periodoCalendario.ate??(periodoCalendario.antes?new Date(Date.parse(periodoCalendario.antes)-86400000)
      .toISOString().slice(0,10):fim);
    if(de<month+'-01'||last>fim){
      const end=last<de?dataDoMes(de.slice(0,7),31):last;
      if(Date.parse(end)-Date.parse(de)>1100*86400000)reject(400,'Selecione um período de até três anos para as previsões.');
      const requested=await calcularPrevisoes({q,group,inicio,de,fim:end,cenario,virtuais:eventos.flatMap(e=>e.consumo_virtual??[])});
      const included=new Set(forecast.planos.map(row=>row.id));
      forecast.planos.push(...requested.planos.filter(row=>!included.has(row.id)));
      const known=new Set(forecast.faturas_incompletas.map(row=>row.fatura_id));
      forecast.faturas_incompletas.push(...requested.faturas_incompletas.filter(row=>!known.has(row.fatura_id)));
    }
  }
  planos.push(...forecast.planos);
  eventos.push(...forecast.eventos);
  const documentos=new Map();
  for(const e of eventos)if(e.documento_id&&e.natureza==='Despesa'&&!documentos.has(e.documento_id))documentos.set(e.documento_id,e);
  for(const p of planos){
    if(p.tipo==='previsao')continue;
    if(p.documento_id){
      const event=documentos.get(p.documento_id);
      if(event){
        if(event.conta_id!==p.conta_id){
          p.status='Revisar conta';
          p.reservado='0.00';
          continue;
        }
        let restante=centavos(p.reservado);
        for(const item of eventos.filter(e=>e.documento_id===p.documento_id)){
          const saldo=-centavos(item.valor,true);
          const liberar=saldo<restante?saldo:restante;
          item.liberar=decimal(liberar);
          restante-=liberar;
        }
        p.reservado=decimal(centavos(p.reservado)-restante);
      }
      else {p.reservado='0.00';p.status='Encerrada';}
    }else if(p.tipo==='provisao'||centavos(p.complemento||'0')>0n){
      eventos.push({id:'plano-'+p.id,data:p.data,conta_id:p.conta_id,descricao:p.descricao,natureza:p.tipo==='provisao'?'Provisão':'Previsão',
        valor:'-'+(p.complemento||p.valor),liberar:p.reservado});
    }
  }
  const selecionadas=contas.filter(a=>!conta||a.id===conta);
  if(!conta)selecionadas.push({id:null,nome:'Sem conta definida',saldo:'0',minimo:'0',imediata:false});
  const mapa=new Map(selecionadas.map(a=>[a.id,a.nome]));
  const agenda=eventos.filter(e=>mapa.has(e.conta_id)&&e.data<=fim).map(e=>({...e,competencia:e.competencia??e.data,conta:mapa.get(e.conta_id),
    status:e.previsao_id?'Prevista':e.data<inicio?'Em atraso':e.data===inicio?'Hoje':'Agendado'})).sort((a,b)=>a.data.localeCompare(b.data));
  // O recorte de competência só altera os registros da agenda. O fluxo continua acumulando por vencimento.
  const {de,ate,antes}=periodoCalendario;
  const calendario=agenda.filter(({competencia})=>(!de||competencia>=de)&&(!ate||competencia<=ate)&&
    (!antes||antes==='10000-01-01'||competencia<antes));
  return {inicio,fim,janela,contas,planos,regras_previsao:forecast.regras,faturas_incompletas:forecast.faturas_incompletas,
    recorrencias_variaveis:forecast.recorrencias_variaveis??[],
    calendario,calendario_competencia:true,documentos:[...documentos.values()].map(e=>({id:e.documento_id,nome:e.descricao+' · '+e.data,conta_id:e.conta_id})),
    fluxo:serie(selecionadas,agenda,planos,inicio,fim)};
}



