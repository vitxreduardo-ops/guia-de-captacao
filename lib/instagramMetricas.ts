import "server-only";
import { timingSafeEqual } from "node:crypto";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { GRAPH, igJson } from "@/lib/instagram";

const DAY_S = 86_400;
const BRT_S = 3 * 3600; // Brasília = UTC-3, sem horário de verão

export type Days = 7 | 30 | 90;

export interface Totals {
  reach: number;
  views: number;
  interactions: number;
  profileViews: number;
  linkTaps: number;
}
/** Uma linha por dia: seguidores é null nos dias recuperados do passado. */
export interface DayRow extends Totals {
  day: string;
  followers: number | null;
}
export interface TopPost {
  id: string;
  permalink: string;
  thumb: string | null;
  caption: string;
  likes: number;
  comments: number;
  timestamp: string;
}
export interface MetricsData {
  status: "ok" | "sem-conta" | "sem-permissao" | "erro";
  username: string;
  totals: Totals | null;
  prevTotals: Totals | null;
  series: DayRow[];
  prevSeries: DayRow[];
  topPosts: TopPost[];
  error?: string;
}

export interface Range {
  since: number;
  until: number;
  prevSince: number;
  prevUntil: number;
}

/** Variação percentual; null quando não há base de comparação. */
export function pctChange(atual: number, anterior: number | null | undefined): number | null {
  if (!anterior) return null;
  return Math.round(((atual - anterior) / anterior) * 1000) / 10;
}

export function metricsToken(clientId: string, secret: string): string {
  return `${clientId}.${secret}`;
}

export function parseMetricsToken(token: string): { clientId: string; secret: string } | null {
  const i = token.lastIndexOf(".");
  if (i < 1 || i === token.length - 1) return null;
  return { clientId: token.slice(0, i), secret: token.slice(i + 1) };
}

