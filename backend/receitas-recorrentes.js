import {dataDoMes,mes} from './ciclos.js';
import {audit,bloquearManutencao,clean,exigirPermissao,reject} from './services.js';
import {centavos,decimal,dia} from './valores.js';

export const receitaFields=['natureza_receita','tipo_calculo','regra_data','dia_vencimento','deslocamento','ajuste_data',
  'sabado_pagamento','descontar_feriados','descontar_folgas','uf','municipio'];

function escolha(valor,opcoes,mensagem){
  if(!opcoes.includes(valor)) reject(400,mensagem);
  return valor;
}

function localidade(uf,municipio){
  const estado=uf?clean(uf,2).toUpperCase():null;
  if(estado&&!/^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/.test(estado)) reject(400,'Informe uma UF brasileira válida.');
  if(municipio&&!estado) reject(400,'Informe a UF do município.');
  return {uf:estado,municipio:municipio?clean(municipio,100).normalize('NFC').toLocaleLowerCase('pt-BR'):null};
}

export async function validarReceita(ctx,b,find){
  const payment=await find('tipos_pagamento',b.pagamento_id,'pagamento_id');
  const account=await find('contas_financeiras',b.conta_id,'conta_id');
  const natureza=escolha(b.natureza_receita,['Financeira','Benefício'],'Selecione a natureza da receita.');
  if(payment.exige_cartao) reject(400,'A forma de recebimento deve creditar uma conta financeira.');
  if(await contaBeneficio(ctx,account)!==(natureza==='Benefício')) reject(400,'Selecione uma conta compatível com a natureza da receita.');
  const tipo=escolha(b.tipo_calculo,['Fixo','Dia útil','Estimado'],'Selecione o tipo de cálculo.');
  const regra=escolha(b.regra_data,['fixo','primeiro_util','dia_util','ultimo_util','ultimo_dia'],'Selecione a regra de recebimento.');
  const day=['fixo','dia_util'].includes(regra)?b.dia_vencimento:null;
  if(day!==null&&(!Number.isInteger(day)||day<1||day>(regra==='fixo'?31:27))) reject(400,'Informe um dia válido para a regra de recebimento.');
  if(['fixo','dia_util'].includes(regra)&&day===null) reject(400,'Informe o dia de recebimento.');
  const deslocamento=escolha(b.deslocamento??0,[-1,0,1],'Mês de recebimento inválido.');
  const ajuste=regra==='fixo'?escolha(b.ajuste_data??'manter',['manter','antecipar','postergar'],'Ajuste de data inválido.'):'manter';
  for(const key of ['sabado_pagamento','descontar_feriados','descontar_folgas']){
    if(b[key]!==undefined&&typeof b[key]!=='boolean') reject(400,'Configuração de dias úteis inválida.');
  }
  return {pagamento_id:payment.id,conta_id:account.id,natureza_receita:natureza,tipo_calculo:tipo,regra_data:regra,
    dia_vencimento:day,deslocamento,ajuste_data:ajuste,sabado_pagamento:b.sabado_pagamento===true,
    descontar_feriados:b.descontar_feriados!==false,descontar_folgas:b.descontar_folgas!==false,...localidade(b.uf,b.municipio)};
}

export async function contaBeneficio(ctx,account){
  const [kind]=await ctx.q('SELECT beneficio FROM tipos_conta WHERE grupo_id=$1 AND id=$2',[ctx.group,account.tipo_id]);
  return kind.beneficio;
}

function diasNoMes(slot){
  return Array.from({length:Number(dataDoMes(slot,31).slice(-2))},(_,i)=>dataDoMes(slot,i+1));
}

const semana=data=>new Date(data+'T00:00:00Z').getUTCDay();
const diaUtil=(data,sabado=false)=>semana(data)!==0&&(sabado||semana(data)!==6);

function diaVizinho(data,direction){
  const date=new Date(data+'T00:00:00Z');
  date.setUTCDate(date.getUTCDate()+direction);
  return dia(date.toISOString().slice(0,10));
}

