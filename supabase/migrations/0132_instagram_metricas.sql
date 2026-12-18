-- Métricas do Instagram dos clientes (aba Entregas > Métricas).
-- Uma foto por conta e dia alimenta o gráfico de crescimento: a API só diz
-- quantos seguidores existem agora, nunca a história.
create table if not exists instagram_metric_snapshots (
  client_id uuid not null references gallery_clients(id) on delete cascade,
  day date not null,
  followers int not null default 0,
  media_count int not null default 0,
  reach int not null default 0,
  views int not null default 0,
  interactions int not null default 0,
  profile_views int not null default 0,
  primary key (client_id, day)
);
alter table instagram_metric_snapshots enable row level security;

-- Segredo do link público de métricas (trocar = invalidar o link antigo) e
-- se o token já tem a permissão de insights (contas antigas precisam reconectar).
alter table instagram_accounts
  add column if not exists metricas_secret text not null default replace(gen_random_uuid()::text, '-', ''),
  add column if not exists insights_ok boolean not null default false;
