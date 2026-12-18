import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ getSupabaseServerClient: () => ({}) }));

import {
  chunkRange,
  dailySeries,
  monthLabel,
  metricsToken,
  monthOptions,
  monthRange,
  parseMetricsToken,
  parsePeriodo,
  pctChange,
  periodRange,
  secretsMatch,
} from "@/lib/instagramMetricas";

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
            : { select: () => ({ eq: () => ({ gte: () => ({ lt: () => ({ order: async () => ({ data: [] }) }) }) }) }) },
      }),
    }));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: false, status: 400, json: async () => ({ error: { message: "(#10) Application does not have permission" } }) }))
    );
    const { loadMetrics, periodRange } = await import("@/lib/instagramMetricas");
    const r = await loadMetrics("c1", periodRange(30));
    expect(r.status).toBe("sem-permissao");
    vi.unstubAllGlobals();
  });
});

const DAY = 86400;
const agora = new Date("2026-12-17T15:00:00Z"); // 17/12 em Brasília

describe("monthRange", () => {
  it("dois meses fechados usam o mês inteiro de cada um", () => {
    const r = monthRange("2026-10", "2026-09", agora);
    expect((r.until - r.since) / DAY).toBe(31);
    expect((r.prevUntil - r.prevSince) / DAY).toBe(30);
    expect(r.cutDays).toBeNull();
  });
  it("mês em andamento corta os dois nos mesmos dias já passados", () => {
    const r = monthRange("2026-12", "2026-11", agora);
    expect(r.cutDays).toBe(16); // 1 a 16 de dezembro, dia 17 ainda não fechou
    expect((r.until - r.since) / DAY).toBe(16);
    expect((r.prevUntil - r.prevSince) / DAY).toBe(16);
  });
  it("vira o ano: dezembro termina em 1º de janeiro", () => {
    const r = monthRange("2026-12", "2026-11", new Date("2027-01-20T12:00:00Z"));
    expect(new Date(r.until * 1000).toISOString()).toBe("2027-01-01T03:00:00.000Z");
  });
});

describe("parsePeriodo", () => {
  it("padrão é 30 dias", () => expect(parsePeriodo({}, agora)).toMatchObject({ kind: "dias", days: 30 }));
  it("mês sem contra compara com o mês anterior", () =>
    expect(parsePeriodo({ mes: "2026-01" }, agora)).toMatchObject({ kind: "meses", a: "2026-01", b: "2025-12" }));
  it("lixo na URL cai no padrão", () => {
    expect(parsePeriodo({ mes: "2026-13" }, agora)).toMatchObject({ kind: "dias", days: 30 });
    expect(parsePeriodo({ mes: "2026-05", contra: "2026-05" }, agora)).toMatchObject({ b: "2026-04" });
  });
});

describe("chunkRange e monthOptions", () => {
  it("90 dias viram 3 fatias de 30", () => expect(chunkRange(0, 90 * DAY)).toHaveLength(3));
  it("31 dias viram 30 + 1", () => {
    const f = chunkRange(0, 31 * DAY);
    expect(f.map(([a, b]) => (b - a) / DAY)).toEqual([30, 1]);
  });
  it("12 meses do atual para trás, virando o ano", () => {
    const o = monthOptions(new Date("2026-02-10T12:00:00Z"));
    expect(o).toHaveLength(12);
    expect(o[0].value).toBe("2026-02");
    expect(o[2].value).toBe("2025-12");
    expect(o[0].label).toBe("fevereiro de 2026");
  });
});

describe("dailySeries", () => {
  it("uma posição por dia, null onde falta linha", () => {
    const since = monthRange("2026-10", "2026-09", agora).since;
    const row = { day: "2026-10-02", followers: null, reach: 5, views: 0, interactions: 0, profileViews: 7, linkTaps: 1 };
    const s = dailySeries([row], since, since + 3 * DAY, (r) => r.profileViews);
    expect(s).toEqual([
      { day: "2026-10-01", value: null },
      { day: "2026-10-02", value: 7 },
      { day: "2026-10-03", value: null },
    ]);
  });
  it("monthLabel", () => expect(monthLabel("2026-03")).toBe("março de 2026"));
});
