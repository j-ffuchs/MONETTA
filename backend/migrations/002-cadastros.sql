CREATE TABLE bancos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  grupo_id bigint NOT NULL REFERENCES grupos_financeiros,
  chave_seed text,
  criado_por bigint REFERENCES usuarios,
  alterado_por bigint REFERENCES usuarios,
  criado_em timestamptz NOT NULL DEFAULT now(),
  alterado_em timestamptz NOT NULL DEFAULT now(),
  versao integer NOT NULL DEFAULT 1,
  UNIQUE(grupo_id,id),
  UNIQUE(grupo_id,chave_seed),
  nome text NOT NULL,
  codigo text,
  abreviacao text,
  cor text,
  observacoes text,
  ativo boolean DEFAULT true NOT NULL
);

CREATE INDEX bancos_busca ON bancos(grupo_id,lower(nome),id);

CREATE TABLE tipos_conta (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  grupo_id bigint NOT NULL REFERENCES grupos_financeiros,
  chave_seed text,
  criado_por bigint REFERENCES usuarios,
  alterado_por bigint REFERENCES usuarios,
  criado_em timestamptz NOT NULL DEFAULT now(),
  alterado_em timestamptz NOT NULL DEFAULT now(),
  versao integer NOT NULL DEFAULT 1,
  UNIQUE(grupo_id,id),
  UNIQUE(grupo_id,chave_seed),
  nome text NOT NULL,
  classificacao text DEFAULT 'Disponível' NOT NULL CHECK (classificacao IN ('Disponível','Investimento','Reserva','Outros ativos')),
  imediata boolean DEFAULT false NOT NULL,
  cor text,
  observacoes text,
  ativo boolean DEFAULT true NOT NULL
);

CREATE INDEX tipos_conta_busca ON tipos_conta(grupo_id,lower(nome),id);

CREATE TABLE categorias (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  grupo_id bigint NOT NULL REFERENCES grupos_financeiros,
  chave_seed text,
  criado_por bigint REFERENCES usuarios,
  alterado_por bigint REFERENCES usuarios,
  criado_em timestamptz NOT NULL DEFAULT now(),
  alterado_em timestamptz NOT NULL DEFAULT now(),
  versao integer NOT NULL DEFAULT 1,
  UNIQUE(grupo_id,id),
  UNIQUE(grupo_id,chave_seed),
  nome text NOT NULL,
  superior_id bigint,
  FOREIGN KEY(grupo_id,superior_id) REFERENCES categorias(grupo_id,id),
  natureza text DEFAULT 'Despesa' NOT NULL CHECK (natureza IN ('Despesa','Receita')),
  essencial boolean DEFAULT false NOT NULL,
  comportamento text DEFAULT 'Fixa' NOT NULL CHECK (comportamento IN ('Fixa','Variável')),
  icone text,
  cor text,
  observacoes text,
  ativo boolean DEFAULT true NOT NULL
);

CREATE INDEX categorias_busca ON categorias(grupo_id,lower(nome),id);

CREATE TABLE tipos_pagamento (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  grupo_id bigint NOT NULL REFERENCES grupos_financeiros,
  chave_seed text,
  criado_por bigint REFERENCES usuarios,
  alterado_por bigint REFERENCES usuarios,
  criado_em timestamptz NOT NULL DEFAULT now(),
  alterado_em timestamptz NOT NULL DEFAULT now(),
  versao integer NOT NULL DEFAULT 1,
  UNIQUE(grupo_id,id),
  UNIQUE(grupo_id,chave_seed),
  nome text NOT NULL,
  imediato boolean DEFAULT false NOT NULL,
  parcelamento boolean DEFAULT false NOT NULL,
  exige_cartao boolean DEFAULT false NOT NULL,
  agendamento boolean DEFAULT false NOT NULL,
  confirmacao boolean DEFAULT false NOT NULL,
  cor text,
  observacoes text,
  ativo boolean DEFAULT true NOT NULL
);

CREATE INDEX tipos_pagamento_busca ON tipos_pagamento(grupo_id,lower(nome),id);

CREATE TABLE contas_financeiras (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  grupo_id bigint NOT NULL REFERENCES grupos_financeiros,
  chave_seed text,
  criado_por bigint REFERENCES usuarios,
  alterado_por bigint REFERENCES usuarios,
  criado_em timestamptz NOT NULL DEFAULT now(),
  alterado_em timestamptz NOT NULL DEFAULT now(),
  versao integer NOT NULL DEFAULT 1,
  UNIQUE(grupo_id,id),
  UNIQUE(grupo_id,chave_seed),
  nome text NOT NULL,
  tipo_id bigint NOT NULL,
  FOREIGN KEY(grupo_id,tipo_id) REFERENCES tipos_conta(grupo_id,id),
  banco_id bigint,
  FOREIGN KEY(grupo_id,banco_id) REFERENCES bancos(grupo_id,id),
  titular text NOT NULL,
  cheque_especial numeric(18,2) DEFAULT 0 NOT NULL CHECK (cheque_especial>=0),
  minimo numeric(18,2) DEFAULT 0 NOT NULL CHECK (minimo>=0),
  consolidar boolean DEFAULT true NOT NULL,
  projetar boolean DEFAULT true NOT NULL,
  imediata boolean DEFAULT true NOT NULL,
  icone text,
  cor text,
  observacoes text,
  ativo boolean DEFAULT true NOT NULL
);

CREATE INDEX contas_financeiras_busca ON contas_financeiras(grupo_id,lower(nome),id);

