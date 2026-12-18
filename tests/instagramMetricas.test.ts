import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ getSupabaseServerClient: () => ({}) }));

import { metricsToken, parseMetricsToken, pctChange, periodRange, secretsMatch } from "@/lib/instagramMetricas";

describe("pctChange", () => {
  it("calcula a variação", () => expect(pctChange(110, 100)).toBe(10));
  it("queda é negativa", () => expect(pctChange(90, 100)).toBe(-10));
  it("anterior 0 ou ausente vira null", () => {
    expect(pctChange(5, 0)).toBeNull();
    expect(pctChange(5, null)).toBeNull();
    expect(pctChange(5, undefined)).toBeNull();
  });
});

describe("token do link", () => {
  it("ida e volta", () => {
    const t = metricsToken("c-1", "abc123");
    expect(parseMetricsToken(t)).toEqual({ clientId: "c-1", secret: "abc123" });
  });
  it("lixo vira null", () => {
    expect(parseMetricsToken("abc")).toBeNull();
    expect(parseMetricsToken(".x")).toBeNull();
    expect(parseMetricsToken("x.")).toBeNull();
  });
  it("secretsMatch compara igual, diferente e tamanhos distintos", () => {
    expect(secretsMatch("abc", "abc")).toBe(true);
    expect(secretsMatch("abc", "abd")).toBe(false);
    expect(secretsMatch("abc", "abcd")).toBe(false);
  });
});

describe("periodRange", () => {
  it("período e anterior são adjacentes e do mesmo tamanho", () => {
    const r = periodRange(7, new Date("2026-12-17T15:00:00Z"));
    expect(r.until - r.since).toBe(7 * 86400);
    expect(r.prevUntil).toBe(r.since);
    expect(r.prevUntil - r.prevSince).toBe(7 * 86400);
  });
  it("termina na meia-noite de Brasília de hoje", () => {
    const r = periodRange(30, new Date("2026-12-17T15:00:00Z"));
    expect(new Date(r.until * 1000).toISOString()).toBe("2026-12-17T03:00:00.000Z");
  });
});

describe("loadMetrics", () => {
  it("erro de permissão da API vira sem-permissao", async () => {
    vi.resetModules();
    const update = vi.fn(() => ({ eq: vi.fn() }));
    vi.doMock("@/lib/supabase/server", () => ({
      getSupabaseServerClient: () => ({
        from: (t: string) =>
          t === "instagram_accounts"
            ? {
                select: () => ({
                  eq: () => ({
                    maybeSingle: async () => ({
                      data: { ig_user_id: "1", access_token: "t", username: "x", insights_ok: false },
                    }),
                  }),
                }),
                update,
              }
            : { select: () => ({ eq: () => ({ gte: () => ({ order: async () => ({ data: [] }) }) }) }) },
      }),
    }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 400, json: async () => ({ error: { message: "(#10) Application does not have permission" } }) }))
    );
    const { loadMetrics } = await import("@/lib/instagramMetricas");
    const r = await loadMetrics("c1", 30);
    expect(r.status).toBe("sem-permissao");
    vi.unstubAllGlobals();
  });
});
