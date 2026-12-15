import { describe, expect, it } from "vitest";
import { cardIncluso, contratosDoMes, inclusoNoContrato, tituloMensalidade, vencimento } from "@/lib/mensalidade";
import { quotaProgress } from "@/lib/quotas";

const contrato = { clientId: "c", cents: 150000, dia: 10, inicio: "2026-11-15", fim: null };

describe("mensalidade do contrato fixo", () => {
  it("vence no dia do contrato e no último dia em mês curto", () => {
    expect(vencimento("2026-12", 10)).toBe("2026-12-10");
    expect(vencimento("2027-02", 31)).toBe("2027-02-28");
  });

  it("título com o nome do mês", () => {
    expect(tituloMensalidade("2026-12")).toBe("Mensalidade de dezembro");
  });

  it("vale só nos meses do contrato", () => {
    expect(contratosDoMes([contrato], "2026-10")).toHaveLength(0);
    expect(contratosDoMes([contrato], "2026-11")).toHaveLength(1);
    expect(contratosDoMes([{ ...contrato, fim: "2026-11-30" }], "2026-12")).toHaveLength(0);
  });

  it("dentro da cota é incluso; passou da cota cobra", () => {
    const slot = { item: "card", qty: 4, done: 0, pending: 4 };
    expect(inclusoNoContrato({ ...slot, nth: 4 })).toBe(true);
    expect(inclusoNoContrato({ ...slot, nth: 5 })).toBe(false);
    expect(inclusoNoContrato(null)).toBe(false);
  });

  it("o card da mensalidade não gasta cota", () => {
    const base = { service_id: null, format: "card" as const, post_date: null, created_at: "2026-12-01T00:00:00Z", contract_type: null, column_id: "feito" };
    const rows = quotaProgress([{ item: "card", qty: 4 }], [base, { ...base, mensalidade_mes: "2026-12-01" }], [{ id: "feito", billable: true }], "2026-12");
    expect(rows[0].done).toBe(1);
  });

  it("selo incluso: valor zero e dentro da cota", () => {
    const quotas = [{ client_id: "c", item: "card", qty: 1 }];
    const base = { id: "a", client_id: "c", service_id: null, format: "card", post_date: "2026-12-10", created_at: "2026-12-01", contract_type: null, column_id: "x", unit_price_cents: 0 } as never;
    expect(cardIncluso(quotas, [], base)).toBe(true);
    expect(cardIncluso(quotas, [], { ...(base as object), unit_price_cents: 5000 } as never)).toBe(false);
  });
});