export function secretsMatch(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Meia-noite de hoje em Brasília, em segundos unix. */
function todayStartBrt(now: Date): number {
  const s = Math.floor(now.getTime() / 1000);
  return Math.floor((s - BRT_S) / DAY_S) * DAY_S + BRT_S;
}

/** Período terminando hoje 00:00 (BRT) e o período anterior, de mesmo tamanho. */
export function periodRange(days: Days, now = new Date()): Range {
  const until = todayStartBrt(now);
  const since = until - days * DAY_S;
  return { since, until, prevSince: since - days * DAY_S, prevUntil: since };
}

/** Meia-noite (BRT) do dia 1 do mês `AAAA-MM`, em segundos unix. */
function monthStart(ym: string): number {
  const [y, m] = ym.split("-").map(Number);
  return Date.UTC(y, m - 1, 1) / 1000 + BRT_S;
}

const MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Compara dois meses. Se um deles é o mês em andamento, os dois são cortados no
 * mesmo número de dias (os primeiros N), senão a comparação nasce torta.
 * `a` é o mês principal (período) e `b` o de comparação (anterior).
 */
export function monthRange(a: string, b: string, now = new Date()): Range & { cutDays: number | null } {
  const today = todayStartBrt(now);
  const atual = brtDay(now).slice(0, 7);
  const cut = a === atual || b === atual ? Math.max(1, Math.floor((today - monthStart(atual)) / DAY_S)) : null;
  const fim = (ym: string) => {
    const [y, m] = ym.split("-").map(Number);
    const proximo = monthStart(m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`);
    return cut ? Math.min(proximo, monthStart(ym) + cut * DAY_S) : proximo;
  };
  return { since: monthStart(a), until: fim(a), prevSince: monthStart(b), prevUntil: fim(b), cutDays: cut };
}

export type Periodo =
  | { kind: "dias"; days: Days; range: Range }
  | { kind: "meses"; a: string; b: string; range: Range; cutDays: number | null };

/** Lê `?dias=` ou `?mes=&contra=` da URL; valor inválido cai no padrão (30 dias). */
export function parsePeriodo(q: { dias?: string; mes?: string; contra?: string }, now = new Date()): Periodo {
  if (q.mes && MES_RE.test(q.mes)) {
    const [y, m] = q.mes.split("-").map(Number);
    const anterior = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
    const b = q.contra && MES_RE.test(q.contra) && q.contra !== q.mes ? q.contra : anterior;
    const r = monthRange(q.mes, b, now);
    return { kind: "meses", a: q.mes, b, range: r, cutDays: r.cutDays };
  }
  const days: Days = q.dias === "7" ? 7 : q.dias === "90" ? 90 : 30;
  return { kind: "dias", days, range: periodRange(days, now) };
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** "2026-12" → "dezembro de 2026". */
export function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${MESES[m - 1]} de ${y}`;
}

/** Os últimos `n` meses (do atual para trás) para os seletores. */
export function monthOptions(now = new Date(), n = 12): { value: string; label: string }[] {
  let [y, m] = brtDay(now).slice(0, 7).split("-").map(Number);
  const out: { value: string; label: string }[] = [];
  for (let i = 0; i < n; i++) {
    const value = `${y}-${String(m).padStart(2, "0")}`;
    out.push({ value, label: monthLabel(value) });
    m -= 1;
    if (m === 0) { m = 12; y -= 1; }
  }
  return out;
}

/** Uma posição por dia de [since, until): null onde não há linha gravada. */
export function dailySeries(
  rows: DayRow[],
  since: number,
  until: number,
  pick: (r: DayRow) => number | null
): { day: string; value: number | null }[] {
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const out: { day: string; value: number | null }[] = [];
  for (let s = since; s < until; s += DAY_S) {
    const day = brtDay(new Date(s * 1000));
    const r = byDay.get(day);
    out.push({ day, value: r ? pick(r) : null });
  }
  return out;
}

/** Fatias de no máximo `maxDays` dias: a API limita o intervalo de cada consulta. */
export function chunkRange(since: number, until: number, maxDays = 30): [number, number][] {
  const out: [number, number][] = [];
  for (let s = since; s < until; s += maxDays * DAY_S) out.push([s, Math.min(s + maxDays * DAY_S, until)]);
  return out;
}

/** Dia (AAAA-MM-DD) em Brasília. */
export function brtDay(now = new Date()): string {
  return new Date(now.getTime() - BRT_S * 1000).toISOString().slice(0, 10);
}

type Account = { ig_user_id: string; access_token: string };

async function fetchChunk(account: Account, since: number, until: number): Promise<Totals> {
  const body = await igJson<{ data: { name: string; total_value?: { value: number } }[] }>(
    await fetch(
      `${GRAPH}/${account.ig_user_id}/insights?${new URLSearchParams({
        metric: "reach,views,total_interactions,profile_views,profile_links_taps",
        metric_type: "total_value",
        period: "day",
        since: String(since),
        until: String(until),
        access_token: account.access_token,
      })}`
    )
  );
  const v = (name: string) => body.data.find((m) => m.name === name)?.total_value?.value ?? 0;
  return {
    reach: v("reach"),
    views: v("views"),
    interactions: v("total_interactions"),
    profileViews: v("profile_views"),
    linkTaps: v("profile_links_taps"),
  };
}

/** Soma das fatias de 30 dias. ponytail: alcance é "contas únicas"; em períodos >30 dias a soma repete quem aparece em duas fatias. */
async function fetchTotals(account: Account, since: number, until: number): Promise<Totals> {
  const parts = await Promise.all(chunkRange(since, until).map(([s, u]) => fetchChunk(account, s, u)));
  const zero: Totals = { reach: 0, views: 0, interactions: 0, profileViews: 0, linkTaps: 0 };
  return parts.reduce(
    (t, p) => ({
      reach: t.reach + p.reach,
      views: t.views + p.views,
      interactions: t.interactions + p.interactions,
      profileViews: t.profileViews + p.profileViews,
      linkTaps: t.linkTaps + p.linkTaps,
    }),
    zero
  );
}

async function fetchFollowers(account: Account): Promise<{ followers: number; mediaCount: number }> {
  const me = await igJson<{ followers_count?: number; media_count?: number }>(
    await fetch(
      `${GRAPH}/me?${new URLSearchParams({
        fields: "followers_count,media_count",
        access_token: account.access_token,
      })}`
    )
  );
  return { followers: me.followers_count ?? 0, mediaCount: me.media_count ?? 0 };
}

export async function fetchTopPosts(account: Account, since: number, until: number, limit = 4): Promise<TopPost[]> {
  const body = await igJson<{
    data: {
      id: string;
      caption?: string;
      media_type?: string;
      thumbnail_url?: string;
      media_url?: string;
      permalink: string;
      timestamp: string;
      like_count?: number;
      comments_count?: number;
    }[];
  }>(
    await fetch(
      `${GRAPH}/me/media?${new URLSearchParams({
        fields: "id,caption,media_type,thumbnail_url,media_url,permalink,timestamp,like_count,comments_count",
        limit: "50",
        access_token: account.access_token,
      })}`
    )
  );
  return body.data
    .filter((m) => {
      const t = Date.parse(m.timestamp) / 1000;
      return t >= since && t < until;
    })
    .map((m) => ({
      id: m.id,
      permalink: m.permalink,
      thumb: m.thumbnail_url ?? (m.media_type === "VIDEO" ? null : (m.media_url ?? null)),
      caption: m.caption ?? "",
      likes: m.like_count ?? 0,
      comments: m.comments_count ?? 0,
      timestamp: m.timestamp,
    }))
    .sort((a, b) => b.likes + b.comments - (a.likes + a.comments))
    .slice(0, limit);
}

const SEM_PERMISSAO = /permission|insufficient|\(#10\)|\(#200\)|oauth/i;

const COLS = "day, followers, reach, views, interactions, profile_views, link_taps";

function toRow(r: Record<string, unknown>): DayRow {
  return {
    day: r.day as string,
    followers: (r.followers as number | null) ?? null,
    reach: (r.reach as number) ?? 0,
    views: (r.views as number) ?? 0,
    interactions: (r.interactions as number) ?? 0,
    profileViews: (r.profile_views as number) ?? 0,
    linkTaps: (r.link_taps as number) ?? 0,
  };
}

async function listRows(clientId: string, since: number, until: number): Promise<DayRow[]> {
  const { data } = await getSupabaseServerClient()
    .from("instagram_metric_snapshots")
    .select(COLS)
    .eq("client_id", clientId)
    .gte("day", brtDay(new Date(since * 1000)))
    .lt("day", brtDay(new Date(until * 1000)))
    .order("day");
  return (data ?? []).map(toRow);
}

export async function loadMetrics(clientId: string, range: Range): Promise<MetricsData> {
  const supabase = getSupabaseServerClient();
  const vazio = { totals: null, prevTotals: null, series: [], prevSeries: [], topPosts: [] };
  const { data: account } = await supabase
    .from("instagram_accounts")
    .select("ig_user_id, access_token, username, insights_ok")
    .eq("client_id", clientId)
    .maybeSingle();
  if (!account) return { status: "sem-conta", username: "", ...vazio };

  const username = (account.username as string) ?? "";
  const { since, until, prevSince, prevUntil } = range;
  const acc = account as unknown as Account;

  const [series, prevSeries] = await Promise.all([
    listRows(clientId, since, until),
    listRows(clientId, prevSince, prevUntil),
  ]);

  try {
    const [totals, prevTotals, topPosts] = await Promise.all([
      fetchTotals(acc, since, until),
      fetchTotals(acc, prevSince, prevUntil),
      fetchTopPosts(acc, since, until),
    ]);
    if (!account.insights_ok) {
      await supabase.from("instagram_accounts").update({ insights_ok: true }).eq("client_id", clientId);
    }
    return { status: "ok", username, totals, prevTotals, series, prevSeries, topPosts };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (SEM_PERMISSAO.test(msg)) {
      if (account.insights_ok) {
        await supabase.from("instagram_accounts").update({ insights_ok: false }).eq("client_id", clientId);
      }
      return { status: "sem-permissao", username, ...vazio, series, prevSeries, error: msg };
    }
    return { status: "erro", username, ...vazio, series, prevSeries, error: msg };
  }
}

const BACKFILL_DIAS = 30; // a API só devolve os últimos ~30 dias por dia
const POR_CICLO = 10; // dias por conta a cada execução do cron (60 s de limite)

/**
 * Garante uma linha por dia fechado (ontem para trás, até 30 dias) das contas
 * com permissão de insights. Ontem leva também os seguidores de agora; os dias
 * recuperados do passado ficam sem seguidores. O cron roda a cada ~10 min, então
 * o que faltar entra nos ciclos seguintes.
 */
export async function saveDailySnapshots(now = new Date()): Promise<{ feitos: number; falhas: number }> {
  const supabase = getSupabaseServerClient();
  const hoje = todayStartBrt(now);
  const { data: accounts } = await supabase
    .from("instagram_accounts")
    .select("client_id, ig_user_id, access_token")
    .eq("insights_ok", true);
  let feitos = 0;
  let falhas = 0;
  for (const a of accounts ?? []) {
    try {
      const { data: feitas } = await supabase
        .from("instagram_metric_snapshots")
        .select("day")
        .eq("client_id", a.client_id)
        .gte("day", brtDay(new Date((hoje - BACKFILL_DIAS * DAY_S) * 1000)));
      const jaTem = new Set((feitas ?? []).map((r) => r.day as string));
      const faltam: number[] = [];
      for (let i = 1; i <= BACKFILL_DIAS; i++) {
        const inicio = hoje - i * DAY_S;
        if (!jaTem.has(brtDay(new Date(inicio * 1000)))) faltam.push(inicio);
      }
      for (const inicio of faltam.slice(0, POR_CICLO)) {
        const t = await fetchChunk(a as unknown as Account, inicio, inicio + DAY_S);
        const ontem = inicio === hoje - DAY_S;
        const f = ontem ? await fetchFollowers(a as unknown as Account) : null;
        const { error } = await supabase.from("instagram_metric_snapshots").upsert({
          client_id: a.client_id,
          day: brtDay(new Date(inicio * 1000)),
          followers: f?.followers ?? null,
          media_count: f?.mediaCount ?? 0,
          reach: t.reach,
          views: t.views,
          interactions: t.interactions,
          profile_views: t.profileViews,
          link_taps: t.linkTaps,
        });
        if (error) throw new Error(error.message);
        feitos += 1;
      }
    } catch (err) {
      falhas += 1;
      // Sem a permissão não adianta tentar a cada ciclo: desmarca até reconectar.
      if (SEM_PERMISSAO.test(err instanceof Error ? err.message : String(err))) {
        await supabase.from("instagram_accounts").update({ insights_ok: false }).eq("client_id", a.client_id);
      }
      console.error("Falha ao gravar métricas diárias do Instagram", a.client_id, err);
    }
  }
  return { feitos, falhas };
}

export interface ConnectedAccount {
  clientId: string;
  name: string;
  username: string;
  insightsOk: boolean;
}

/** Contas conectadas que a pessoa pode ver (scope null = todas), por nome do cliente. */
export async function listConnectedAccounts(scope: string[] | null): Promise<ConnectedAccount[]> {
  const supabase = getSupabaseServerClient();
  let q = supabase.from("instagram_accounts").select("client_id, username, insights_ok");
  if (scope) q = q.in("client_id", scope);
  const { data } = await q;
  const ids = (data ?? []).map((r) => r.client_id as string);
  if (!ids.length) return [];
  const { data: names } = await supabase.from("gallery_clients").select("id, name").in("id", ids);
  const nome = new Map((names ?? []).map((n) => [n.id as string, (n.name as string) ?? ""]));
  return (data ?? [])
    .map((r) => ({
      clientId: r.client_id as string,
      name: nome.get(r.client_id as string) ?? "",
      username: (r.username as string) ?? "",
      insightsOk: Boolean(r.insights_ok),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

/** Segredo atual do link público do cliente; null se a conta não existe. */
export async function getMetricsSecret(clientId: string): Promise<string | null> {
  const { data } = await getSupabaseServerClient()
    .from("instagram_accounts")
    .select("metricas_secret")
    .eq("client_id", clientId)
    .maybeSingle();
  return (data?.metricas_secret as string | undefined) ?? null;
}

/** Troca o segredo: o link antigo deixa de abrir. */
export async function rotateMetricsSecret(clientId: string): Promise<string> {
  const secret = crypto.randomUUID().replace(/-/g, "");
  const { error } = await getSupabaseServerClient()
    .from("instagram_accounts")
    .update({ metricas_secret: secret })
    .eq("client_id", clientId);
  if (error) throw new Error(`Falha ao gerar novo link: ${error.message}`);
  return secret;
}
