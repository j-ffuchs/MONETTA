CREATE TABLE usuarios (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 login text UNIQUE NOT NULL CHECK(login = upper(login)), nome text NOT NULL,
 hash text NOT NULL, ativo boolean NOT NULL DEFAULT true,
 trocar_senha boolean NOT NULL DEFAULT true,
 tema text NOT NULL DEFAULT 'light' CHECK (tema IN ('light','dark')),
 criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE grupos_financeiros (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, nome text NOT NULL);
CREATE TABLE perfis (nome text PRIMARY KEY);
CREATE TABLE permissoes (nome text PRIMARY KEY);
CREATE TABLE perfis_permissoes (
 perfil text REFERENCES perfis, permissao text REFERENCES permissoes, PRIMARY KEY(perfil,permissao)
);
CREATE TABLE usuarios_grupos (
 usuario_id bigint REFERENCES usuarios, grupo_id bigint REFERENCES grupos_financeiros,
 perfil text NOT NULL REFERENCES perfis, ativo boolean NOT NULL DEFAULT true,
 PRIMARY KEY(usuario_id,grupo_id)
);
CREATE TABLE sessoes (
 digest text PRIMARY KEY, usuario_id bigint NOT NULL, grupo_id bigint NOT NULL,
 expira_em timestamptz NOT NULL, FOREIGN KEY(usuario_id,grupo_id) REFERENCES usuarios_grupos
);
CREATE INDEX sessoes_usuario ON sessoes(usuario_id);
CREATE TABLE auditoria (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 usuario_id bigint NOT NULL REFERENCES usuarios, grupo_id bigint NOT NULL REFERENCES grupos_financeiros,
 operacao text NOT NULL, alvo text, detalhes jsonb, instante timestamptz NOT NULL DEFAULT now()
);