function calendarioAplicavel(regra,calendario){
  const entradas=new Map();
  for(const e of calendario){
    if(e.uf&&(e.uf!==regra.uf||(e.municipio&&e.municipio!==regra.municipio))) continue;
    if(!entradas.has(e.data)) entradas.set(e.data,[]);
    entradas.get(e.data).push({data:e.data,descricao:e.descricao,tipo:e.tipo});
  }
  return entradas;
}

function calcularData(regra,competencia,entradas){
  const bloqueado=data=>(entradas.get(data)?.length??0)>0;
  const mesRecebimento=mes(competencia,regra.deslocamento);
  let vencimento;
  if(regra.regra_data==='fixo'){
    vencimento=dataDoMes(mesRecebimento,regra.dia_vencimento);
    const direction=regra.ajuste_data==='antecipar'?-1:1;
    if(regra.ajuste_data!=='manter'){
      while(!diaUtil(vencimento,regra.sabado_pagamento)||bloqueado(vencimento)) vencimento=diaVizinho(vencimento,direction);
    }
  }else if(regra.regra_data==='ultimo_dia'){
    vencimento=dataDoMes(mesRecebimento,31);
  }else{
    const uteis=diasNoMes(mesRecebimento).filter(data=>diaUtil(data,regra.sabado_pagamento)&&!bloqueado(data));
    vencimento=regra.regra_data==='ultimo_util'?uteis.at(-1):uteis[regra.regra_data==='dia_util'?regra.dia_vencimento-1:0];
    if(!vencimento) reject(400,'O calendário não tem o dia útil solicitado em '+mesRecebimento+'.');
  }
  return vencimento;
}

function contarDias(regra,competencia,entradas){
  const datas=diasNoMes(competencia),uteis=datas.filter(data=>diaUtil(data));
  const feriados=[],folgas=[];
  for(const data of uteis){
    const entries=entradas.get(data)??[];
    const feriado=regra.descontar_feriados&&entries.find(e=>e.tipo!=='Não trabalhado');
    const folga=regra.descontar_folgas&&entries.find(e=>e.tipo==='Não trabalhado');
    if(feriado) feriados.push(feriado);
    else if(folga) folgas.push(folga);
  }
  return {competencia,dias_mes:datas.length,finais_de_semana:datas.length-uteis.length,
    feriados,folgas,dias_automaticos:uteis.length-feriados.length-folgas.length};
}

function memoriaComValor(regra,dias){
  const considerados=regra.dias_manuais??dias.dias_automaticos;
  if(considerados>dias.dias_mes) reject(400,'Os dias considerados excedem os dias da competência.');
  const valor=decimal(centavos(regra.valor)*BigInt(considerados));
  centavos(valor);
  return {...dias,dias_manuais:regra.dias_manuais??null,dias_considerados:considerados,
    valor_unitario:regra.valor,valor_previsto:valor};
}

export function calcularReceita(regra,competencia,calendario,{vencimento,dias}={}){
  const entradas=calendarioAplicavel(regra,calendario);
  const data=vencimento??calcularData(regra,competencia,entradas);
  const memoria=regra.tipo_calculo==='Dia útil'?memoriaComValor(regra,dias??contarDias(regra,competencia,entradas)):null;
  return {vencimento:data,valor:memoria?.valor_previsto??regra.valor,memoria};
}

const camposData=['regra_data','dia_vencimento','deslocamento','ajuste_data','sabado_pagamento','uf','municipio'];
const camposContagem=['descontar_feriados','descontar_folgas','uf','municipio'];

