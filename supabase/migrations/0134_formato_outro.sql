-- Formato "Outro": entrega que não é Reel/Carrossel/Card/Foto/Story
-- (planejamento, institucional, motion...). O nome fica em `format_custom`.
alter table backlog_cards drop constraint if exists backlog_cards_format_check;
alter table backlog_cards
  add constraint backlog_cards_format_check
    check (format in ('reel', 'carrossel', 'foto', 'story', 'card', 'outro'));
alter table backlog_cards add column if not exists format_custom text;

notify pgrst, 'reload schema';
