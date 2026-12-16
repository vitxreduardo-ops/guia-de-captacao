import { describe, expect, it } from "vitest";
import { cardItemsOf, cleanCardItems, summarizeCardItems } from "@/lib/cardItems";
import { formatFromText } from "@/lib/backlogTypes";
import { quotaProgress, quotaSlotForCard } from "@/lib/quotas";
import { inclusoNoContrato } from "@/lib/mensalidade";

const video = { service_id: "s1", name: "Vídeo", quantity: 3, unit_price_cents: 40000 };
const plan = { service_id: null, name: "Planejamento", quantity: 1, unit_price_cents: 50000 };

describe("itens da entrega", () => {
  it("soma o total e descreve os itens", () => {
    const s = summarizeCardItems([video, plan], false);
    expect(s.unit_price_cents).toBe(170000);
    expect(s.quantity).toBe(1);
    expect(s.custom_service).toBe("3× Vídeo + 1× Planejamento");
  });
  it("um item mantém quantidade e valor unitário", () => {
    const s = summarizeCardItems([video], false);
    expect([s.quantity, s.unit_price_cents, s.custom_service, s.service_id]).toEqual([3, 40000, null, "s1"]);
  });
  it("incluso zera todos os itens", () => {
    const s = summarizeCardItems([video, plan], true);
    expect(s.unit_price_cents).toBe(0);
    expect(s.items?.every((i) => i.unit_price_cents === 0)).toBe(true);
  });
  it("tira linhas vazias e quantidade inválida", () => {
    expect(cleanCardItems([{ name: " " }, { name: "Motion", quantity: -2, unit_price_cents: 1.5 }])).toEqual([
      { service_id: null, name: "Motion", quantity: 1, unit_price_cents: null },
    ]);
  });
  it("card antigo vira uma linha", () => {
    expect(cardItemsOf({ service_id: null, custom_service: "Motion", quantity: 2, unit_price_cents: 100 })).toEqual([
      { service_id: null, name: "Motion", quantity: 2, unit_price_cents: 100 },
    ]);
  });
});

describe("formato escrito", () => {
  it("vídeo e reels viram reel; o resto vira outro", () => {
    expect(formatFromText("Vídeo").format).toBe("reel");
    expect(formatFromText("reels").format).toBe("reel");
    expect(formatFromText("Carrossel").format).toBe("carrossel");
    expect(formatFromText(" Planejamento ")).toEqual({ format: "outro", format_custom: "Planejamento" });
  });
});

describe("cota por item", () => {
  const base = { client_id: "c", format: "reel" as const, post_date: "2026-12-10", contract_type: "mensal" as const, column_id: "x", mensalidade_mes: null };
  const a = { ...base, id: "a", created_at: "2026-12-01", service_id: null, custom_service: null, items: [{ ...video, service_id: null, quantity: 3 }, plan] };
  const b = { ...base, id: "b", created_at: "2026-12-02", service_id: null, custom_service: null, items: null };
  const quotas = [{ client_id: "c", item: "reel", qty: 4 }, { client_id: "c", item: "t:Planejamento", qty: 1 }];

  it("3 vídeos gastam 3 da cota", () => {
    const p = quotaProgress(quotas, [a, b], [], "2026-12");
    expect(p.find((q) => q.item === "reel")?.pending).toBe(4);
    expect(p.find((q) => q.item === "t:Planejamento")?.pending).toBe(1);
  });
  it("card de 3 cabe se começa na 1ª de 4; o seguinte é a 4ª", () => {
    const sa = quotaSlotForCard(quotas, [a, b], a);
    expect([sa?.nth, sa?.size, inclusoNoContrato(sa)]).toEqual([1, 3, true]);
    expect(quotaSlotForCard(quotas, [a, b], b)?.nth).toBe(4);
  });
});
