-- Chat da home do painel. Tabelas próprias: o Telegram (0114) não é tocado.
-- Auditoria reaproveita agent_audit_log com source = 'painel'.

create table if not exists panel_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now()
);
create index if not exists panel_conversations_user_idx
  on panel_conversations(user_id, created_at desc);
alter table panel_conversations enable row level security;

create table if not exists panel_pending_actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  operation text not null,
  -- Já validados e resolvidos (ids, não nomes) no momento da prévia.
  params jsonb not null,
  summary text not null,
  status text not null default 'pending' check (status in (
    'pending', 'executing', 'done', 'failed', 'cancelled', 'expired'
  )),
  -- Mesma mensagem + mesma operação = uma ação só.
  idempotency_key text not null unique,
  result text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  finished_at timestamptz
);
create index if not exists panel_pending_actions_user_idx
  on panel_pending_actions(user_id, created_at desc);
alter table panel_pending_actions enable row level security;
