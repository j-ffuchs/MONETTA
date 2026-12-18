import pg from 'pg';
import argon2 from 'argon2';
import { readFile, readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { database, repository } from './config.js';

export async function setup(name) {
  if (!['Monetta', 'MONETTA', 'Monetta_test'].includes(name)) throw Error('Nome de base inválido');
  const client = new pg.Client({ database: 'postgres' });
  await client.connect();
  try {
    await client.query("SELECT pg_advisory_lock(762913)");
    const found = await client.query('SELECT 1 FROM pg_database WHERE datname=$1',[name]);
    if (!found.rowCount) await client.query('CREATE DATABASE "' + name + '"');
  } finally { await client.end(); }
  const db = database(name);
  try {
    await db.transaction(async tx => {
      const q = repository(db,tx);
      const roles = ['Administrador','Financeiro','Consulta'];
      await q('SELECT pg_advisory_xact_lock(762913)');
      await db.query('CREATE TABLE IF NOT EXISTS migrations (nome text PRIMARY KEY, aplicada_em timestamptz DEFAULT now())',{transaction:tx});
      const dir = new URL('./migrations/',import.meta.url);
      for (const file of (await readdir(dir)).sort()) {
        if (!(await q('SELECT nome FROM migrations WHERE nome=$1',[file])).length) {
          await db.query(await readFile(new URL(file,dir),'utf8'),{transaction:tx});
          await q('INSERT INTO migrations(nome) VALUES ($1) RETURNING nome',[file]);
        }
        // A migration 008 atribui uma permissão ao perfil Administrador.
        if (file === '001-fundacao.sql') {
          for (const role of roles) {
            await q('INSERT INTO perfis VALUES ($1) ON CONFLICT DO NOTHING RETURNING nome',[role]);
          }
        }
      }
      for (const role of roles) {
        const permissions = ['consultar'];
        if (role !== 'Consulta') permissions.push('movimentar');
        if (role === 'Administrador') permissions.push('gerir_membros');
        for (const perm of permissions) {
          await q('INSERT INTO permissoes VALUES ($1) ON CONFLICT DO NOTHING RETURNING nome',[perm]);
          await q('INSERT INTO perfis_permissoes VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING perfil',[role,perm]);
        }
      }
      if ((await q("SELECT id FROM usuarios WHERE login='ADMIN'")).length) return;
      const password = process.env.ADMIN_PASSWORD;
      if (!password || password.length < 12) throw Error('Configure ADMIN_PASSWORD com pelo menos 12 caracteres');
      const hash = await argon2.hash(password);
      const [user] = await q("INSERT INTO usuarios(login,nome,hash) VALUES ('ADMIN','Administrador',$1) RETURNING id",[hash]);
      const [group] = await q("INSERT INTO grupos_financeiros(nome) VALUES ('Minha família') RETURNING id");
      await q("INSERT INTO usuarios_grupos VALUES ($1,$2,'Administrador',true) RETURNING perfil",[user.id,group.id]);
      await q("INSERT INTO auditoria(usuario_id,grupo_id,operacao) VALUES ($1,$2,'fundacao') RETURNING id",[user.id,group.id]);
    });
  } finally { await db.close(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await setup(process.env.PGDATABASE);
  console.log('Banco, migrations e seed verificados.');
}