CREATE TABLE contrapartes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  grupo_id bigint NOT NULL REFERENCES grupos_financeiros,
  chave_seed text,
  criado_por bigint REFERENCES usuarios,
  alterado_por bigint REFERENCES usuarios,
  criado_em timestamptz NOT NULL DEFAULT now(),
  alterado_em timestamptz NOT NULL DEFAULT now(),
  versao integer NOT NULL DEFAULT 1,
  UNIQUE(grupo_id,id),
  UNIQUE(grupo_id,chave_seed),
  nome text NOT NULL,
  tipo text DEFAULT 'Pessoa física' NOT NULL CHECK (tipo IN ('Pessoa física','Estabelecimento','Empresa')),
  papel text DEFAULT 'Credor' NOT NULL CHECK (papel IN ('Credor','Pagador','Fornecedor','Credor e pagador')),
  fantasia text,
  documento text,
  categoria_id bigint,
  FOREIGN KEY(grupo_id,categoria_id) REFERENCES categorias(grupo_id,id),
  cor text,
  observacoes text,
  ativo boolean DEFAULT true NOT NULL
);

CREATE INDEX contrapartes_busca ON contrapartes(grupo_id,lower(nome),id);

CREATE TABLE centros_custo (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  grupo_id bigint NOT NULL REFERENCES grupos_financeiros,
  chave_seed text,
  criado_por bigint REFERENCES usuarios,
  alterado_por bigint REFERENCES usuarios,
  criado_em timestamptz NOT NULL DEFAULT now(),
  alterado_em timestamptz NOT NULL DEFAULT now(),
  versao integer NOT NULL DEFAULT 1,
  UNIQUE(grupo_id,id),
  UNIQUE(grupo_id,chave_seed),
  nome text NOT NULL,
  cor text,
  observacoes text,
  ativo boolean DEFAULT true NOT NULL
);

CREATE INDEX centros_custo_busca ON centros_custo(grupo_id,lower(nome),id);

CREATE TABLE tags (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  grupo_id bigint NOT NULL REFERENCES grupos_financeiros,
  chave_seed text,
  criado_por bigint REFERENCES usuarios,
  alterado_por bigint REFERENCES usuarios,
  criado_em timestamptz NOT NULL DEFAULT now(),
  alterado_em timestamptz NOT NULL DEFAULT now(),
  versao integer NOT NULL DEFAULT 1,
  UNIQUE(grupo_id,id),
  UNIQUE(grupo_id,chave_seed),
  nome text NOT NULL,
  cor text,
  observacoes text,
  ativo boolean DEFAULT true NOT NULL
);

CREATE INDEX tags_busca ON tags(grupo_id,lower(nome),id);

CREATE TABLE cartoes_credito (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  grupo_id bigint NOT NULL REFERENCES grupos_financeiros,
  chave_seed text,
  criado_por bigint REFERENCES usuarios,
  alterado_por bigint REFERENCES usuarios,
  criado_em timestamptz NOT NULL DEFAULT now(),
  alterado_em timestamptz NOT NULL DEFAULT now(),
  versao integer NOT NULL DEFAULT 1,
  UNIQUE(grupo_id,id),
  UNIQUE(grupo_id,chave_seed),
  nome text NOT NULL,
  banco_id bigint,
  FOREIGN KEY(grupo_id,banco_id) REFERENCES bancos(grupo_id,id),
  bandeira text,
  titular text NOT NULL,
  final text NOT NULL CHECK (final ~ '^[0-9]{4}$'),
  limite numeric(18,2) DEFAULT 0 NOT NULL CHECK (limite>=0),
  alerta numeric(18,2) DEFAULT 0 NOT NULL CHECK (alerta>=0),
  fechamento smallint NOT NULL CHECK (fechamento BETWEEN 1 AND 31),
  vencimento smallint NOT NULL CHECK (vencimento BETWEEN 1 AND 31),
  no_fechamento text DEFAULT 'Próximo ciclo' NOT NULL CHECK (no_fechamento IN ('Próximo ciclo','Ciclo atual')),
  conta_id bigint,
  FOREIGN KEY(grupo_id,conta_id) REFERENCES contas_financeiras(grupo_id,id),
  melhor_dia smallint CHECK (melhor_dia BETWEEN 1 AND 31),
  cor text,
  observacoes text,
  ativo boolean DEFAULT true NOT NULL
);

CREATE INDEX cartoes_credito_busca ON cartoes_credito(grupo_id,lower(nome),id);
CREATE TABLE movimentacoes_conta (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 grupo_id bigint NOT NULL, conta_id bigint NOT NULL,
 natureza text NOT NULL CHECK (natureza='abertura'),
 data_efetiva date NOT NULL, valor numeric(18,2) NOT NULL,
 criado_por bigint NOT NULL REFERENCES usuarios, criado_em timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(grupo_id,conta_id) REFERENCES contas_financeiras(grupo_id,id)
);
CREATE UNIQUE INDEX abertura_unica ON movimentacoes_conta(conta_id) WHERE natureza='abertura';
CREATE INDEX extrato_por_conta ON movimentacoes_conta(grupo_id,conta_id,data_efetiva,id);
CREATE TABLE requisicoes_abertura (
 grupo_id bigint NOT NULL REFERENCES grupos_financeiros,
 chave uuid NOT NULL, assinatura text NOT NULL, conta_id bigint NOT NULL,
 PRIMARY KEY(grupo_id,chave),
 FOREIGN KEY(grupo_id,conta_id) REFERENCES contas_financeiras(grupo_id,id)
);
