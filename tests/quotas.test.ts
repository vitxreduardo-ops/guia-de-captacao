import { describe, expect, it } from "vitest";
import { quotaProgress, quotaSlotForCard } from "@/lib/quotas";

const columns = [
  { id: "feito", billable: true },
  { id: "fazendo", billable: false },
];
const card = (over: object) => ({
  service_id: null,
  format: "reel" as const,
  post_date: "2026-12-10" as string | null,
  created_at: "2026-12-01T10:00:00Z",
  contract_type: "mensal" as "mensal" | "freela" | null,
  column_id: "feito",
  ...over,
});

describe("quotaProgress", () => {
  it("conta entregue, em andamento e excedente", () => {
    const cards = [card({}), card({}), card({}), card({ column_id: "fazendo" })];
    const [reel] = quotaProgress([{ item: "reel", qty: 2 }], cards, columns, "2026-12");
    expect(reel).toMatchObject({ done: 3, pending: 1, extra: 1 });
  });

  it("carrossel e card contam juntos, 1 cada", () => {
    const cards = [card({ format: "card" }), card({ format: "carrossel" })];
    const [c] = quotaProgress([{ item: "card", qty: 4 }], cards, columns, "2026-12");
    expect(c.done).toBe(2);
  });

  it("ignora outro mês, freela e formato sem cota", () => {
    const cards = [
      card({ post_date: "2026-11-30" }),
      card({ contract_type: "freela" }),
      card({ format: "foto" }),
    ];
    const [reel] = quotaProgress([{ item: "reel", qty: 4 }], cards, columns, "2026-12");
    expect(reel).toMatchObject({ done: 0, pending: 0 });
  });

  it("card sem contract_type conta na cota", () => {
    const [reel] = quotaProgress([{ item: "reel", qty: 4 }], [card({ contract_type: null })], columns, "2026-12");
    expect(reel.done).toBe(1);
  });

  it("sem data de entrega, conta no mês de criação", () => {
    const cards = [card({ post_date: null }), card({ post_date: null, created_at: "2026-11-30T10:00:00Z" })];
    const [reel] = quotaProgress([{ item: "reel", qty: 4 }], cards, columns, "2026-12");
    expect(reel.done).toBe(1);
  });

  it("serviço com cota própria vence o formato", () => {
    const cards = [card({ service_id: "plan" })];
    const out = quotaProgress(
      [{ item: "s:plan", qty: 1 }, { item: "reel", qty: 4 }],
      cards,
      columns,
      "2026-12"
    );
    expect(out.map((o) => o.done)).toEqual([1, 0]);
  });
});

describe("serviço escrito à mão", () => {
  it("card com o mesmo serviço escrito conta na cota dele, sem ligar pra acento e caixa", () => {
    const cards = [card({ custom_service: "Mótion " }), card({ custom_service: "planejamento" }), card({})];
    const rows = quotaProgress([{ item: "t:Motion", qty: 2 }, { item: "reel", qty: 4 }], cards, columns, "2026-12");
    expect(rows.map((r) => r.done)).toEqual([1, 2]);
  });
});

describe("quotaSlotForCard", () => {
  const quotas = [{ client_id: "c1", item: "reel", qty: 2 }];
  const mk = (id: string, over: object = {}) => ({ ...card({}), id, client_id: "c1", ...over });

  it("diz a posição do card na cota do mês", () => {
    const slot = quotaSlotForCard(quotas, [mk("a"), mk("b")], mk("b"), new Set(["feito"]));
    expect(slot).toMatchObject({ item: "reel", qty: 2, nth: 2, done: 2, pending: 0 });
  });

  it("passa da cota quando já há outros no limite", () => {
    const slot = quotaSlotForCard(quotas, [mk("a"), mk("b"), mk("c")], mk("c"));
    expect(slot?.nth).toBe(3);
  });

  it("ocupa a cota na ordem de criação: o card mais antigo é o 1º", () => {
    const old = mk("z", { created_at: "2026-12-01T09:00:00Z" });
    expect(quotaSlotForCard(quotas, [mk("a"), mk("b")], old)?.nth).toBe(1);
  });

  it("não conta outro mês nem outro cliente; sem cota devolve null", () => {
    const cards = [mk("a", { post_date: "2026-11-10" }), mk("b", { client_id: "c2" }), mk("c")];
    expect(quotaSlotForCard(quotas, cards, mk("c"))?.nth).toBe(1);
    expect(quotaSlotForCard(quotas, cards, mk("c", { format: "foto" }))).toBeNull();
  });
});

describe("formato Outro", () => {
  it("o nome escrito do formato conta na cota escrita igual", () => {
    const rows = quotaProgress(
      [{ item: "t:Planejamento", qty: 1 }],
      [card({ format: "outro", format_custom: "planejamento" })],
      columns,
      "2026-12"
    );
    expect(rows[0].done).toBe(1);
  });
});
