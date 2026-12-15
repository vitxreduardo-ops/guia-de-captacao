import "server-only";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type { ClientQuota } from "@/lib/quotas";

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