export function planejadorReceita(ctx,configOf){
  let calendar;
  return async (regra,competencia,row={})=>{
    const config=configOf(regra);
    const snapshot={...config,dias_manuais:regra.dias_manuais??null};
    const changed=fields=>regra.recalcular||!row.regra||fields.some(key=>snapshot[key]!==row.regra[key]);
    const recalcularData=changed(camposData);
    const porDia=config.tipo_calculo==='Dia útil';
    const recontarDias=porDia&&(!row.memoria||changed(camposContagem));
    if(recalcularData||recontarDias) calendar??=await listarCalendario(ctx);
    const {vencimento,memoria,valor}=calcularReceita(snapshot,competencia,recalcularData||recontarDias?calendar:[],{
      vencimento:recalcularData?undefined:row.vencimento,dias:recontarDias?undefined:row.memoria,
    });
    return {...config,competencia,ocorrencia:vencimento,valor,regra:snapshot,memoria,parte:{numero:1,valor,vencimento}};
  };
}

function listarCalendario(ctx){
  return ctx.q('SELECT id,data::text,descricao,tipo,uf,municipio,versao FROM calendario_receitas WHERE grupo_id=$1 ORDER BY data,tipo,id',[ctx.group]);
}

export function rotasCalendario(api,handle){
  const root='/financeiro/receitas-recorrentes/calendario';
  api.get(root,handle(async ({q,user})=>{
    await exigirPermissao(q,user,'consultar');
    return listarCalendario({q,group:user.grupo_id});
  }));
  for(const method of ['post','put','delete']){
    api[method](root+(method==='post'?'':'/:id'),handle(async ({q,user,req})=>{
      await exigirPermissao(q,user,'movimentar');
      const group=user.grupo_id,b=req.body??{},id=req.params.id;
      await bloquearManutencao(q,group);
      let before;
      if(id){
        if(!/^[1-9]\d{0,17}$/.test(id)) reject(400,'Identificador inválido.');
        [before]=await q('SELECT *,data::text FROM calendario_receitas WHERE grupo_id=$1 AND id=$2',[group,id]);
        if(!before) reject(404,'Data não encontrada no calendário.');
        if(b.versao!==before.versao) reject(409,'O calendário foi atualizado. Reabra o registro.');
      }
      if(method==='delete'){
        await q('DELETE FROM calendario_receitas WHERE grupo_id=$1 AND id=$2 RETURNING id',[group,id]);
        await audit(q,user,'calendario_receita_excluir',id,{antes:before});
        return {id};
      }
      const tipo=escolha(b.tipo,['Nacional','Estadual','Municipal','Não trabalhado'],'Selecione o tipo de data.');
      const regional=['Estadual','Municipal'].includes(tipo);
      const {uf,municipio}=localidade(regional?b.uf:null,tipo==='Municipal'?b.municipio:null);
      if((regional&&!uf)||(tipo==='Municipal'&&!municipio)) reject(400,'Informe a localização do feriado.');
      const bind=[group,dia(b.data),clean(b.descricao,140),tipo,uf,municipio];
      const duplicates=await q(`SELECT id FROM calendario_receitas WHERE grupo_id=$1 AND data=$2 AND tipo=$4
        AND uf IS NOT DISTINCT FROM $5 AND municipio IS NOT DISTINCT FROM $6 AND id IS DISTINCT FROM $7::bigint
        AND $3::text IS NOT NULL`,[...bind,id??null]);
      if(duplicates.length) reject(409,'Esta data já existe para o tipo e a localização informados.');
      const [result]=id?await q(`UPDATE calendario_receitas SET data=$2,descricao=$3,tipo=$4,uf=$5,municipio=$6,versao=versao+1
        WHERE grupo_id=$1 AND id=$7 RETURNING id,data::text,descricao,tipo,uf,municipio,versao`,[...bind,id]):
        await q(`INSERT INTO calendario_receitas(grupo_id,data,descricao,tipo,uf,municipio)
          VALUES($1,$2,$3,$4,$5,$6) RETURNING id,data::text,descricao,tipo,uf,municipio,versao`,bind);
      await audit(q,user,'calendario_receita_'+(id?'alterar':'incluir'),result.id,{antes:before,depois:result});
      return result;
    }));
  }
}
