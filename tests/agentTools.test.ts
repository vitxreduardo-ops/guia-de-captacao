import { describe, expect, it } from "vitest";
import { AGENT_TOOLS } from "@/lib/agent/tools";
import { resolveContract, resolveDeadline } from "@/lib/agent/tools/tasks";
import { ToolInputError } from "@/lib/agent/validate";

// O modo strict da OpenAI recusa o esquema inteiro (e o agente para) se um
// campo não estiver em `required`; pega aqui, não em produção.
describe("ferramentas do agente", () => {
  it("nomes únicos", () => {
    const names = AGENT_TOOLS.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it.each(AGENT_TOOLS.map((t) => [t.name, t] as const))("%s: esquema strict", (_name, tool) => {
    const { properties, required, additionalProperties } = tool.parameters;
    expect(additionalProperties).toBe(false);
    expect([...required].sort()).toEqual(Object.keys(properties).sort());
    expect(tool.description.length).toBeGreaterThan(20);
  });

  it("toda ferramenta de alteração tem tópico de destino", () => {
    for (const tool of AGENT_TOOLS.filter((t) => t.kind === "write")) expect(tool.topic).toBeTruthy();
  });
});

describe("resolveContract", () => {
  it("mensal sem valor", () => {
    expect(resolveContract("entregas", "mensal", null)).toEqual({ contract_type: "mensal", unit_price_cents: null });
  });
  it("freela com valor em vários formatos", () => {
    expect(resolveContract("entregas", "freela", "R$ 1.200,50")).toEqual({ contract_type: "freela", unit_price_cents: 120050 });
    expect(resolveContract("entregas", "freela", 500)).toEqual({ contract_type: "freela", unit_price_cents: 50000 });
  });
  it("sem contrato em entregas pergunta", () => {
    expect(() => resolveContract("entregas", null, null)).toThrow(/incluso no mensal/);
  });
  it("freela sem valor ou com zero pede o valor", () => {
    expect(() => resolveContract("entregas", "freela", null)).toThrow(ToolInputError);
    expect(() => resolveContract("entregas", "freela", "0")).toThrow(ToolInputError);
  });
  it("mensal com valor é recusado", () => {
    expect(() => resolveContract("entregas", "mensal", "500")).toThrow(/não leva valor/);
  });
  it("Backlog da Tatu não tem contrato nem valor", () => {
    expect(resolveContract("instagram", null, null)).toEqual({ contract_type: null, unit_price_cents: null });
    expect(() => resolveContract("instagram", "freela", "500")).toThrow(ToolInputError);
  });
});

describe("resolveDeadline", () => {
  it("entrega de cliente sem prazo pergunta a data", () => {
    expect(() => resolveDeadline("entregas", null)).toThrow(/data da entrega/);
  });
  it("com prazo devolve a data", () => {
    expect(resolveDeadline("entregas", "2026-12-24")).toBe("2026-12-24");
  });
  it("Backlog da Tatu aceita sem prazo", () => {
    expect(resolveDeadline("instagram", null)).toBeNull();
  });
});
