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

  const over = slot.nth > slot.qty;
  const last = slot.nth === slot.qty;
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
          ? `esta é a ${slot.nth}ª e a cota é ${slot.qty}. Passa da cota (+${slot.nth - slot.qty} extra).`
          : last
            ? `${slot.nth} de ${slot.qty}. Esta é a última da cota.`
            : `${slot.nth} de ${slot.qty}. Faltam ${slot.qty - slot.nth} depois desta.`}
      </p>
      <QuotaBar done={slot.done} pending={slot.pending} qty={slot.qty} />
    </div>
  );
}
