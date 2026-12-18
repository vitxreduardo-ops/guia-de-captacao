-- Métricas por dia (visitas ao perfil, toques no link da bio) para os gráficos
-- e para comparar meses. Cada linha agora é o dia a que os números pertencem;
-- seguidores só existe no dia em que a foto foi tirada (dias recuperados do
-- passado ficam sem seguidores, nunca com 0).
alter table instagram_metric_snapshots
  alter column followers drop not null,
  alter column followers drop default,
  add column if not exists link_taps int not null default 0;
