import "server-only";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type { BacklogCard } from "@/lib/backlogTypes";
import { quotaProgress, type ClientQuota, type QuotaProgress } from "@/lib/quotas";

export async function listQuotas(clientIds: string[]): Promise<ClientQuota[]> {
  if (clientIds.length === 0) return [];
  const { data, error } = await getSupabaseServerClient()
    .from("client_quotas")
    .select("client_id, item, qty")
    .in("client_id", clientIds);
  if (error) throw error;
  return (data ?? []) as ClientQuota[];
}

/** `qty` vazio ou 0 apaga a cota daquele item. */
export async function setQuota(clientId: string, item: string, qty: number) {
  const supabase = getSupabaseServerClient();
  const result =
    qty > 0
      ? await supabase.from("client_quotas").upsert({ client_id: clientId, item, qty })
      : await supabase.from("client_quotas").delete().eq("client_id", clientId).eq("item", item);
  if (result.error) throw result.error;
}

export interface QuotaOverview {
  clients: { id: string; name: string }[];
  services: { id: string; name: string }[];
  quotas: ClientQuota[];
  /** Progresso do mês corrente, só de clientes com cota. */
  rows: { client: { id: string; name: string }; progress: QuotaProgress[] }[];
}

/** Leitura enxuta pro Painel: só o que a cota precisa, sem o quadro inteiro. */
export async function getQuotaOverview(
  clientScope: string[] | null,
  /** `YYYY-MM`; sem ele, o mês corrente. */
  monthOverride?: string
): Promise<QuotaOverview> {
  const supabase = getSupabaseServerClient();
  let clientQuery = supabase.from("gallery_clients").select("id, name").order("name");
  if (clientScope) clientQuery = clientQuery.in("id", clientScope);
  const [{ data: clientRows }, { data: serviceRows }, { data: columnRows }] = await Promise.all([
    clientQuery,
    supabase.from("services").select("id, name").eq("active", true).order("position"),
    supabase.from("backlog_columns").select("id, billable").eq("board", "entregas"),
  ]);
  const clients = (clientRows ?? []) as { id: string; name: string }[];
  const quotas = await listQuotas(clients.map((client) => client.id));
  const withQuota = clients.filter((client) => quotas.some((q) => q.client_id === client.id));
  const columns = (columnRows ?? []) as { id: string; billable: boolean }[];

  const { data: cardRows } = withQuota.length
    ? await supabase
        .from("backlog_cards")
        .select("client_id, service_id, format, post_date, created_at, contract_type, column_id, mensalidade_mes, custom_service, format_custom, items")
        .in("client_id", withQuota.map((client) => client.id))
        .in("column_id", columns.map((column) => column.id))
    : { data: [] };
  const cards = (cardRows ?? []) as (Pick<BacklogCard, "client_id" | "service_id" | "format" | "post_date" | "created_at" | "contract_type" | "column_id" | "mensalidade_mes" | "custom_service">)[];

  const now = new Date();
  const month = monthOverride ?? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const rows = withQuota.map((client) => ({
    client,
    progress: quotaProgress(
      quotas.filter((q) => q.client_id === client.id),
      cards.filter((card) => card.client_id === client.id),
      columns,
      month
    ),
  }));
  return { clients, services: (serviceRows ?? []) as { id: string; name: string }[], quotas, rows };
}
