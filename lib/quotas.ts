import { formatFromText, type BacklogCard, type BacklogColumn } from "@/lib/backlogTypes";
import type { CardItem } from "@/lib/cardItems";

/** Tipos de cota por formato. Carrossel entra em "card": cada um vale 1. */
export const QUOTA_FORMAT_ITEMS = ["reel", "card", "foto", "story"] as const;

export const QUOTA_ITEM_LABELS: Record<string, string> = {
  reel: "Vídeos",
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

/** Freela e o card da mensalidade não gastam cota. */
function foraDaCota(card: { contract_type: BacklogCard["contract_type"]; mensalidade_mes?: string | null }) {
  return card.contract_type === "freela" || !!card.mensalidade_mes;
}

/** Serviço escrito à mão: "Motion", "motion " e "Mótion" são o mesmo. */
export function normalizeServiceText(text: string) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/\s+/g, " ");
}

/** Nome de cota de serviço escrito à mão (planejamento, institucional, motion...). */
export const textQuotaItem = (text: string) => `t:${text.trim().replace(/\s+/g, " ")}`;

/**
 * Cota que um card consome: a do serviço do catálogo; senão a do serviço
 * escrito no card; senão a do formato.
 */
export function quotaItemFor(card: Pick<BacklogCard, "service_id" | "format"> & { custom_service?: string | null; format_custom?: string | null }, items: Set<string>) {
  // Serviço escrito ou nome do formato "Outro": os dois podem casar com uma cota escrita.
  const written = [card.custom_service, card.format === "outro" ? card.format_custom : null]
    .filter((t): t is string => !!t?.trim())
    .map(normalizeServiceText);
  const candidates = [
    card.service_id ? `s:${card.service_id}` : null,
    [...items].find((item) => item.startsWith("t:") && written.includes(normalizeServiceText(item.slice(2)))) ?? null,
    card.format === "carrossel" ? "card" : card.format,
  ];
  return candidates.find((item): item is string => item !== null && items.has(item)) ?? null;
}

/**
 * Cada item do card gasta cota pela quantidade dele (3 vídeos = 3). Card antigo
 * sem itens vale 1, como sempre valeu.
 */
function quotaUnits<C extends Pick<BacklogCard, "service_id" | "format"> & { custom_service?: string | null; format_custom?: string | null; items?: CardItem[] | null }>(card: C) {
  if (!card.items?.length) return [{ ...card, weight: 1 }];
  const many = card.items.length > 1;
  return card.items.map((item) => ({
    ...card,
    service_id: item.service_id,
    custom_service: item.service_id ? null : item.name,
    // Com vários itens, cada um vale pelo próprio nome ("Vídeo" = reel), não
    // pelo formato do card; senão o planejamento contaria como vídeo.
    ...(many ? formatFromText(item.name) : {}),
    weight: item.quantity,
  }));
}

/** Progresso de um cliente num mês (`YYYY-MM`): data da entrega; sem ela, mês de criação do card. */
export function quotaProgress(
  quotas: Pick<ClientQuota, "item" | "qty">[],
  cards: (Pick<BacklogCard, "service_id" | "format" | "post_date" | "created_at" | "contract_type" | "column_id" | "mensalidade_mes"> & { custom_service?: string | null; format_custom?: string | null; items?: CardItem[] | null })[],
  columns: Pick<BacklogColumn, "id" | "billable">[],
  month: string
): QuotaProgress[] {
  const billable = new Set(columns.filter((column) => column.billable).map((column) => column.id));
  const items = new Set(quotas.map((quota) => quota.item));
  const count = new Map<string, { done: number; pending: number }>();

  for (const card of cards) {
    if (foraDaCota(card) || !(card.post_date ?? card.created_at).startsWith(month)) continue;
    for (const unit of quotaUnits(card)) {
      const item = quotaItemFor(unit, items);
      if (!item) continue;
      const bucket = count.get(item) ?? { done: 0, pending: 0 };
      if (billable.has(card.column_id)) bucket.done += unit.weight;
      else bucket.pending += unit.weight;
      count.set(item, bucket);
    }
  }

  return quotas.map(({ item, qty }) => {
    const { done = 0, pending = 0 } = count.get(item) ?? {};
    return { item, qty, done, pending, extra: Math.max(0, done - qty) };
  });
}

export interface QuotaSlot {
  item: string;
  qty: number;
  /** Posição deste card na cota do mês, pela ordem de criação (o 4º de 4). */
  nth: number;
  /** Cards do mês (este incluído) já em coluna de entrega concluída. */
  done: number;
  /** Cards do mês (este incluído) ainda no caminho. */
  pending: number;
  /** Quantas unidades da cota este card gasta (3 vídeos = 3). */
  size?: number;
}

/**
 * Onde um card cai na cota do cliente no mês dele, contando os outros cards
 * (entregues ou não). `null` quando o cliente não tem cota para este card.
 */
export function quotaSlotForCard(
  quotas: Pick<ClientQuota, "client_id" | "item" | "qty">[],
  cards: (Pick<BacklogCard, "id" | "client_id" | "service_id" | "format" | "post_date" | "created_at" | "contract_type" | "column_id" | "mensalidade_mes"> & { custom_service?: string | null; format_custom?: string | null; items?: CardItem[] | null })[],
  card: Pick<BacklogCard, "id" | "client_id" | "service_id" | "format" | "post_date" | "created_at" | "contract_type" | "column_id" | "mensalidade_mes"> & { custom_service?: string | null; format_custom?: string | null; items?: CardItem[] | null },
  billable: Set<string> = new Set()
): QuotaSlot | null {
  if (!card.client_id || foraDaCota(card)) return null;
  const own = quotas.filter((quota) => quota.client_id === card.client_id);
  const items = new Set(own.map((quota) => quota.item));
  // ponytail: card com itens de cotas diferentes mostra só a do primeiro item.
  const self = quotaUnits(card).map((unit) => ({ unit, item: quotaItemFor(unit, items) })).find((u) => u.item);
  if (!self?.item) return null;
  const item = self.item;
  const size = quotaUnits(card).filter((unit) => quotaItemFor(unit, items) === item).reduce((n, u) => n + u.weight, 0);
  const month = (card.post_date ?? card.created_at).slice(0, 7);
  const mine = cards
    .filter(
      (other) =>
        other.id !== card.id &&
        other.client_id === card.client_id &&
        !foraDaCota(other) &&
        (other.post_date ?? other.created_at).startsWith(month)
    )
    .map((other) => ({
      other,
      weight: quotaUnits(other).filter((unit) => quotaItemFor(unit, items) === item).reduce((n, u) => n + u.weight, 0),
    }))
    .filter((o) => o.weight > 0);
  const sum = (list: typeof mine) => list.reduce((n, o) => n + o.weight, 0);
  const done = sum(mine.filter((o) => billable.has(o.other.column_id))) + (billable.has(card.column_id) ? size : 0);
  return {
    item,
    qty: own.find((quota) => quota.item === item)!.qty,
    // A cota vai sendo ocupada na ordem de criação dos cards.
    nth:
      sum(mine.filter(({ other: o }) => o.created_at < card.created_at || (o.created_at === card.created_at && o.id < card.id))) + 1,
    done,
    pending: sum(mine) + size - done,
    size,
  };
}
