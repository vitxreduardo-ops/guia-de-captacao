// Tatu Agent Core: independe do Telegram. Recebe quem pede, o texto e a
// conversa recente; consulta o que precisar pelas ferramentas e devolve uma
// resposta ou uma prévia de alteração (que só roda depois do Confirmar).
//
// O modelo nunca toca no banco: só escolhe ferramenta e argumentos, e cada
// argumento é validado de novo em `prepare`/`run`.

import type { AgentTool, WriteTool } from "@/lib/agent/types";
import type { HubTopic } from "@/lib/telegram/topics";
import type { TelegramActor } from "@/lib/telegram/identity";
import { ToolInputError } from "@/lib/agent/validate";
import { PermissionError } from "@/lib/agent/permissions";

export type ResponseItem = Record<string, unknown> & { type?: string };
export type CallModel = (body: { instructions: string; input: ResponseItem[]; tools: unknown[] }) => Promise<ResponseItem[]>;

export interface AgentContext {
  actor: TelegramActor;
  text: string;
  history: { role: "user" | "assistant"; content: string }[];
  /** Onde a conversa acontece, ex.: "tópico 01 — Referências do grupo Tatu | HUB". */
  where: string;
  today: string;
  tools: AgentTool[];
  callModel: CallModel;
}

export type AgentResult = (
  | { kind: "reply"; text: string }
  | { kind: "confirm"; tool: WriteTool; summary: string; params: Record<string, unknown> }
) & {
  /** Ferramentas que rodaram, na ordem: decidem o tópico da resposta. */
  used: AgentTool[];
};

/**
 * Tópico do assunto: o da alteração, se houver; senão o da última consulta.
 * null = conversa sem ferramenta (pergunta de volta, cumprimento): a resposta
 * fica onde a pessoa escreveu.
 */
export function replyTopic(result: AgentResult): HubTopic | null {
  if (result.kind === "confirm") return result.tool.topic ?? null;
  for (let i = result.used.length - 1; i >= 0; i--) {
    if (result.used[i].topic) return result.used[i].topic!;
  }
  return null;
}

const MAX_STEPS = 6;

export function instructions(ctx: Pick<AgentContext, "actor" | "where" | "today">): string {
  return [
    "Você é o Tatu Agent, assistente operacional da Tatu Estúdio Criativo (estúdio de foto, vídeo e social media).",
    `Quem fala: ${ctx.actor.username} (${ctx.actor.role}). Onde: ${ctx.where}. Hoje: ${ctx.today} (America/Sao_Paulo).`,
    "",
    "Regras:",
    "- Responda em português do Brasil, curto e organizado, em texto simples (sem Markdown, sem asteriscos).",
    "- Dados só vêm das ferramentas. Nunca invente cliente, tarefa, protocolo, data, número ou pessoa. Se uma ferramenta não trouxer, diga que não encontrou.",
    "- Protocolo de OS tem 8 dígitos (CCCC TTTT). Quem gera é o sistema; nunca proponha um.",
    "- Se o pedido estiver incompleto ou ambíguo (qual cliente, o que fazer), pergunte antes de chamar uma ferramenta de alteração.",
    "- Ferramentas de alteração não gravam: geram uma prévia que a pessoa confirma num botão. Nunca diga que algo foi feito.",
    "- Datas relativas (amanhã, sexta) viram AAAA-MM-DD a partir de hoje.",
    "- Para uma OS, mostre uma linha por campo: OS, Cliente, Tarefa, Responsável, Prazo, Status.",
    "- Para listas, uma linha por item: OS · tarefa · cliente · prazo. Diga o total quando passar do que mostrou.",
    "- Link para guardar: inspiração criativa de conteúdo (post, vídeo, campanha) é referência (save_reference); ferramenta, site ou tutorial útil à equipe é Biblioteca (save_library_link). No tópico 01 — Referências, link solto é referência; fora dele, se não estiver claro, pergunte qual dos dois.",
    "- Referência pode levar cliente; sem cliente vale como geral. Não invente tags nem título: sugira tags só pelo que a pessoa disse ou pelo conteúdo do link.",
    "- Entrega de cliente precisa de data: use a data que a pessoa disse na conversa (dia/mês sem ano = a próxima ocorrência a partir de hoje). Se citou mais de uma data, pergunte se quer um card por data. Sem data nenhuma, pergunte.",
    "- Cliente: o nome pode vir parcial (\"trigo e mel\"). Se a ferramenta devolver um cliente aproximado, pergunte \"É o <nome completo>?\" e só então chame de novo com o nome completo.",
    "- Entrega de cliente precisa de contrato: se a pessoa não disser, pergunte \"Incluso no mensal ou vai ter custo?\"; se tem custo e não disse o valor, pergunte o valor. Nunca invente valor. Backlog da Tatu não tem contrato nem valor.",
    "- Para mudar etapa, responsável ou prazo de uma OS existente use update_task com o protocolo. Se a pessoa não disser o protocolo, ache a OS antes (find_tasks) e confirme qual é.",
    "- Agenda: get_agenda e create_event valem só para a agenda de quem fala. Para criar compromisso falta dia e hora de início: pergunte. Não convide ninguém. Para 'horário livre', consulte get_agenda e diga os intervalos vazios você mesmo.",
    "- Pedidos de resumo, atrasos ou 'como está a semana': use get_summary e liste por grupo, sem inventar.",
    "- Pedidos fora do que as ferramentas cobrem: diga que ainda não consegue fazer isso por aqui.",
  ].join("\n");
}

