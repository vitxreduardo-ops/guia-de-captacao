"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, X } from "lucide-react";
import {
  loadChatHistory,
  resolveChatAction,
  sendChatMessage,
} from "@/app/admin/chatActions";

type Item =
  | { id: number; kind: "text"; role: "user" | "assistant"; text: string }
  | {
      id: number;
      kind: "confirm";
      actionId: string;
      summary: string;
      state: "open" | "busy" | "closed";
      result?: string;
    };

const PREVIEW_MARK = /^\[Prévia enviada[^\]]*\]\n/;

/**
 * Chat da home: cria entregas por frase. Começa fechado, só o ícone do robô
 * no canto; o painel flutua por cima da página (nada muda de lugar ao abrir)
 * e tem tamanho fixo, com a conversa rolando por dentro.
 */
export function HomeChat() {
  const [open, setOpen] = useState(false);
  const loaded = useRef(false);
  const [items, setItems] = useState<Item[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const nextId = useRef(1);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  type NewItem = Item extends infer T
    ? T extends Item
      ? Omit<T, "id">
      : never
    : never;
  const add = (item: NewItem) =>
    setItems((prev) => [...prev, { ...item, id: nextId.current++ } as Item]);

  // O histórico só é buscado na primeira vez que abre.
  useEffect(() => {
    if (!open || loaded.current) return;
    loaded.current = true;
    loadChatHistory()
      .then((history) =>
        setItems((prev) => [
          ...history.map((m) => ({
            id: nextId.current++,
            kind: "text" as const,
            role: m.role,
            text: m.content.replace(PREVIEW_MARK, ""),
          })),
          ...prev,
        ])
      )
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [items, open]);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const value = text.trim();
    if (!value || sending) return;
    setText("");
    setSending(true);
    add({ kind: "text", role: "user", text: value });
    try {
      const turn = await sendChatMessage(value);
      if (turn.kind === "reply")
        add({ kind: "text", role: "assistant", text: turn.text });
      else
        add({
          kind: "confirm",
          actionId: turn.actionId,
          summary: turn.summary,
          state: "open",
        });
    } catch {
      add({
        kind: "text",
        role: "assistant",
        text: "Algo deu errado. Tente de novo.",
      });
    } finally {
      setSending(false);
      input.current?.focus();
    }
  }

  async function decide(
    item: Extract<Item, { kind: "confirm" }>,
    decision: "confirm" | "cancel",
  ) {
    const patch = (p: Partial<typeof item>) =>
      setItems((prev) =>
        prev.map((i) => (i.id === item.id ? ({ ...i, ...p } as Item) : i)),
      );
    patch({ state: "busy" });
    try {
      const r = await resolveChatAction(item.actionId, decision);
      patch({ state: r.closed ? "closed" : "open", result: r.text });
    } catch {
      patch({ state: "open", result: "Algo deu errado. Tente de novo." });
    }
  }

  return (
    <>
      <section
        aria-labelledby="chat-titulo"
        hidden={!open}
        className="fixed right-4 bottom-20 z-40 flex h-[min(30rem,calc(100dvh-7rem))] w-[min(24rem,calc(100vw-2rem))] flex-col rounded-lg border border-neutral-200 bg-white p-4 shadow-lg"
      >
        <div className="mb-2 flex items-center justify-between">
          <h2 id="chat-titulo" className="text-sm font-medium text-neutral-900">
            Pedir pro Tatu Agent
          </h2>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Fechar o chat"
            className="flex size-7 items-center justify-center rounded text-neutral-600 transition-transform hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:outline-none active:scale-90 pointer-coarse:size-11"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <div
          ref={list}
          role="log"
          aria-live="polite"
          className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1"
        >
          {items.length === 0 ? (
            <p className="text-sm text-neutral-500">
              Ex.: “entrega de reels do cliente Fulano até sexta”. Eu pergunto o
              que faltar.
            </p>
          ) : null}
          {items.map((item) =>
            item.kind === "text" ? (
              <p
                key={item.id}
                className={`max-w-[85%] rounded-lg px-3 py-2 text-sm whitespace-pre-line ${
                  item.role === "user"
                    ? "ml-auto bg-(--tatu-ink) text-white"
                    : "bg-neutral-100 text-neutral-900"
                }`}
              >
                {item.text}
              </p>
            ) : (
              <div
                key={item.id}
                className="max-w-[85%] rounded-lg border border-neutral-300 px-3 py-2 text-sm"
              >
                <p className="whitespace-pre-line text-neutral-900">
                  {item.summary}
                </p>
                {item.state === "closed" ? (
                  <p className="mt-2 font-medium text-neutral-900">
                    {item.result}
                  </p>
                ) : (
                  <>
                    {item.result ? (
                      <p className="mt-2 text-red-700">{item.result}</p>
                    ) : null}
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        disabled={item.state === "busy"}
                        onClick={() => decide(item, "confirm")}
                        className="rounded-md bg-(--tatu-ink) px-3 py-1.5 text-xs font-medium text-white transition-transform hover:bg-(--tatu-ink)/90 focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2 focus-visible:outline-none active:scale-[0.97] disabled:opacity-50"
                      >
                        CONFIRMAR
                      </button>
                      <button
                        type="button"
                        disabled={item.state === "busy"}
                        onClick={() => decide(item, "cancel")}
                        className="rounded-md border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-900 transition-transform hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2 focus-visible:outline-none active:scale-[0.97] disabled:opacity-50"
                      >
                        CANCELAR
                      </button>
                    </div>
                  </>
                )}
              </div>
            ),
          )}
          {sending ? (
            <p className="text-sm text-neutral-500">Pensando…</p>
          ) : null}
        </div>

        <form onSubmit={send} className="mt-2 flex gap-2">
          <input
            ref={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={4000}
            aria-label="Mensagem para o Tatu Agent"
            placeholder="O que você precisa?"
            className="min-w-0 flex-1 rounded-md border border-neutral-300 px-3 py-2 text-sm placeholder:text-neutral-500 focus-visible:border-neutral-500 focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2 focus-visible:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !text.trim()}
            className="shrink-0 rounded-md bg-(--tatu-ink) px-3 py-2 text-sm font-medium text-white transition-transform hover:bg-(--tatu-ink)/90 focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2 focus-visible:outline-none active:scale-[0.97] disabled:opacity-50"
          >
            Enviar
          </button>
        </form>
      </section>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={
          open ? "Fechar o chat do Tatu Agent" : "Abrir o chat do Tatu Agent"
        }
        className="fixed right-4 bottom-4 z-40 flex size-12 items-center justify-center rounded-full bg-(--tatu-ink) text-white shadow-lg transition-transform hover:bg-(--tatu-ink)/90 focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2 focus-visible:outline-none active:scale-95"
      >
        {open ? (
          <X className="size-5" aria-hidden />
        ) : (
          <Bot className="size-6" aria-hidden />
        )}
      </button>
    </>
  );
}
