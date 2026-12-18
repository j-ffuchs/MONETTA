CREATE TABLE leituras_avisos_decision (
  usuario_id bigint NOT NULL,
  grupo_id bigint NOT NULL,
  objetivo_id bigint NOT NULL,
  etapa text NOT NULL CHECK (etapa IN ('Reflexão concluída', 'Reavaliar compra')),
  data date NOT NULL,
  PRIMARY KEY (usuario_id, grupo_id, objetivo_id, etapa, data),
  FOREIGN KEY (usuario_id, grupo_id) REFERENCES usuarios_grupos (usuario_id, grupo_id) ON DELETE CASCADE,
  FOREIGN KEY (grupo_id, objetivo_id) REFERENCES objetivos (grupo_id, id)
);
