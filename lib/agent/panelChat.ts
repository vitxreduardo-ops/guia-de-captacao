import "server-only";
import { createHash } from "node:crypto";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { runAgent } from "@/lib/agent/core";
import { callResponses } from "@/lib/agent/openai";
import { AGENT_TOOLS, toolByName } from "@/lib/agent/tools";
import { todayKey } from "@/lib/agent/tools/tasks";
import { PermissionError } from "@/lib/agent/permissions";
import { ToolInputError } from "@/lib/agent/validate";
import type { TelegramActor } from "@/lib/telegram/identity";
import type { UserRole } from "@/lib/users";

// Chat da home do painel. Independente do Telegram: tabelas próprias
// (panel_*) e a pessoa é a que está logada no painel.

const WINDOW_MS = 2 * 60 * 60 * 1000;
const MAX_MESSAGES = 12;
const MAX_TEXT = 4000;
const TTL_MINUTES = Number(process.env.TELEGRAM_ACTION_TTL_MINUTES) || 15;

export type ChatMessage = { role: "user" | "assistant"; content: string };
export type ChatTurn =
  | { kind: "reply"; text: string }
  | { kind: "confirm"; actionId: string; summary: string };

/** Texto pronto pro modelo, ou null se não há o que enviar. */
export function cleanChatText(text: string): string | null {
  const t = text.trim();
  return t ? t.slice(0, MAX_TEXT) : null;
}

/** Quem está logado, relido do banco. Cliente do portal não usa o chat. */
export async function panelActor(userId: string): Promise<TelegramActor | null> {
  const { data, error } = await getSupabaseServerClient()
    .from("users")
    .select("id, username, role, allowed_sections, allowed_client_ids")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  const u = data as {
    id: string;
    username: string;
    role: UserRole;
    allowed_sections: string[] | null;
    allowed_client_ids: string[] | null;
  } | null;
  if (!u || u.role === "client") return null;
  return {
    userId: u.id,
    username: u.username,
    role: u.role,
    allowedSections: u.allowed_sections ?? null,
    allowedClientIds: u.allowed_client_ids ?? null,
  };
}

