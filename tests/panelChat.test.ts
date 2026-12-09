import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/server", () => ({ getSupabaseServerClient: () => ({}) }));
import { cleanChatText } from "@/lib/agent/panelChat";

describe("cleanChatText", () => {
  it("apara espaços", () => expect(cleanChatText("  oi ")).toBe("oi"));
  it("vazio vira null", () => expect(cleanChatText("   ")).toBeNull());
  it("corta em 4000", () => expect(cleanChatText("a".repeat(5000))?.length).toBe(4000));
});
