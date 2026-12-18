CREATE TABLE preferencias_decision (
  usuario_id bigint NOT NULL,
  grupo_id bigint NOT NULL,
  configuracao jsonb NOT NULL CHECK (jsonb_typeof(configuracao) = 'object'),
  PRIMARY KEY (usuario_id, grupo_id),
  FOREIGN KEY (usuario_id, grupo_id) REFERENCES usuarios_grupos (usuario_id, grupo_id) ON DELETE CASCADE
);

ALTER TABLE objetivos
  ADD COLUMN detalhes_decision jsonb CHECK (jsonb_typeof(detalhes_decision) = 'object'),
  ADD COLUMN registrado_em timestamptz;

ALTER TABLE objetivos ALTER COLUMN registrado_em SET DEFAULT now();