export async function chatHistory(actor: TelegramActor): Promise<ChatMessage[]> {
  const { data, error } = await getSupabaseServerClient()
    .from("panel_conversations")
    .select("role, content")
    .eq("user_id", actor.userId)
    .gt("created_at", new Date(Date.now() - WINDOW_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(MAX_MESSAGES);
  if (error) throw error;
  return ((data ?? []) as ChatMessage[]).reverse();
}

async function saveTurn(userId: string, user: string, assistant: string) {
  const { error } = await getSupabaseServerClient()
    .from("panel_conversations")
    .insert([
      { user_id: userId, role: "user", content: user.slice(0, MAX_TEXT) },
      { user_id: userId, role: "assistant", content: assistant.slice(0, MAX_TEXT) },
    ]);
  if (error) throw error;
}

async function audit(e: {
  userId: string;
  operation: string;
  params: unknown;
  outcome: "done" | "failed" | "cancelled" | "denied";
  detail?: string;
  actionId: string;
}) {
  const { error } = await getSupabaseServerClient().from("agent_audit_log").insert({
    user_id: e.userId,
    source: "painel",
    operation: e.operation,
    params: e.params ?? {},
    outcome: e.outcome,
    detail: e.detail ?? "",
    pending_action_id: e.actionId,
  });
  if (error) console.error("[chat] auditoria", error.message);
}

export async function chatSend(actor: TelegramActor, raw: string): Promise<ChatTurn> {
  const text = cleanChatText(raw);
  if (!text) return { kind: "reply", text: "Escreva alguma coisa para eu poder ajudar." };

  let result;
  try {
    result = await runAgent({
      actor,
      text,
      history: await chatHistory(actor),
      where: "chat da home do painel",
      today: todayKey(),
      tools: AGENT_TOOLS,
      callModel: callResponses,
    });
  } catch (error) {
    console.error("[chat] agente", error instanceof Error ? error.message : error);
    return { kind: "reply", text: "Não consegui falar com a IA agora. Tente de novo em instantes." };
  }

  if (result.kind === "reply") {
    await saveTurn(actor.userId, text, result.text);
    return { kind: "reply", text: result.text };
  }

  const minute = Math.floor(Date.now() / 60_000);
  const key = `${actor.userId}:${createHash("sha1").update(`${text}:${minute}`).digest("hex")}:${result.tool.name}`;
  const supabase = getSupabaseServerClient();
  const row = {
    user_id: actor.userId,
    operation: result.tool.name,
    params: result.params,
    summary: result.summary,
    idempotency_key: key,
    expires_at: new Date(Date.now() + TTL_MINUTES * 60_000).toISOString(),
  };
  const { data, error } = await supabase
    .from("panel_pending_actions")
    .upsert(row, { onConflict: "idempotency_key", ignoreDuplicates: true })
    .select("id")
    .maybeSingle();
  if (error) throw error;
  let actionId = data?.id as string | undefined;
  if (!actionId) {
    const { data: existing, error: e2 } = await supabase
      .from("panel_pending_actions")
      .select("id")
      .eq("idempotency_key", key)
      .single();
    if (e2) throw e2;
    actionId = existing.id as string;
  }
  await saveTurn(actor.userId, text, `[Prévia enviada, aguardando Confirmar]\n${result.summary}`);
  return { kind: "confirm", actionId, summary: result.summary };
}

/**
 * Confirmar ou cancelar. O `update ... where status = 'pending'` é a trava:
 * dois cliques não executam duas vezes, e só quem pediu consegue.
 */
export async function chatResolve(
  actor: TelegramActor,
  actionId: string,
  decision: "confirm" | "cancel"
): Promise<{ text: string; closed: boolean }> {
  const supabase = getSupabaseServerClient();
  const { data: row, error } = await supabase
    .from("panel_pending_actions")
    .update({ status: decision === "confirm" ? "executing" : "cancelled" })
    .eq("id", actionId)
    .eq("status", "pending")
    .eq("user_id", actor.userId)
    .gt("expires_at", new Date().toISOString())
    .select("*")
    .maybeSingle();
  if (error) throw error;

  if (!row) {
    const { data: cur } = await supabase
      .from("panel_pending_actions")
      .select("status, user_id")
      .eq("id", actionId)
      .maybeSingle();
    if (!cur || cur.user_id !== actor.userId) return { text: "Não achei essa ação.", closed: false };
    if (cur.status === "pending") {
      await supabase.from("panel_pending_actions").update({ status: "expired" }).eq("id", actionId).eq("status", "pending");
      return { text: "Essa prévia expirou. Nada foi alterado; peça de novo.", closed: true };
    }
    return {
      text: cur.status === "done" ? "Isso já foi feito." : cur.status === "cancelled" ? "Isso já foi cancelado." : "Já estou cuidando disso.",
      closed: false,
    };
  }

  const finish = async (status: "done" | "failed" | "cancelled", result: string) => {
    await supabase
      .from("panel_pending_actions")
      .update({ status, result, finished_at: new Date().toISOString() })
      .eq("id", actionId);
    await audit({ userId: actor.userId, operation: row.operation, params: row.params, outcome: status, detail: result, actionId });
    return { text: result, closed: true };
  };

  if (decision === "cancel") return finish("cancelled", "Cancelado. Nada foi alterado.");

  try {
    // Permissão relida agora, não a de quando a prévia foi feita.
    const fresh = await panelActor(actor.userId);
    if (!fresh) throw new PermissionError("Seu acesso mudou. Nada foi alterado.");
    const tool = toolByName(row.operation);
    if (!tool || tool.kind !== "write") throw new Error(`Operação desconhecida: ${row.operation}`);
    return await finish("done", await tool.execute(fresh, row.params));
  } catch (e) {
    const known = e instanceof PermissionError || e instanceof ToolInputError;
    if (!known) console.error("[chat] execução", e instanceof Error ? e.message : e);
    return finish("failed", known ? (e as Error).message : "Deu erro no meio da execução. Confira no painel antes de pedir de novo.");
  }
}
