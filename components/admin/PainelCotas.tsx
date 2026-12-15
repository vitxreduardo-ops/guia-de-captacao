"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  QUOTA_FORMAT_ITEMS,
  QUOTA_ITEM_LABELS,
  type ClientQuota,
  type QuotaProgress,
} from "@/lib/quotas";
import { QuotaBar } from "@/components/admin/QuotaBar";
import { saveQuotasAction } from "@/components/admin/quotaActions";

type Named = { id: string; name: string };

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

function status(row: QuotaProgress) {
  if (row.extra > 0) return { text: `passou ${row.extra}`, tone: "bg-red-50 text-red-700" };
  if (row.done >= row.qty) return { text: "completo", tone: "bg-green-50 text-green-700" };
  return { text: `faltam ${row.qty - row.done}`, tone: "bg-amber-50 text-amber-800" };
}

/**
 * Cartão do Painel: cotas do mês que pedem atenção (passou ou faltam) e o
 * cadastro das cotas por cliente. Quem está completo vira uma linha só.
 */
export function PainelCotas({
  rows,
  clients,
  services,
  quotas,
  month,
  showAll = false,
  nav,
}: {
  rows: { client: Named; progress: QuotaProgress[] }[];
  clients: Named[];
  services: Named[];
  quotas: ClientQuota[];
  /** `YYYY-MM` mostrado; sem ele, o mês corrente. */
  month?: string;
  /** Na aba Cotas lista todos os clientes; no Painel, só os que pedem atenção. */
  showAll?: boolean;
  nav?: { prev: string; next: string };
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [editId, setEditId] = useState("");

  const itemLabel = (item: string) =>
    QUOTA_ITEM_LABELS[item] ?? (item.startsWith("t:") ? item.slice(2) : null) ?? services.find((s) => `s:${s.id}` === item)?.name ?? "Serviço";

  // Passou da cota primeiro, depois os que ainda faltam; completo fica de fora.
  const monthIndex = month ? Number(month.slice(5, 7)) - 1 : new Date().getMonth();
  const attention = rows
    .map(({ client, progress }) => ({
      client,
      progress,
      over: progress.some((row) => row.extra > 0),
      open: progress.some((row) => row.done < row.qty),
    }))
    .filter((row) => showAll || row.over || row.open)
    .sort((a, b) => Number(b.over) - Number(a.over));
  const inOrder = rows.length - attention.length;

  const own = quotas.filter((q) => q.client_id === editId);
  const qtyOf = (item: string) => own.find((q) => q.item === item)?.qty ?? "";

  function edit(clientId: string) {
    setEditId(clientId);
    dialog.current?.showModal();
  }

  return (
    <section aria-labelledby="cotas-titulo" className="rounded-lg border border-neutral-200 bg-white p-4">
      <div className="mb-3 flex items-center gap-2">
        <h2 id="cotas-titulo" className="text-sm font-semibold text-neutral-900">
          Cotas de {MONTHS[monthIndex]}{month ? ` ${month.slice(0, 4)}` : ""}
          {attention.length > 0 ? (
            <span className="font-normal text-neutral-500">{showAll ? "" : ` · ${attention.length} pedem atenção`}</span>
          ) : null}
        </h2>
        {nav ? (
          <div className="flex items-center text-sm">
            <Link href={nav.prev} aria-label="Mês anterior" className="rounded-md px-2 py-1 hover:bg-neutral-100">←</Link>
            <Link href={nav.next} aria-label="Próximo mês" className="rounded-md px-2 py-1 hover:bg-neutral-100">→</Link>
          </div>
        ) : null}
        <button type="button" onClick={() => edit("")} className="ml-auto rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50 pointer-coarse:min-h-11">
          + Cadastrar
        </button>
      </div>

      {rows.length === 0 ? (
        <p className="py-4 text-sm text-neutral-500">Nenhuma cota cadastrada. Use “+ Cadastrar” para começar.</p>
      ) : attention.length === 0 ? (
        <p className="py-4 text-sm text-neutral-500">Todas as cotas do mês estão completas.</p>
      ) : (
        <ul className="divide-y divide-neutral-100">
          {attention.map(({ client, progress }) => (
            <li key={client.id} className="py-3 text-sm">
              <button type="button" onClick={() => edit(client.id)} title="Editar cota" className="truncate text-left font-medium text-neutral-900 hover:underline">
                {client.name}
              </button>
              <div className="mt-1.5 grid gap-x-8 gap-y-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 16rem), 1fr))" }}>
                {progress.map((row) => {
                  const st = status(row);
                  return (
                    <div key={row.item}>
                      <div className="flex items-baseline justify-between gap-2 tabular-nums">
                        <span className="truncate text-neutral-700">
                          {itemLabel(row.item)} <strong className="font-medium">{row.done} de {row.qty}</strong>
                        </span>
                        <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-xs ${st.tone}`}>{st.text}</span>
                      </div>
                      <QuotaBar done={row.done} pending={row.pending} qty={row.qty} />
                      <p className="mt-1 h-4 text-xs text-neutral-500">{row.pending > 0 ? `${row.pending} em andamento` : ""}</p>
                    </div>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      )}
      {inOrder > 0 && attention.length > 0 ? (
        <p className="mt-2 text-xs text-neutral-500">{inOrder === 1 ? "1 cliente está" : `${inOrder} clientes estão`} com a cota completa.</p>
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
            {own.filter((q) => q.item.startsWith("s:") || q.item.startsWith("t:")).map((q) => (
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
            <div className="flex items-center gap-2">
              <input name="new_text" placeholder="+ Escreva o serviço (ex.: Motion)" aria-label="Serviço escrito" className="min-w-0 flex-1 rounded-lg border border-neutral-300 px-2 py-1" />
              <input type="number" min={1} name="new_text_qty" defaultValue={1} aria-label="Quantidade do serviço escrito" className="w-16 rounded-lg border border-neutral-300 px-2 py-1 text-right" />
            </div>
          </div>
          <p className="text-xs text-neutral-500">Campo vazio ou 0 remove a cota. Carrossel conta como card. Serviço escrito conta os cards com o mesmo serviço.</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => dialog.current?.close()} className="rounded-lg px-3 py-2 hover:bg-neutral-100">Cancelar</button>
            <button type="submit" disabled={!editId} className="rounded-lg bg-neutral-900 px-4 py-2 font-semibold text-white disabled:opacity-40">Salvar</button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