function toolSpec(tool: AgentTool) {
  return { type: "function", name: tool.name, description: tool.description, parameters: tool.parameters, strict: true };
}

function outputText(items: ResponseItem[]): string {
  return items
    .filter((i) => i.type === "message")
    .flatMap((i) => (i.content as { type: string; text?: string }[]) ?? [])
    .filter((c) => c.type === "output_text")
    .map((c) => c.text ?? "")
    .join("\n")
    .trim();
}

function errorOutput(error: unknown): { erro: string } {
  if (error instanceof ToolInputError || error instanceof PermissionError) return { erro: error.message };
  console.error("[agent] ferramenta", error instanceof Error ? error.message : error);
  return { erro: "Falha interna ao consultar. Diga à pessoa que não deu pra consultar agora." };
}

export async function runAgent(ctx: AgentContext): Promise<AgentResult> {
  const input: ResponseItem[] = [
    ...ctx.history.map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: ctx.text.slice(0, 4000) },
  ];
  const tools = ctx.tools.map(toolSpec);
  const used: AgentTool[] = [];

  for (let step = 0; step < MAX_STEPS; step++) {
    const output = await ctx.callModel({ instructions: instructions(ctx), input, tools });
    const calls = output.filter((i) => i.type === "function_call");
    if (!calls.length) {
      return { kind: "reply", text: outputText(output) || "Não consegui responder agora. Pode repetir?", used };
    }
    // Com store:false o item de raciocínio não pode voltar sem o conteúdo
    // cifrado; as chamadas bastam pro modelo seguir de onde parou.
    input.push(...calls);

    for (const call of calls) {
      const tool = ctx.tools.find((t) => t.name === call.name);
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(String(call.arguments ?? "{}"));
      } catch {
        args = {};
      }
      let result: unknown;
      if (!tool) {
        result = { erro: "Ferramenta inexistente." };
      } else if (tool.kind === "write") {
        try {
          const prepared = await tool.prepare(ctx.actor, args);
          return { kind: "confirm", tool, summary: prepared.summary, params: prepared.params as Record<string, unknown>, used };
        } catch (error) {
          result = errorOutput(error);
        }
      } else {
        try {
          used.push(tool);
          result = await tool.run(ctx.actor, args);
        } catch (error) {
          result = errorOutput(error);
        }
      }
      input.push({ type: "function_call_output", call_id: call.call_id, output: JSON.stringify(result) });
    }
  }
  return { kind: "reply", text: "Esse pedido precisou de passos demais. Pode dividir em partes menores?", used };
}
