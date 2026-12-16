import { quotaSlotForCard, type ClientQuota, type QuotaSlot } from "@/lib/quotas";
import type { BacklogCard } from "@/lib/backlogTypes";

/** Contrato fixo de um cliente (tabela recurring_clients). */
export interface ContratoFixo {
  clientId: string;
  cents: number;
  /** Dia do vencimento, 1 a 31; em mês curto vale o último dia. */
  dia: number;
  inicio?: string | null;
  fim?: string | null;
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** Mês corrente em Brasília, `AAAA-MM`. */
export function mesAtual(agora = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).format(agora).slice(0, 7);
}

/** "Mensalidade de dezembro" para `2026-12`. */
export function tituloMensalidade(mes: string) {
  return `Mensalidade de ${MESES[Number(mes.slice(5, 7)) - 1]}`;
}

/** Vencimento no mês `AAAA-MM`, no dia do contrato (ou no último dia do mês). */
export function vencimento(mes: string, dia: number) {
  const ultimo = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate();
  return `${mes}-${String(Math.min(dia, ultimo)).padStart(2, "0")}`;
}

/** Contratos que valem em algum dia do mês `AAAA-MM`. */
export function contratosDoMes(contratos: ContratoFixo[], mes: string) {
  const primeiro = `${mes}-01`;
  const ultimo = vencimento(mes, 31);
  return contratos.filter((c) => (!c.inicio || c.inicio <= ultimo) && (!c.fim || c.fim >= primeiro));
}

/** Dentro da cota do contrato fixo: a peça já está paga pela mensalidade. */
export function inclusoNoContrato(slot: QuotaSlot | null) {
  return !!slot && slot.nth + (slot.size ?? 1) - 1 <= slot.qty;
}

/** Card sem valor porque a mensalidade do contrato já cobre: mostra o selo "Incluso no contrato". */
export function cardIncluso(quotas: ClientQuota[], cards: BacklogCard[], card: BacklogCard) {
  if (card.unit_price_cents !== 0 || card.mensalidade_mes) return false;
  // Marcado à mão ("Incluso no contrato" = mensal sem valor) ou dentro da cota.
  return card.contract_type === "mensal" || inclusoNoContrato(quotaSlotForCard(quotas, cards, card));
}
