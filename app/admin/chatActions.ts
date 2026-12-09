"use server";

import { requireTeam } from "@/lib/session";
import {
  chatHistory,
  chatResolve,
  chatSend,
  panelActor,
  type ChatMessage,
  type ChatTurn,
} from "@/lib/agent/panelChat";

async function actor() {
  const session = await requireTeam();
  const a = await panelActor(session.userId);
  if (!a) throw new Error("Sem acesso.");
  return a;
}

export async function sendChatMessage(text: string): Promise<ChatTurn> {
  return chatSend(await actor(), String(text ?? ""));
}

export async function resolveChatAction(
  actionId: string,
  decision: "confirm" | "cancel"
): Promise<{ text: string; closed: boolean }> {
  return chatResolve(await actor(), String(actionId), decision === "confirm" ? "confirm" : "cancel");
}

export async function loadChatHistory(): Promise<ChatMessage[]> {
  return chatHistory(await actor());
}
