import type { BacklogCard, BacklogColumn } from "@/lib/backlogTypes";

/** Tipos de cota por formato. Carrossel entra em "card": cada um vale 1. */
export const QUOTA_FORMAT_ITEMS = ["reel", "card", "foto", "story"] as const;

export const QUOTA_ITEM_LABELS: Record<string, string> = {
  reel: "Reels",
  card: "Cards e carrosséis",
  foto: "Fotos",
  story: "Stories",
};

export interface ClientQuota {
  client_id: string;
  item: string;
  qty: number;
}

export interface QuotaProgress {
  item: string;
  qty: number;
  /** Cards do mês já em coluna de entrega concluída (faturável). */
  done: number;
  /** Cards do mês ainda no caminho. */
  pending: number;
  /** Quanto passou do contratado, contando só o que já foi entregue. */
  extra: number;
}

/** Cota que um card consome: a do serviço, se houver; senão a do formato. */
export function quotaItemFor(card: Pick<BacklogCard, "service_id" | "format">, items: Set<string>) {
  const candidates = [
    card.service_id ? `s:${card.service_id}` : null,
    card.format === "carrossel" ? "card" : card.format,
  ];
  return candidates.find((item): item is string => item !== null && items.has(item)) ?? null;
}

/** Progresso de um cliente num mês (`YYYY-MM`): data da entrega; sem ela, mês de criação do card. */
export function quotaProgress(
  quotas: Pick<ClientQuota, "item" | "qty">[],
  cards: Pick<BacklogCard, "service_id" | "format" | "post_date" | "created_at" | "contract_type" | "column_id">[],
  columns: Pick<BacklogColumn, "id" | "billable">[],
  month: string
): QuotaProgress[] {
  const billable = new Set(columns.filter((column) => column.billable).map((column) => column.id));
  const items = new Set(quotas.map((quota) => quota.item));
  const count = new Map<string, { done: number; pending: number }>();

  for (const card of cards) {
    if (card.contract_type === "freela" || !(card.post_date ?? card.created_at).startsWith(month)) continue;
    const item = quotaItemFor(card, items);
    if (!item) continue;
    const bucket = count.get(item) ?? { done: 0, pending: 0 };
    if (billable.has(card.column_id)) bucket.done += 1;
    else bucket.pending += 1;
    count.set(item, bucket);
  }

  return quotas.map(({ item, qty }) => {
    const { done = 0, pending = 0 } = count.get(item) ?? {};
    return { item, qty, done, pending, extra: Math.max(0, done - qty) };
  });
}
