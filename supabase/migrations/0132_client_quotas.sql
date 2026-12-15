-- Cota mensal contratada por cliente: quantas peças de cada tipo o contrato
-- cobre por mês. Cadastrada à mão; o contrato em si segue sendo só texto.
--
-- `item` é o que a cota conta: um formato do card ('reel', 'card', 'foto',
-- 'story'; carrossel conta como 'card') ou um serviço do catálogo, escrito
-- 's:<id do serviço>' (ex.: Planejamento, que não tem formato).
create table if not exists client_quotas (
  client_id uuid not null references gallery_clients(id) on delete cascade,
  item text not null,
  qty integer not null check (qty > 0),
  created_at timestamptz not null default now(),
  primary key (client_id, item)
);

alter table client_quotas enable row level security;
