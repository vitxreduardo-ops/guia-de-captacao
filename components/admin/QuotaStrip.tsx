"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  BacklogCard,
  BacklogClientOption,
  BacklogColumn,
  ServiceOption,
} from "@/lib/backlogTypes";
import {
  QUOTA_FORMAT_ITEMS,
  QUOTA_ITEM_LABELS,
  quotaProgress,
  type ClientQuota,
  type QuotaProgress,
} from "@/lib/quotas";
import { saveQuotasAction } from "@/components/admin/quotaActions";

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

function monthKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function status(row: QuotaProgress) {
  if (row.extra > 0) return { text: `passou ${row.extra}`, tone: "text-red-600" };
  if (row.done >= row.qty) return { text: "completo", tone: "text-green-700" };
  return { text: `faltam ${row.qty - row.done}`, tone: "text-neutral-500" };
}

/**
 * Cota do mês por cliente, em cima do quadro de entregas. Conta os cards que
 * o quadro já tem em memória, então muda na hora em que o card troca de coluna.
 */
export function QuotaStrip({
  quotas,
  clients,
  services,
  cards,
  columns,
}: {
  quotas: ClientQuota[];
  clients: BacklogClientOption[];
  services: ServiceOption[];
  cards: BacklogCard[];
  columns: BacklogColumn[];
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(true);
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [editId, setEditId] = useState("");
  const month = monthKey(cursor);

  const itemLabel = (item: string) =>
    QUOTA_ITEM_LABELS[item] ?? services.find((s) => `s:${s.id}` === item)?.name ?? "Serviço";

  const rows = useMemo(
    () =>
      clients
        .filter((client) => quotas.some((q) => q.client_id === client.id))
        .map((client) => ({
          client,
          progress: quotaProgress(
            quotas.filter((q) => q.client_id === client.id),
            cards.filter((card) => card.client_id === client.id),
            columns,
            month
          ),
        })),
    [clients, quotas, cards, columns, month]
  );

  const own = quotas.filter((q) => q.client_id === editId);
  const qtyOf = (item: string) => own.find((q) => q.item === item)?.qty ?? "";

  function edit(clientId: string) {
    setEditId(clientId);
    dialog.current?.showModal();
  }

  return (
    <section className="mb-4 rounded-lg border border-neutral-200 bg-white" aria-label="Cotas do mês">
      <div className="flex items-center gap-2 px-3 py-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex items-center gap-2 text-sm font-semibold text-neutral-900"
        >
          <span aria-hidden className="text-neutral-400">{open ? "▾" : "▸"}</span>
          Cotas de {MONTHS[cursor.getMonth()]}
        </button>
        <div className="flex items-center text-sm">
          <button type="button" aria-label="Mês anterior" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} className="rounded-md px-2 py-1 hover:bg-neutral-100">←</button>
          <button type="button" aria-label="Próximo mês" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} className="rounded-md px-2 py-1 hover:bg-neutral-100">→</button>
        </div>
        <button type="button" onClick={() => edit("")} className="ml-auto rounded-md border border-neutral-300 px-3 py-1 text-sm font-medium hover:bg-neutral-50">
          + Cadastrar
        </button>
      </div>

      {open ? (
        // As linhas não dependem do mês, então a altura não muda ao navegar; com
        // muitos clientes a lista rola por dentro em vez de empurrar o quadro.
        <ul className="max-h-36 overflow-y-auto border-t border-neutral-100 px-3 py-1">
          {rows.length === 0 ? (
            <li className="py-3 text-sm text-neutral-500">Nenhum cliente com cota. Use “+ Cadastrar”.</li>
          ) : (
            rows.map(({ client, progress }) => (
              <li key={client.id} className="flex flex-wrap items-baseline gap-x-6 gap-y-1 py-1.5 text-sm">
                <button type="button" onClick={() => edit(client.id)} className="w-44 shrink-0 truncate text-left font-medium text-neutral-900 hover:underline" title="Editar cota">
                  {client.name}
                </button>
                {progress.map((row) => {
                  const s = status(row);
                  return (
                    <span key={row.item} className="tabular-nums text-neutral-700">
                      {itemLabel(row.item)} <strong>{row.done} de {row.qty}</strong>{" "}
                      <span className={s.tone}>· {s.text}</span>
                    </span>
                  );
                })}
              </li>
            ))
          )}
        </ul>
      ) : null}

      <dialog ref={dialog} className="m-auto w-[min(92vw,26rem)] rounded-xl border border-neutral-200 p-5 backdrop:bg-black/30">
        <form
          action={async (formData) => {
            await saveQuotasAction(formData);
            dialog.current?.close();
            router.refresh();
          }}
          className="grid gap-3 text-sm"
        >
          <h2 className="text-base font-semibold text-neutral-900">Cota mensal do cliente</h2>
          <select name="client_id" required value={editId} onChange={(e) => setEditId(e.target.value)} className="rounded-lg border border-neutral-300 px-2 py-2">
            <option value="" disabled>Escolha o cliente</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          {/* `key` recria os campos ao trocar de cliente, com os valores dele. */}
          <div key={editId} className="grid gap-2">
            {QUOTA_FORMAT_ITEMS.map((item) => (
              <label key={item} className="flex items-center justify-between gap-3">
                {QUOTA_ITEM_LABELS[item]}
                <input type="number" min={0} name={`q_${item}`} defaultValue={qtyOf(item)} placeholder="0" className="w-20 rounded-lg border border-neutral-300 px-2 py-1 text-right" />
              </label>
            ))}
            {own.filter((q) => q.item.startsWith("s:")).map((q) => (
              <label key={q.item} className="flex items-center justify-between gap-3">
                <span className="truncate">{itemLabel(q.item)}</span>
                <input type="number" min={0} name={`q_${q.item}`} defaultValue={q.qty} className="w-20 rounded-lg border border-neutral-300 px-2 py-1 text-right" />
              </label>
            ))}
            <div className="flex items-center gap-2">
              <select name="new_service" defaultValue="" className="min-w-0 flex-1 rounded-lg border border-neutral-300 px-2 py-1">
                <option value="">+ Serviço (ex.: Planejamento)</option>
                {services.filter((s) => !own.some((q) => q.item === `s:${s.id}`)).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <input type="number" min={1} name="new_service_qty" defaultValue={1} aria-label="Quantidade do serviço" className="w-16 rounded-lg border border-neutral-300 px-2 py-1 text-right" />
            </div>
          </div>
          <p className="text-xs text-neutral-500">Campo vazio ou 0 remove a cota. Carrossel conta como card.</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => dialog.current?.close()} className="rounded-lg px-3 py-2 hover:bg-neutral-100">Cancelar</button>
            <button type="submit" disabled={!editId} className="rounded-lg bg-neutral-900 px-4 py-2 font-semibold text-white disabled:opacity-40">Salvar</button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
