-- Esquema base do sistema de probabilidade XAUUSD. Postgres puro (Neon).
-- Rode no SQL Editor do Neon ou com: node scripts/migrar.mjs
-- Listas e objetos usam jsonb (o db.mjs envia arrays/objetos como JSON).

create table if not exists candles (
  simbolo    text not null,
  timeframe  text not null check (timeframe in ('M1','M5','M15','M30','H1','H4','D1')),
  hora       timestamptz not null,            -- abertura da vela, UTC
  abertura   numeric(12,3) not null,
  maxima     numeric(12,3) not null,
  minima     numeric(12,3) not null,
  fechamento numeric(12,3) not null,
  volume     numeric,
  fonte      text not null,                   -- twelvedata | yahoo | goldpricedev | mt5 ...
  primary key (simbolo, timeframe, hora, fonte)
);
create index if not exists idx_candles_busca on candles (simbolo, timeframe, hora desc);

create table if not exists contexto (
  hora             timestamptz primary key,   -- minuto de referencia, UTC
  dxy              numeric(12,4),
  us10y            numeric(8,4),
  nasdaq           numeric(12,2),
  dow              numeric(12,2),
  petroleo         numeric(10,3),
  bitcoin          numeric(14,2),
  nikkei           numeric(12,2),
  hangseng         numeric(12,2),
  ftse             numeric(12,2),
  sessoes          jsonb not null default '[]',   -- ex.: ["Toquio","Hong Kong"]
  evento_economico jsonb                          -- {titulo, previsto, divulgado, impacto}
);

create table if not exists noticias (
  id                 uuid primary key default gen_random_uuid(),
  hora_publicacao    timestamptz not null,        -- hora em que a noticia SAIU (nunca a da coleta)
  hora_coleta        timestamptz not null default now(),
  fonte              text not null,
  manchete           text not null,
  url                text,
  hash               text not null unique,        -- dedupe entre fontes
  tema               text,
  tom                text,
  entidades          jsonb not null default '[]',
  ativos_mencionados jsonb not null default '[]',
  urgencia           smallint check (urgencia between 1 and 5),
  classificado_por   text,
  classificado_em    timestamptz
);
create index if not exists idx_noticias_hora on noticias (hora_publicacao desc);

create table if not exists reacao_noticia (
  noticia_id uuid not null references noticias(id) on delete cascade,
  ativo      text not null,                        -- XAUUSD, DXY, US10Y, WTI, BTC ...
  var_5min   numeric(10,5),                        -- variacao % desde a publicacao
  var_15min  numeric(10,5),
  var_60min  numeric(10,5),
  primary key (noticia_id, ativo)
);

create table if not exists zonas (
  id         uuid primary key default gen_random_uuid(),
  simbolo    text not null,
  tipo       text not null check (tipo in ('OB','FVG','IFVG','BREAKER')),
  timeframe  text not null,
  direcao    text not null check (direcao in ('alta','baixa')),
  faixa_min  numeric(12,3) not null,
  faixa_max  numeric(12,3) not null,
  criada_em  timestamptz not null,
  estado     text not null default 'ativa' check (estado in ('ativa','tocada','invalidada')),
  tocada_em  timestamptz,
  unique (simbolo, tipo, timeframe, direcao, criada_em, faixa_min, faixa_max)
);

create table if not exists sinais (
  id                uuid primary key default gen_random_uuid(),
  zona_id           uuid not null references zonas(id) on delete cascade,
  simbolo           text not null,
  hora              timestamptz not null,
  direcao           text not null check (direcao in ('alta','baixa')),
  entrada           numeric(12,3) not null,
  stop              numeric(12,3) not null,
  alvo              numeric(12,3) not null,
  rr_previsto       numeric(8,3) not null,         -- ja descontado o spread
  timeframe_entrada text not null,
  vies_htf          jsonb,                         -- {D1,H4,H1,final}
  contexto          jsonb not null default '{}',   -- {sessao, spread, ...}
  modo              text not null check (modo in ('backtest','demo','real')),
  versao_regras     text not null,
  unique (zona_id, modo, versao_regras)
);
create index if not exists idx_sinais_hora on sinais (hora desc);

create table if not exists resultados (
  sinal_id            uuid primary key references sinais(id) on delete cascade,
  resultado           text not null check (resultado in ('alvo','stop','expirado','em_aberto','nao_preenchido')),
  minutos_ate_desfecho integer,
  rr_real             numeric(8,3),                -- em R (1 R = perda total da operacao)
  atualizado_em       timestamptz not null default now()
);

create table if not exists estado_painel (
  id            text primary key default 'ouro',
  estado        jsonb not null,
  atualizado_em timestamptz not null default now()
);

create table if not exists alertas_enviados (
  id         bigserial primary key,
  chave      text not null,
  canal      text not null default 'telegram',
  mensagem   text,
  enviado_em timestamptz not null default now()
);
create index if not exists idx_alertas_chave on alertas_enviados (chave, enviado_em desc);
