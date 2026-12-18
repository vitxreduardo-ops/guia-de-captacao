# Métricas do Instagram dos clientes — plano

> **Para quem executa:** usar superpowers:executing-plans. Passos com `- [ ]`.

**Meta:** aba de métricas do Instagram por cliente conectado, com gráfico de seguidores (fotos diárias) e link público só de leitura.

**Arquitetura:** migration nova (fotos diárias + segredo do link + flag de permissão) → `lib/instagramMetricas.ts` (funções puras testadas + chamadas à API) → cron grava a foto do dia → tela compartilhada `MetricasView` usada pela aba do painel e pela página pública.

**Stack:** Next 16.3 (ler `node_modules/next/dist/docs/` antes de rota/página), Supabase, vitest, SVG simples (sem lib de gráfico).

**Spec:** `docs/superpowers/specs/2026-12-17-instagram-metricas-design.md`

## Restrições globais

- Aba no quadro **Entregas** (`/admin/entregas/metricas`), nunca no Backlog da Tatu. Conferir que `/admin/backlog` não mudou.
- Link público nunca expõe `access_token` nem dado do painel.
- Layout estável: moldura de altura fixa nos estados vazio, carregando e cheio.
- Não editar a migration 0115. Não commitar até o Vitor liberar. Migration só em produção com autorização.
- Escopo novo: `instagram_business_manage_insights`.

## Review Focus

- Conta sem permissão de insights: aviso + botão reconectar, nunca tela quebrada.
- Conta nova, sem fotos: "o gráfico começa hoje", sem eixo vazio estranho.
- Seguidores anterior = 0 ou ausente: variação mostra "—", nunca "Infinity%".
- Cron rodando a cada 10 min: no máximo uma foto por conta e dia.
- Token do link errado, de outro cliente ou rotacionado: 404.

---

### Task 1: Migration e funções puras

**Files:** Create `supabase/migrations/0132_instagram_metricas.sql`, `lib/instagramMetricas.ts`, `tests/instagramMetricas.test.ts`.

**Interfaces — Produces:**
- Tabela `instagram_metric_snapshots(client_id uuid fk gallery_clients on delete cascade, day date, followers int, media_count int, reach int, views int, interactions int, profile_views int, primary key(client_id, day))`, RLS ligado.
- `instagram_accounts` ganha `metricas_secret text not null default replace(gen_random_uuid()::text,'-','')` e `insights_ok boolean not null default false`.
- `pctChange(atual: number, anterior: number | null | undefined): number | null` (null se anterior vazio ou 0).
- `metricsToken(clientId: string, secret: string): string` → `${clientId}.${secret}`; `parseMetricsToken(token: string): { clientId: string; secret: string } | null`.
- `secretsMatch(a: string, b: string): boolean` (timing-safe).
- `periodRange(days: 7 | 30 | 90, now?: Date): { since: number; until: number; prevSince: number; prevUntil: number }` em segundos unix, fim = hoje 00:00 de Brasília.

- [ ] Testes: `pctChange(110,100)=10`, `pctChange(5,0)=null`, `pctChange(5,null)=null`; `parseMetricsToken("abc")=null`, round-trip do token; `secretsMatch` verdadeiro/falso e tamanhos diferentes; `periodRange(7)` tem `until-since=7*86400` e `prevUntil=since`.
- [ ] Rodar `npx vitest run tests/instagramMetricas.test.ts` → falha; implementar; rodar → passa.

### Task 2: Chamadas à API e leitura

**Files:** Modify `lib/instagramMetricas.ts`, `lib/instagram.ts` (SCOPES + export `igJson`/`GRAPH`).

