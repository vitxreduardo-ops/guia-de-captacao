"use client";

import { QuotaBar } from "@/components/admin/QuotaBar";
import type { BacklogCard, BacklogColumn } from "@/lib/backlogTypes";
import { QUOTA_ITEM_LABELS, quotaSlotForCard, type ClientQuota } from "@/lib/quotas";

/**
 * Onde este card cai na cota do cliente no mês dele: frase e barra. Calculado
 * com o cliente e o formato que a tela mostra agora, não só os gravados.
 */
export function CardQuota({
  card,
  clientId,
  format,
  quotas,
  boardCards,
  columns,
  className = "",
}: {
  card: BacklogCard;
  clientId: string | null;
  format: BacklogCard["format"];
  quotas: ClientQuota[];
  boardCards: BacklogCard[];
  columns: Pick<BacklogColumn, "id" | "billable">[];
  className?: string;
}) {
  const billable = new Set(columns.filter((c) => c.billable).map((c) => c.id));
  const slot = quotaSlotForCard(quotas, boardCards, { ...card, client_id: clientId, format }, billable);
  if (!slot) return null;

  // Card com 3 vídeos ocupa 3 posições: da nth até end.
  const end = slot.nth + (slot.size ?? 1) - 1;
  const pos = end > slot.nth ? `${slot.nth}ª a ${end}ª` : `${slot.nth}ª`;
  const over = end > slot.qty;
  const last = end === slot.qty;
  return (
    <div
      role="status"
      className={`${className} rounded-md px-2.5 py-2 text-xs ${
        over ? "bg-red-50 text-red-700" : last ? "bg-amber-50 text-amber-800" : "bg-neutral-100 text-neutral-600"
      }`}
    >
      <p>
        {QUOTA_ITEM_LABELS[slot.item] ?? (slot.item.startsWith("t:") ? slot.item.slice(2) : "Serviço")} do mês:{" "}
        {over
          ? `${end > slot.nth ? "estas são" : "esta é"} a ${pos} e a cota é ${slot.qty}. Passa da cota (+${end - Math.max(slot.nth - 1, slot.qty)} extra).`
          : last
            ? `${pos} de ${slot.qty}. Fecha a cota.`
            : `${pos} de ${slot.qty}. Faltam ${slot.qty - end} depois.`}
      </p>
      <QuotaBar done={slot.done} pending={slot.pending} qty={slot.qty} />
    </div>
  );
}
