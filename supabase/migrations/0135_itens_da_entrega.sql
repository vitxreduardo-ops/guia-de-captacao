-- Vários itens de cobrança por entrega (ex.: 3 vídeos + 1 planejamento).
-- As colunas antigas do card continuam com o resumo (total), então o
-- Financeiro e o Extrato não mudam.
alter table public.backlog_cards add column if not exists items jsonb;

notify pgrst, 'reload schema';
