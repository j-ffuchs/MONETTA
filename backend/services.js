import {randomBytes,createHash} from 'node:crypto';
import argon2 from 'argon2';
export const roles=['Administrador','Financeiro','Consulta'];
export const digest=value=>createHash('sha256').update(value).digest('hex');
export function reject(status,message){throw Object.assign(new Error(message),{status});}
export async function exigirPermissao(q,user,permissao){
  const [allowed]=await q('SELECT 1 FROM perfis_permissoes WHERE perfil=$1 AND permissao=$2',[user.perfil,permissao]);
  if(!allowed) reject(403,'Permissão insuficiente.');
}
export async function bloquearManutencao(q,grupo,{leitura=false}={}){
  await q('SELECT pg_advisory_xact_lock'+(leitura?'_shared':'')+'($1::bigint)',[grupo]);
}
export function clean(value,max=100){
  if(typeof value!=='string'||!value.trim()||value.trim().length>max) reject(400,'Texto inválido.');
  return value.trim();
}
export function password(value){
  if(typeof value!=='string'||value.length<12||value.length>256) reject(400,'Use uma senha de 12 a 256 caracteres.');
  return value;
}
export async function audit(q,u,action,target=null,details=null){
  await q('INSERT INTO auditoria(usuario_id,grupo_id,operacao,alvo,detalhes) VALUES($1,$2,$3,$4,$5) RETURNING id',[u.id,u.grupo_id,action,target,details&&JSON.stringify(details)]);
}
export async function session(q,user){
  const raw=randomBytes(32).toString('hex');
  await q("INSERT INTO sessoes VALUES($1,$2,$3,now()+interval '8 hours') RETURNING digest",[digest(raw),user.id,user.grupo_id]);
  return raw;
}
export async function createMember(q,u,body){
  const login=clean(body.login,64).toUpperCase(), nome=clean(body.nome), perfil=body.perfil;
  if(!roles.includes(perfil)) reject(400,'Perfil inválido.');
  const hash=await argon2.hash(password(body.senha));
  const [member]=await q('INSERT INTO usuarios(login,nome,hash) VALUES($1,$2,$3) RETURNING id',[login,nome,hash]);
  await q('INSERT INTO usuarios_grupos VALUES($1,$2,$3,true) RETURNING perfil',[member.id,u.grupo_id,perfil]);
  await audit(q,u,'criar_membro',member.id,{perfil});
}
export async function changeMember(q,u,id,body){
  if(!/^\d{1,18}$/.test(id)||!roles.includes(body.perfil)||typeof body.ativo!=='boolean') reject(400,'Alteração inválida.');
  if(id===u.id) reject(409,'Peça a outro administrador para alterar seu acesso.');
  const [previous]=await q('SELECT perfil,ativo FROM usuarios_grupos WHERE usuario_id=$1 AND grupo_id=$2 FOR UPDATE',[id,u.grupo_id]);
  if(!previous) reject(404,'Membro não encontrado.');
  await q('UPDATE usuarios_grupos SET perfil=$3,ativo=$4 WHERE usuario_id=$1 AND grupo_id=$2 RETURNING perfil',[id,u.grupo_id,body.perfil,body.ativo]);
  if(!body.ativo) await q('DELETE FROM sessoes WHERE usuario_id=$1 AND grupo_id=$2 RETURNING digest',[id,u.grupo_id]);
  await audit(q,u,'alterar_membro',id,{antes:previous,depois:{perfil:body.perfil,ativo:body.ativo}});
}
