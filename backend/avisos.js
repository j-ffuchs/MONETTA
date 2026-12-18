import {exigirPermissao} from './services.js';
const hoje="(now() AT TIME ZONE 'America/Sao_Paulo')::date";
const fontes=`SELECT u.grupo_id,u.usuario_id,t.id titulo,t.vencimento,
 CASE WHEN t.vencimento<${hoje} THEN 'Vencido' WHEN t.vencimento=${hoje} THEN 'Hoje' ELSE 'A vencer' END etapa,
 coalesce(d.descricao,'Fatura · '||c.nome) descricao,t.saldo valor,t.natureza
 FROM usuarios_grupos u JOIN usuarios s ON s.id=u.usuario_id
 LEFT JOIN preferencias_alertas_financeiros p USING(grupo_id,usuario_id)
 JOIN titulos_financeiros_posicao t ON t.grupo_id=u.grupo_id
 LEFT JOIN lancamentos_financeiros d ON d.id=t.documento_id
 LEFT JOIN cartoes_credito c ON c.id=t.cartao_id
 WHERE u.ativo AND s.ativo AND NOT t.cancelado AND t.saldo>0
 AND t.vencimento<=${hoje}+coalesce(p.antecedencia,3)`;
export const gerarAvisos=`INSERT INTO avisos_programados(grupo_id,usuario_id,titulo,vencimento,etapa)
 SELECT grupo_id,usuario_id,titulo,vencimento,etapa FROM (${fontes}) f`;
const fontesDecision=`SELECT o.grupo_id,p.usuario_id,o.id,
 CASE WHEN o.tipo='desejo' THEN 'Reflexão concluída' ELSE 'Reavaliar compra' END etapa,
 CASE WHEN o.tipo='desejo' THEN ((o.registrado_em AT TIME ZONE 'America/Sao_Paulo')+
   make_interval(days=>coalesce((o.detalhes_decision->>'reflexao')::int,0)))::date
   ELSE (o.fotografia->'datas'->>'melhor')::date END data,
 o.descricao,o.valor
 FROM objetivos o JOIN preferencias_decision p USING(grupo_id)
 WHERE NOT o.encerrado AND o.documento_id IS NULL AND (
  (o.tipo='desejo' AND (p.configuracao->>'alertar_reflexao')::boolean AND
   (o.detalhes_decision->>'reflexao')::int>0 AND now()>=o.registrado_em+
   make_interval(hours=>24*(o.detalhes_decision->>'reflexao')::int) AND coalesce(o.detalhes_decision->>'situacao','Em análise')='Em análise') OR
  (o.tipo='simulacao' AND (p.configuracao->>'alertar_data')::boolean AND o.fotografia->'datas'->>'melhor'>o.fotografia->'premissas'->>'data'))`;
export function rotasAvisos(api,handle){
  api.get('/financeiro/notificacoes',handle(async({q,user})=>{
    await exigirPermissao(q,user,'consultar');
    const bind=[user.grupo_id,user.id];
    await q(gerarAvisos+' WHERE grupo_id=$1 AND usuario_id=$2 ON CONFLICT DO NOTHING RETURNING titulo',bind);
    const titles=await q(`SELECT titulo id,vencimento::text data,etapa status,descricao,valor,natureza,lido
      FROM (${fontes}) f JOIN avisos_programados USING(grupo_id,usuario_id,titulo,vencimento,etapa)
      WHERE grupo_id=$1 AND usuario_id=$2 ORDER BY vencimento,titulo`,bind);
    const decisions=await q(`SELECT 'decision-'||f.id id,f.data::text,f.etapa status,f.descricao,f.valor,
      'Planejamento' natureza,l.objetivo_id IS NOT NULL lido
      FROM (${fontesDecision}) f LEFT JOIN leituras_avisos_decision l ON l.grupo_id=f.grupo_id
      AND l.usuario_id=f.usuario_id AND l.objetivo_id=f.id AND l.etapa=f.etapa AND l.data=f.data
      WHERE f.grupo_id=$1 AND f.usuario_id=$2 AND f.data<=${hoje} ORDER BY f.data,f.id`,bind);
    return [...titles,...decisions];
  }));
  api.put('/financeiro/notificacoes',handle(async({q,user,req})=>{
    await exigirPermissao(q,user,'consultar');
    const {id,data,status}=req.body;
    if(typeof id==='string'&&/^decision-[1-9]\d{0,17}$/.test(id)){
      await q(`INSERT INTO leituras_avisos_decision(grupo_id,usuario_id,objetivo_id,etapa,data)
        SELECT grupo_id,usuario_id,id,etapa,data FROM (${fontesDecision}) f
        WHERE grupo_id=$1 AND usuario_id=$2 AND id=$3 AND data::text=$4 AND etapa=$5 AND data<=${hoje}
        ON CONFLICT DO NOTHING RETURNING objetivo_id`,
        [user.grupo_id,user.id,id.slice(9),data,status]);
      return;
    }
    await q(`UPDATE avisos_programados SET lido=true WHERE grupo_id=$1 AND usuario_id=$2
      AND titulo=$3 AND vencimento::text=$4 AND etapa=$5 RETURNING titulo`,[user.grupo_id,user.id,id,data,status]);
  }));
}