**Interfaces — Produces:**
- `fetchSnapshot(account: { ig_user_id: string; access_token: string }): Promise<{ followers: number; mediaCount: number; reach: number; views: number; interactions: number; profileViews: number }>` — `/me` + `/{id}/insights` do dia anterior, `metric_type=total_value`.
- `fetchPeriodTotals(account, since: number, until: number)` → mesmos quatro totais.
- `fetchTopPosts(account, since: number, until: number, limit = 5): Promise<{ id; permalink; thumb: string | null; caption: string; likes: number; comments: number; timestamp: string }[]>` ordenado por curtidas+comentários.
- `listSnapshots(clientId: string, days: number)` → linhas ordenadas por dia.
- `loadMetrics(clientId: string, days: 7|30|90): Promise<MetricsData>` com `{ status: "ok" | "sem-conta" | "sem-permissao" | "erro"; username; totals; prevTotals; series; topPosts; error? }`. Erro de permissão da API vira `sem-permissao` e marca `insights_ok=false`; sucesso marca `true`.

- [ ] Em `SCOPES` acrescentar `,instagram_business_manage_insights`.
- [ ] Teste de `loadMetrics` mockando `fetch`: resposta com erro `(#10) ... permission` → `status: "sem-permissao"`.
- [ ] Implementar; rodar testes.

### Task 3: Cron grava a foto do dia

**Files:** Modify `app/api/cron/instagram/route.ts`.

- [ ] Depois de `refreshExpiringTokens`, para cada conta com `insights_ok = true` sem linha em `instagram_metric_snapshots` para o dia de hoje (Brasília): `fetchSnapshot` e `upsert` por `(client_id, day)`. Erro em uma conta é registrado e contado em `snapshotsComFalha`; nunca interrompe as demais nem o publicador.
- [ ] Resposta JSON ganha `snapshots` e `snapshotsComFalha`.
- [ ] Verificação: `npx tsc --noEmit` limpo.

### Task 4: Aba no painel

**Files:** Create `app/admin/entregas/metricas/page.tsx`, `app/admin/entregas/metricas/actions.ts`, `components/instagram/MetricasView.tsx`, `components/instagram/FollowersChart.tsx`; Modify `lib/secoesTabs.ts` (aba "Métricas" em `ENTREGAS_TABS`).

**Interfaces:**
- `MetricasView({ data: MetricsData, days: 7|30|90, publico?: boolean, reconnectUrl?: string })` — server component, mesma moldura nos dois usos.
- `FollowersChart({ series: {day: string; followers: number}[] })` — SVG, altura fixa 160px, estado "começa hoje" com 0–1 ponto.
- Action `gerarNovoLink(clientId): Promise<{ url: string }>` troca `metricas_secret` (checar sessão e escopo do cliente com `getCurrentClientScope`).
- Página lê `?cliente=` e `?dias=`; seletor de conta só entre contas do escopo do usuário.

- [ ] Antes de codar a tela: ler as leis de UX e diagramar (processo de UI do projeto); medir em mobile, tablet e desktop.
- [ ] Implementar; abrir no preview e conferir os 3 tamanhos e os estados vazio/sem permissão.

### Task 5: Link público

**Files:** Create `app/metricas/[token]/page.tsx`; Modify `proxy.ts` (`"metricas"` em `RAIZ`), `lib/shortLinkSlug.ts` (`"metricas"` em `RESERVADOS`).

- [ ] Página `force-dynamic`: `parseMetricsToken` → lê o segredo da conta → `secretsMatch` → `notFound()` se falhar; renderiza `MetricasView publico`; `?dias=` aceito; `robots: noindex`.
- [ ] Teste manual: token certo abre; token trocado e token rotacionado dão 404.

### Task 6: Fechamento

- [ ] `npx vitest run` e `npx tsc --noEmit` e `npm run lint` limpos nos arquivos novos.
- [ ] `git status`: `/admin/backlog`, migration 0115 e quadro `instagram` sem diff nosso.
- [ ] Anotar em `TODO.md` o que depende de fora: reautorização dos clientes, App Review da Meta, rodar migration 0132 em produção.
