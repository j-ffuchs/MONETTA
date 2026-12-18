import {gerarAvisos} from './avisos.js';
import express from 'express';
import {catalogRoutes} from './cadastros.js';
import {financialRoutes,processarRecorrencias} from './financeiro.js';
import cookieParser from 'cookie-parser';
import {rateLimit} from 'express-rate-limit';
import argon2 from 'argon2';
import {pathToFileURL} from 'node:url';
import {database,repository} from './config.js';
import {audit,changeMember,clean,createMember,digest,exigirPermissao,password,reject,session} from './services.js';

const cookie='monetta_sid';
const options={httpOnly:true,sameSite:'strict',secure:process.env.NODE_ENV==='production',path:'/'};
const publicUser='u.id,u.login,u.nome,u.tema,u.trocar_senha,g.grupo_id,g.perfil,f.nome AS familia';
const joins=' FROM usuarios u JOIN usuarios_grupos g ON g.usuario_id=u.id JOIN grupos_financeiros f ON f.id=g.grupo_id ';
export function appFor(db){
  const app=express(), api=express.Router();
  app.disable('x-powered-by');
  const json=express.json({limit:'16kb'}),lote=express.json({limit:'32kb'}),comAnexo=express.json({limit:'2900kb'});
  app.use((req,res,next)=>{
    const parse=req.method!=='POST'?json:['/api/v1/financeiro/incluir_anexo_fatura','/api/v1/financeiro/pagar_fatura'].includes(req.path)?comAnexo:
      req.path==='/api/v1/financeiro/liquidar_lote'?lote:json;
    parse(req,res,next);
  },cookieParser());
  app.use('/api/v1',api);
  api.use((req,res,next)=>{
    res.set('Cache-Control','no-store');
    if(!['HEAD','GET'].includes(req.method)&&req.headers.origin!==process.env.WEB_ORIGIN) return res.status(403).json({message:'Origem inválida.'});
    next();
  });
  // Envia a resposta somente após a confirmação da transação.
  const handle=(fn,{guest=false,first=false,admin=false,exclusao=false}={})=>async(req,res)=>{
    let token,clear=false;
    const data=await db.transaction(async tx=>{
      const q=repository(db,tx);
      let user;
      if(!guest){
        const [row]=await q('SELECT '+publicUser+joins+'JOIN sessoes s ON s.usuario_id=u.id AND s.grupo_id=g.grupo_id WHERE s.digest=$1 AND s.expira_em>now() AND u.ativo AND g.ativo FOR UPDATE OF u,g,s',[digest(req.cookies[cookie]||'')]);
        if(!row) reject(401,'Sessão encerrada. Entre novamente.');
        user=row;
        const scope=req.get('X-Monetta-Operation-Scope');
        if(scope&&scope!==user.id+':'+user.grupo_id)reject(412,'O usuário ou a família mudou. Confira a operação na família de origem.');
        if(!first&&user.trocar_senha) reject(403,'Altere a senha inicial.');
        if(admin) await exigirPermissao(q,user,'gerir_membros');
        if(exclusao){
          if(user.perfil!=='Administrador') reject(403,'Permissão insuficiente.');
          await exigirPermissao(q,user,'excluir_definitivamente');
        }
        if(!['HEAD','GET'].includes(req.method)) await q("SELECT set_config('monetta.usuario', $1, true)",[user.id]);
      }
      return fn({req,user,q,token:value=>{token=value;},clear:()=>{clear=true;}});
    });
    if(token) res.cookie(cookie,token,{...options,maxAge:8*3600000});
    if(clear) res.clearCookie(cookie,options);
    res.json(data??{ok:true});
  };
  api.post('/login',rateLimit({windowMs:900000,limit:25,message:{message:'Muitas tentativas. Aguarde 15 minutos.'}}),handle(async({req,q,token})=>{
    const login=clean(req.body.login,64).toUpperCase(),pass=req.body.senha;
    const [user]=await q('SELECT '+publicUser+',u.hash'+joins+'WHERE u.login=$1 AND u.ativo AND g.ativo ORDER BY g.grupo_id LIMIT 1 FOR UPDATE OF u',[login]);
    if(typeof pass!=='string'||pass.length>256||!user||!await argon2.verify(user.hash,pass)) reject(401,'Login ou senha inválidos.');
    delete user.hash;
    token(await session(q,user)); await audit(q,user,'login'); return user;
  },{guest:true}));
  api.get('/me',handle(({user})=>user,{first:true}));
  api.post('/logout',handle(async({q,user,req,clear})=>{
    await q('DELETE FROM sessoes WHERE digest=$1 RETURNING usuario_id',[digest(req.cookies[cookie])]); await audit(q,user,'logout'); clear();
  },{first:true}));
  api.post('/senha',handle(async({q,user,req,token})=>{
    const nova=password(req.body.nova);
    const [row]=await q('SELECT hash FROM usuarios WHERE id=$1',[user.id]);
    if(typeof req.body.atual!=='string'||!await argon2.verify(row.hash,req.body.atual)) reject(400,'Senha atual incorreta.');
    if(req.body.atual===nova) reject(400,'Escolha uma senha diferente.');
    await q('UPDATE usuarios SET hash=$1,trocar_senha=false WHERE id=$2 RETURNING id',[await argon2.hash(nova),user.id]);
    await q('DELETE FROM sessoes WHERE usuario_id=$1 RETURNING usuario_id',[user.id]);
    token(await session(q,user));await audit(q,user,'alterar_senha');
  },{first:true}));
  api.put('/tema',handle(async({q,user,req})=>{
    if(!['light','dark'].includes(req.body.tema)) reject(400,'Tema inválido.');
    await q('UPDATE usuarios SET tema=$1 WHERE id=$2 RETURNING id',[req.body.tema,user.id]);
  }));
  api.get('/grupos',handle(({q,user})=>q('SELECT f.id,f.nome FROM grupos_financeiros f JOIN usuarios_grupos g ON g.grupo_id=f.id WHERE g.usuario_id=$1 AND g.ativo ORDER BY f.id',[user.id])));
  api.put('/grupo',handle(async({q,user,req,token})=>{
    const [row]=await q('SELECT grupo_id FROM usuarios_grupos WHERE usuario_id=$1 AND grupo_id=$2 AND ativo',[user.id,clean(req.body.id,18)]);
    if(!row) reject(403,'Família indisponível.');
    await q('DELETE FROM sessoes WHERE digest=$1 RETURNING usuario_id',[digest(req.cookies[cookie])]);
    token(await session(q,{...user,...row}));await audit(q,{...user,...row},'selecionar_grupo');
  }));
  api.get('/membros',handle(({q,user})=>q('SELECT u.id,u.login,u.nome,g.perfil,g.ativo'+joins+'WHERE g.grupo_id=$1 ORDER BY u.nome,u.id',[user.grupo_id]),{admin:true}));
  api.post('/membros',handle(({q,user,req})=>createMember(q,user,req.body),{admin:true}));
  api.put('/membros/:id',handle(({q,user,req})=>changeMember(q,user,req.params.id,req.body),{admin:true}));
  catalogRoutes(api,handle);
  financialRoutes(api,handle);
  api.use((req,res)=>res.status(404).json({message:'Recurso não encontrado.'}));
  app.use((err,req,res,next)=>{
    const duplicate=err.original?.code==='23505',faturaPaga=err.original?.code==='P7501';
    const status=duplicate||faturaPaga?409:(err.status||500);
    res.status(status).json({message:duplicate?'Login já utilizado.':faturaPaga?err.original.message:
      status===500?'Falha interna.':err.type==='entity.parse.failed'?'JSON inválido.':err.message,
      ...(status===409&&err.categoriaEquivalente?{categoriaEquivalente:err.categoriaEquivalente}:{})});
  });
  return app;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const db=database();await db.authenticate();
  appFor(db).listen(Number(process.env.PORT||5100),'127.0.0.1',()=>console.log('API Monetta pronta.'));
  let running=false;
  async function generate(){
    if(running) return;
    running=true;
    try{await processarRecorrencias(db);await db.query(gerarAvisos+' ON CONFLICT DO NOTHING');}
    catch(error){console.error('Falha na rotina de despesas recorrentes.',error.message);}
    finally{running=false;}
  }
  void generate();
  setInterval(generate,60*60*1000).unref();
}


