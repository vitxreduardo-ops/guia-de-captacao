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
}
export interface Snapshot extends Totals {
  followers: number;
  mediaCount: number;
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
  series: { day: string; followers: number }[];
  topPosts: TopPost[];
  error?: string;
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
export function periodRange(days: Days, now = new Date()) {
  const until = todayStartBrt(now);
  const since = until - days * DAY_S;
  return { since, until, prevSince: since - days * DAY_S, prevUntil: since };
}

/** Dia (AAAA-MM-DD) em Brasília. */
export function brtDay(now = new Date()): string {
  return new Date(now.getTime() - BRT_S * 1000).toISOString().slice(0, 10);
}

type Account = { ig_user_id: string; access_token: string };

async function fetchTotals(account: Account, since: number, until: number): Promise<Totals> {
  const body = await igJson<{ data: { name: string; total_value?: { value: number } }[] }>(
    await fetch(
      `${GRAPH}/${account.ig_user_id}/insights?${new URLSearchParams({
        metric: "reach,views,total_interactions,profile_views",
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
  };
}

/** Foto de agora: seguidores e posts atuais + os totais de ontem (dia fechado). */
export async function fetchSnapshot(account: Account, now = new Date()): Promise<Snapshot> {
  const { until } = periodRange(7, now);
  const [me, totals] = await Promise.all([
    igJson<{ followers_count?: number; media_count?: number }>(
      await fetch(
        `${GRAPH}/me?${new URLSearchParams({
          fields: "followers_count,media_count",
          access_token: account.access_token,
        })}`
      )
    ),
    fetchTotals(account, until - DAY_S, until),
  ]);
  return { followers: me.followers_count ?? 0, mediaCount: me.media_count ?? 0, ...totals };
}

export async function fetchTopPosts(account: Account, since: number, until: number, limit = 5): Promise<TopPost[]> {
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

export async function loadMetrics(clientId: string, days: Days): Promise<MetricsData> {
  const supabase = getSupabaseServerClient();
  const vazio = { totals: null, prevTotals: null, series: [], topPosts: [] };
  const { data: account } = await supabase
    .from("instagram_accounts")
    .select("ig_user_id, access_token, username, insights_ok")
    .eq("client_id", clientId)
    .maybeSingle();
  if (!account) return { status: "sem-conta", username: "", ...vazio };

  const username = (account.username as string) ?? "";
  const { since, until, prevSince, prevUntil } = periodRange(days);
  const acc = account as unknown as Account;

  const { data: rows } = await supabase
    .from("instagram_metric_snapshots")
    .select("day, followers")
    .eq("client_id", clientId)
    .gte("day", brtDay(new Date(since * 1000)))
    .order("day");
  const series = (rows ?? []).map((r) => ({ day: r.day as string, followers: r.followers as number }));

  try {
    const [totals, prevTotals, topPosts] = await Promise.all([
      fetchTotals(acc, since, until),
      fetchTotals(acc, prevSince, prevUntil),
      fetchTopPosts(acc, since, until),
    ]);
    if (!account.insights_ok) {
      await supabase.from("instagram_accounts").update({ insights_ok: true }).eq("client_id", clientId);
    }
    return { status: "ok", username, totals, prevTotals, series, topPosts };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (SEM_PERMISSAO.test(msg)) {
      if (account.insights_ok) {
        await supabase.from("instagram_accounts").update({ insights_ok: false }).eq("client_id", clientId);
      }
      return { status: "sem-permissao", username, ...vazio, series, error: msg };
    }
    return { status: "erro", username, ...vazio, series, error: msg };
  }
}

/**
 * Grava a foto de hoje das contas com permissão de insights que ainda não a
 * têm. O cron roda a cada ~10 min; a chave (client_id, day) garante uma por dia.
 */
export async function saveDailySnapshots(now = new Date()): Promise<{ feitos: number; falhas: number }> {
  const supabase = getSupabaseServerClient();
  const day = brtDay(now);
  const [{ data: accounts }, { data: feitas }] = await Promise.all([
    supabase.from("instagram_accounts").select("client_id, ig_user_id, access_token").eq("insights_ok", true),
    supabase.from("instagram_metric_snapshots").select("client_id").eq("day", day),
  ]);
  const jaTem = new Set((feitas ?? []).map((r) => r.client_id as string));
  let feitos = 0;
  let falhas = 0;
  for (const a of accounts ?? []) {
    if (jaTem.has(a.client_id as string)) continue;
    try {
      const s = await fetchSnapshot(a as unknown as Account, now);
      const { error } = await supabase.from("instagram_metric_snapshots").upsert({
        client_id: a.client_id,
        day,
        followers: s.followers,
        media_count: s.mediaCount,
        reach: s.reach,
        views: s.views,
        interactions: s.interactions,
        profile_views: s.profileViews,
      });
      if (error) throw new Error(error.message);
      feitos += 1;
    } catch (err) {
      falhas += 1;
      // Sem a permissão não adianta tentar a cada ciclo: desmarca até reconectar.
      if (SEM_PERMISSAO.test(err instanceof Error ? err.message : String(err))) {
        await supabase.from("instagram_accounts").update({ insights_ok: false }).eq("client_id", a.client_id);
      }
      console.error("Falha ao gravar foto de métricas do Instagram", a.client_id, err);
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
