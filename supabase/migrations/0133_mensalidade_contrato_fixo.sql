-- Contrato fixo: o cliente recorrente (recurring_clients) paga um valor só por
-- mês, que cobre a cota. Esse valor vira um card de mensalidade no quadro de
-- entregas, e é ele que o financeiro mostra como uma entrada só.
-- `mensalidade_mes` marca o card (primeiro dia do mês cobrado); o índice
-- impede duas mensalidades do mesmo cliente no mesmo mês.
alter table public.backlog_cards
  add column if not exists mensalidade_mes date;

create unique index if not exists backlog_cards_mensalidade_unica
  on public.backlog_cards (client_id, mensalidade_mes)
  where mensalidade_mes is not null;

notify pgrst, 'reload schema';
