"use client";

import { confirmar } from "@/components/ConfirmHost";
import { BacklogInstagramTab } from "@/components/admin/BacklogInstagramTab";
import type { MediaState } from "@/components/admin/InstagramMediaPicker";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  BACKLOG_FORMATS,
  BACKLOG_FORMAT_LABELS,
  ENTREGA_FORMAT_LABELS,
  formatLabel,
  CONTRACT_TYPES,
  CONTRACT_TYPE_LABELS,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  type BacklogCard,
  type BacklogColumn,
  type BacklogActivity,
  type BacklogChecklistItem,
  type BacklogClientOption,
  type BacklogGuideOption,
  type BacklogUserOption,
  type ServiceOption,
  isoToBrasilia,
} from "@/lib/backlogTypes";
import { formatBRL, parseBRLToCents } from "@/lib/billingTypes";
import { cardItemsOf } from "@/lib/cardItems";
import { CardQuota } from "@/components/admin/CardQuota";
import type { ClientQuota } from "@/lib/quotas";
import {
  createBacklogChecklistItemAction,
  createBacklogNoteAction,
  deleteBacklogChecklistItemAction,
  renameBacklogChecklistItemAction,
  setBacklogChecklistItemDoneAction,
} from "@/app/admin/kanbanActions";

const inputClass =
  "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm focus:border-neutral-500 focus:outline-none";
const labelClass = "mb-1 block text-xs font-medium text-neutral-600";

/**
 * Checklist do material. Fica fora do `form` principal do drawer — cada item
 * grava na hora, e `form` dentro de `form` é HTML inválido.
 */
function ChecklistSection({
  cardId,
  items,
}: {
  cardId: string;
  items: BacklogChecklistItem[];
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingLabel, setEditingLabel] = useState("");

  const done = items.filter((item) => item.done).length;

  function startEdit(item: BacklogChecklistItem) {
    setEditingId(item.id);
    setEditingLabel(item.label);
  }

  function saveEdit() {
    const label = editingLabel.trim();
    const id = editingId;
    setEditingId(null);
    if (!id || !label) return;
    startTransition(() => renameBacklogChecklistItemAction(id, label));
  }

  function addItem() {
    const label = draft.trim();
    if (!label) return;
    startTransition(async () => {
      await createBacklogChecklistItemAction(cardId, label);
      setDraft("");
      inputRef.current?.focus();
    });
  }

  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <p className={labelClass + " mb-0"}>Checklist</p>
        {items.length > 0 ? (
          <span className="text-xs text-neutral-500">
            {done}/{items.length}
          </span>
        ) : null}
      </div>

      {items.length > 0 ? (
        <ul className="mb-2 flex flex-col gap-1">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex items-center gap-2 rounded-md border border-neutral-200 px-2 py-1.5"
            >
              <input
                type="checkbox"
                checked={item.done}
                disabled={pending}
                onChange={(event) => {
                  const next = event.target.checked;
                  startTransition(() =>
                    setBacklogChecklistItemDoneAction(item.id, next)
                  );
                }}
                className="h-4 w-4 shrink-0"
              />
              {editingId === item.id ? (
                <input
                  autoFocus
                  value={editingLabel}
                  onChange={(event) => setEditingLabel(event.target.value)}
                  onBlur={saveEdit}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      saveEdit();
                    } else if (event.key === "Escape") {
                      setEditingId(null);
                    }
                  }}
                  className="flex-1 rounded border border-neutral-300 px-1 py-0.5 text-sm focus:border-neutral-500 focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => startEdit(item)}
                  disabled={pending}
                  className={`flex-1 text-left text-sm ${
                    item.done
                      ? "text-neutral-400 line-through"
                      : "text-neutral-800"
                  }`}
                >
                  {item.label}
                </button>
              )}
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  startTransition(() =>
                    deleteBacklogChecklistItemAction(item.id)
                  )
                }
                aria-label={`Excluir "${item.label}"`}
                className="shrink-0 text-xs text-neutral-400 hover:text-red-600 disabled:opacity-50"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-2 text-xs text-neutral-500">
          Nenhuma tarefa ainda. Ex: roteirizar, captar, editar, agendar.
        </p>
      )}

      <div className="flex gap-1">
        <input
          ref={inputRef}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            // O drawer inteiro é um form: sem isso, Enter salvaria o card.
            if (event.key === "Enter") {
              event.preventDefault();
              addItem();
            }
          }}
          placeholder="Nova tarefa"
          disabled={pending}
          className={inputClass}
        />
        <button
          type="button"
          onClick={addItem}
          disabled={pending}
          aria-label="Adicionar tarefa"
          className="shrink-0 rounded-md border border-neutral-300 px-2.5 py-2 text-sm text-neutral-600 hover:bg-neutral-50 disabled:opacity-50"
        >
          +
        </button>
      </div>
    </div>
  );
}

function formatActivityDate(iso: string) {
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Histórico do material: movimentações, respostas de automação e comentários.
 * Fica fora do `form` principal pelo mesmo motivo do checklist.
 */
function ActivitySection({
  cardId,
  items,
  authorNameById,
  canComment,
}: {
  cardId: string;
  items: BacklogActivity[];
  authorNameById: Map<string, string>;
  canComment: boolean;
}) {
  const [draft, setDraft] = useState("");
  const [pending, startTransition] = useTransition();

  function addNote() {
    const message = draft.trim();
    if (!message) return;
    startTransition(async () => {
      await createBacklogNoteAction(cardId, message);
      setDraft("");
    });
  }

  return (
    <div>
      <p className={labelClass}>Atividade</p>

      {canComment ? (
        <div className="mb-2 flex gap-1">
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addNote();
              }
            }}
            placeholder="Escrever um comentário"
            disabled={pending}
            className={inputClass}
          />
          <button
            type="button"
            onClick={addNote}
            disabled={pending}
            aria-label="Adicionar comentário"
            className="shrink-0 rounded-md border border-neutral-300 px-2.5 py-2 text-sm text-neutral-600 hover:bg-neutral-50 disabled:opacity-50"
          >
            +
          </button>
        </div>
      ) : (
        <p className="mb-2 text-xs text-neutral-500">
          Comentário fica liberado a partir de Captado.
        </p>
      )}

      {items.length === 0 ? (
        <p className="text-xs text-neutral-500">Nada registrado ainda.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {items.map((item) => (
            <li key={item.id} className="text-xs text-neutral-700">
              <span
                className={
                  item.kind === "note" ? "text-neutral-900" : "text-neutral-600"
                }
              >
                {item.kind === "answer" ? "🗄 " : item.kind === "move" ? "↪ " : "💬 "}
                {item.message}
              </span>
              <span className="ml-1 text-neutral-400">
                {item.author_id
                  ? `${authorNameById.get(item.author_id) ?? "alguém"} · `
                  : ""}
                {formatActivityDate(item.created_at)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type ItemRow = { key: number; service_id: string | null; name: string; quantity: string; price: string };

const centsToField = (cents: number | null) => (cents === null ? "" : (cents / 100).toFixed(2).replace(".", ","));
const fieldToCents = (value: string) => (value.trim() ? parseBRLToCents(value) : 0);

/** De 12 meses atrás a 6 à frente, mais o mês já gravado se cair fora. */
function billingMonthOptions(current: string) {
  const now = new Date();
  const list: string[] = [];
  for (let offset = -12; offset <= 6; offset++) {
    const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    list.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  if (current && !list.includes(current)) list.push(current);
  return list.sort();
}

const monthName = (value: string) =>
  new Date(`${value}-15T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

/**
 * Cobrança da entrega: vários itens (serviço do catálogo ou escrito), total
 * somado. Escolher um serviço do catálogo só sugere o valor — o preço fica no
 * card, então mexer no catálogo depois não muda o que já foi lançado.
 */
function BillingFields({
  card,
  services,
  onTotal,
}: {
  card: BacklogCard;
  services: ServiceOption[];
  /** Total e "incluso" para o resumo da janela, sempre em dia com o que está digitado. */
  onTotal: (cents: number, incluso: boolean, lines: string[]) => void;
}) {
  // Peça mensal sem valor: a mensalidade do contrato já cobre.
  const startIncluso = card.contract_type === "mensal" && card.unit_price_cents === 0 && !card.mensalidade_mes;
  // Sem tipo escolhido, nenhum botão fica marcado e o salvar pede a escolha.
  const [tipo, setTipo] = useState<string>(startIncluso ? "incluso" : (card.contract_type ?? ""));
  const incluso = tipo === "incluso";
  const nextKey = useRef(0);
  const [rows, setRows] = useState<ItemRow[]>(() =>
    cardItemsOf(card, (id) => services.find((s) => s.id === id)?.name).map((item) => ({
      key: nextKey.current++,
      service_id: item.service_id,
      name: item.name,
      quantity: String(item.quantity),
      // Incluso guardado com 0: volta vazio se sair de "Incluso".
      price: startIncluso ? "" : centsToField(item.unit_price_cents),
    }))
  );
  const update = (key: number, patch: Partial<ItemRow>) =>
    setRows((list) => list.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const total = incluso
    ? 0
    : rows.reduce((sum, row) => sum + (Math.max(1, Math.floor(Number(row.quantity)) || 1)) * fieldToCents(row.price), 0);
  // Texto estável ("2× Vídeo"): evita avisar o resumo a cada render.
  const linesKey = JSON.stringify(
    rows
      .filter((row) => row.name.trim())
      .map((row) => `${Math.max(1, Math.floor(Number(row.quantity)) || 1)}× ${row.name.trim()}`)
  );
  useEffect(() => onTotal(total, incluso, JSON.parse(linesKey)), [total, incluso, linesKey, onTotal]);
  const savedMonth = card.billing_month?.slice(0, 7) ?? card.post_date?.slice(0, 7) ?? "";

  const tipos: { value: string; label: string; on: string }[] = [
    ...CONTRACT_TYPES.map((option) => ({ value: option, label: CONTRACT_TYPE_LABELS[option], on: "has-checked:border-neutral-900 has-checked:bg-neutral-900" })),
    { value: "incluso", label: "Incluso no contrato", on: "has-checked:border-emerald-700 has-checked:bg-emerald-700" },
  ];

  return (
    <div className="rounded-md border border-neutral-200 p-3">
      <p className={labelClass}>Tipo de contrato</p>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {tipos.map((option) => (
          <label
            key={option.value}
            className={`flex cursor-pointer items-center rounded-md border border-neutral-300 px-3 py-1.5 text-sm text-neutral-700 has-checked:text-white pointer-coarse:min-h-11 ${option.on}`}
          >
            <input
              type="radio"
              name="contract_type"
              value={option.value}
              required
              checked={tipo === option.value}
              onChange={() => setTipo(option.value)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>

      <p className={labelClass}>Itens</p>
      <datalist id="servicos-catalogo">
        {services.map((service) => (
          <option key={service.id} value={service.name}>
            {formatBRL(service.price_cents)}
          </option>
        ))}
      </datalist>
      <input
        type="hidden"
        name="items"
        value={JSON.stringify(
          rows.map(({ service_id, name, quantity, price }) => ({ service_id, name, quantity: Number(quantity), price }))
        )}
      />
      <div className="flex flex-col gap-1.5">
        <div className="grid grid-cols-[1fr_4rem_6.5rem_2rem] gap-1.5 text-[11px] font-medium text-neutral-500">
          <span>Serviço (escolha ou escreva)</span>
          <span>Qtd.</span>
          <span>Valor unit.</span>
          <span />
        </div>
        {rows.map((row) => (
          <div key={row.key} className="grid grid-cols-[1fr_4rem_6.5rem_2rem] gap-1.5">
            <input
              list="servicos-catalogo"
              aria-label="Serviço"
              required
              value={row.name}
              placeholder="Ex.: Vídeo, Planejamento"
              onChange={(event) => {
                const name = event.target.value;
                const service = services.find((s) => s.name.toLowerCase() === name.trim().toLowerCase());
                update(row.key, {
                  name,
                  service_id: service?.id ?? null,
                  ...(service && !row.price ? { price: centsToField(service.price_cents) } : {}),
                });
              }}
              className={inputClass}
            />
            <input
              type="number"
              min={1}
              step={1}
              aria-label="Quantidade"
              value={row.quantity}
              onChange={(event) => update(row.key, { quantity: event.target.value })}
              className={inputClass}
            />
            <input
              inputMode="decimal"
              aria-label="Valor unitário"
              placeholder="R$ 0,00"
              value={incluso ? "0,00" : row.price}
              disabled={incluso}
              required={!incluso}
              onChange={(event) => update(row.key, { price: event.target.value })}
              className={`${inputClass} disabled:bg-neutral-100 disabled:text-neutral-400`}
            />
            <button
              type="button"
              aria-label="Tirar item"
              disabled={rows.length === 1}
              onClick={() => setRows((list) => list.filter((r) => r.key !== row.key))}
              className="rounded-md text-lg text-neutral-400 hover:bg-neutral-200 hover:text-neutral-700 disabled:invisible"
            >
              ×
            </button>
          </div>
        ))}
        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            onClick={() =>
              setRows((list) => [...list, { key: nextKey.current++, service_id: null, name: "", quantity: "1", price: "" }])
            }
            className="rounded-md px-2 py-1 text-sm font-medium text-neutral-700 hover:bg-neutral-200 pointer-coarse:min-h-11"
          >
            + adicionar item
          </button>
          <p className="text-sm text-neutral-600">
            Total{" "}
            <span className={`font-semibold tabular-nums ${incluso ? "text-emerald-700" : "text-neutral-900"}`}>
              {incluso ? "Incluso" : formatBRL(total)}
            </span>
          </p>
        </div>
      </div>

      <label className="mt-3 block text-xs font-medium text-neutral-600">
        Cobrar no mês
        <select
          name="billing_month"
          required
          defaultValue={savedMonth}
          className={`mt-1 ${inputClass}`}
        >
          <option value="" disabled>
            Escolha o mês
          </option>
          {billingMonthOptions(savedMonth).map((month) => (
            <option key={month} value={month}>
              {monthName(month)}
            </option>
          ))}
        </select>
        <span className="mt-1 block font-normal text-neutral-500">
          Mês em que esta entrega entra no Financeiro.
        </span>
      </label>

      {/* Data e forma normalmente vêm do diálogo que aparece ao arrastar para
          Entregue; aqui elas existem para corrigir sem mover o card de novo. */}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="text-xs font-medium text-neutral-600">
          Prazo para o cliente pagar
          <input type="date" name="due_on" defaultValue={card.due_on ?? ""} className={`mt-1 ${inputClass}`} />
          <span className="mt-1 block font-normal text-neutral-500">Vazio = dia de pagamento do cliente.</span>
        </label>
        <label className="text-xs font-medium text-neutral-600">
          Dinheiro recebido em
          <input type="date" name="paid_at" defaultValue={card.paid_at ?? ""} className={`mt-1 ${inputClass}`} />
          <span className="mt-1 block font-normal text-neutral-500">Vazio = ainda a receber.</span>
        </label>
      </div>
      <label className="mt-2 block text-xs font-medium text-neutral-600">
        Forma de pagamento
        <select
          name="payment_method"
          defaultValue={card.payment_method ?? "none"}
          className={`mt-1 ${inputClass}`}
        >
          <option value="none">Não informada</option>
          {PAYMENT_METHODS.map((option) => (
            <option key={option} value={option}>
              {PAYMENT_METHOD_LABELS[option]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export function BacklogCardDrawer({
  card,
  checklist,
  activity,
  isFirstColumn,
  clients,
  guides,
  users,
  services = [],
  showBilling = false,
  quotas = [],
  boardCards = [],
  boardColumns = [],
  onClose,
  onSave,
  onDelete,
}: {
  card: BacklogCard;
  checklist: BacklogChecklistItem[];
  activity: BacklogActivity[];
  /** Na primeira coluna o material ainda é ideia — comentário só depois. */
  isFirstColumn: boolean;
  clients: BacklogClientOption[];
  guides: BacklogGuideOption[];
  users: BacklogUserOption[];
  services?: ServiceOption[];
  /** Cobrança só aparece no quadro de entregas. */
  showBilling?: boolean;
  /** Cotas e cards do quadro: o aviso mostra onde este card cai na cota. */
  quotas?: ClientQuota[];
  boardCards?: BacklogCard[];
  boardColumns?: BacklogColumn[];
  onClose: () => void;
  onSave: (formData: FormData) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const [tab, setTab] = useState<"entrega" | "financeiro" | "instagram">("entrega");
  const invalidSeen = useRef(false);
  const [money, setMoney] = useState<{ cents: number; incluso: boolean; lines: string[] }>({ cents: 0, incluso: false, lines: [] });
  const onTotal = useCallback((cents: number, incluso: boolean, lines: string[]) => setMoney({ cents, incluso, lines }), []);
  const STEPS = [
    ["entrega", "Dados da entrega"],
    ["financeiro", "Financeiro"],
    ["instagram", "Instagram"],
  ] as const;

  /** Painel em que um campo está; os painéis escondidos não mostram o aviso do navegador. */
  function showInvalid(field: HTMLElement) {
    const panel = field.closest<HTMLElement>('[role="tabpanel"]')?.id.replace("backlog-panel-", "");
    if (panel === "entrega" || panel === "financeiro" || panel === "instagram") flushSync(() => setTab(panel));
    (field as HTMLInputElement).reportValidity?.();
  }

  /** Avançar só depois que os campos da etapa atual estão válidos. */
  function goTo(next: (typeof STEPS)[number][0]) {
    const order = STEPS.map(([id]) => id);
    if (order.indexOf(next) > order.indexOf(tab)) {
      const bad = document.querySelector<HTMLElement>(`#backlog-panel-${tab} :invalid`);
      if (bad) return showInvalid(bad);
    }
    setTab(next);
  }
  // Formato, agendamento e data moram aqui porque as duas abas leem os mesmos.
  const [format, setFormat] = useState<string>(card.format);
  const [clientId, setClientId] = useState<string>(card.client_id ?? "none");
  const igLocked = card.ig_status === "publicando" || card.ig_status === "publicado";
  const [scheduled, setScheduled] = useState(card.ig_status === "agendado" || igLocked);
  const [publishAt, setPublishAt] = useState(
    card.ig_publish_at ? isoToBrasilia(card.ig_publish_at) : ""
  );
  const [media, setMedia] = useState<MediaState>({
    count: card.ig_media_urls.length,
    problem: null,
  });
  const [captionLength, setCaptionLength] = useState(card.caption.length);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Agendado com mídia ou data faltando: o servidor só jogaria um erro que
    // derruba a tela. Leva pra aba onde o motivo está escrito.
    if (showBilling && scheduled && !igLocked && (media.count === 0 || media.problem || !publishAt)) {
      setTab("instagram");
      return;
    }
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      await onSave(formData);
      onClose();
    });
  }

  /** Agenda ou cancela e já salva: um clique só, sem ir procurar o "Salvar". */
  function schedulePost(next: boolean) {
    flushSync(() => setScheduled(next));
    formRef.current?.requestSubmit();
  }

  async function handleDelete() {
    if (!(await confirmar(`Excluir "${card.title}"? Essa ação não pode ser desfeita.`, "Excluir"))) {
      return;
    }
    startTransition(async () => {
      await onDelete(card.id);
      onClose();
    });
  }

  const [captureDate, setCaptureDate] = useState(card.capture_date ?? "");

  const titleField = (
    <div>
      <label className={labelClass} htmlFor="backlog-title">
        Título
      </label>
      <input
        id="backlog-title"
        name="title"
        defaultValue={card.title}
        required
        className={inputClass}
      />
    </div>
  );

  const formatField = showBilling ? (
    <div>
      <label className={labelClass} htmlFor="backlog-format">
        Formato
      </label>
      {/* Escolhe da lista ou escreve (planejamento, motion...); o servidor
          traduz "Vídeo" para reel e o resto vira "outro". */}
      <input
        id="backlog-format"
        name="format_text"
        list="formatos-entrega"
        required
        defaultValue={formatLabel(card, true)}
        placeholder="Escolha ou escreva"
        className={inputClass}
      />
      <datalist id="formatos-entrega">
        {[...BACKLOG_FORMATS.map((f) => ENTREGA_FORMAT_LABELS[f]), "Planejamento", "Institucional", "Motion"].map((label) => (
          <option key={label} value={label} />
        ))}
      </datalist>
    </div>
  ) : (
    <div>
      <label className={labelClass} htmlFor="backlog-format">
        Formato
      </label>
      <select
        id="backlog-format"
        name="format"
        value={format}
        onChange={(event) => setFormat(event.target.value)}
        className={inputClass}
      >
        {BACKLOG_FORMATS.map((format) => (
          <option key={format} value={format}>
            {BACKLOG_FORMAT_LABELS[format]}
          </option>
        ))}
      </select>
    </div>
  );

  const backupField = (
    <div>
      <label className={labelClass} htmlFor="backlog-backup">
        Onde foi feito o backup
      </label>
      <input
        id="backlog-backup"
        name="backup_location"
        defaultValue={card.backup_location ?? ""}
        placeholder="Ex: HD Samsung T7 / pasta 14Bis"
        className={inputClass}
      />
    </div>
  );

  const assigneesField = (
    <div>
      <p className={labelClass}>Responsáveis</p>
      {/* Caixas em vez de select múltiplo: dá pra ver quem está marcado
          sem abrir nada, e funciona no toque. */}
      <div className="flex flex-wrap gap-1.5">
        {users.map((user) => (
          <label
            key={user.id}
            className="flex cursor-pointer items-center gap-1.5 rounded-md border border-neutral-300 px-2.5 py-1.5 text-sm text-neutral-700 has-checked:border-neutral-900 has-checked:bg-neutral-900 has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-neutral-900 has-focus-visible:ring-offset-1 pointer-coarse:min-h-11"
          >
            <input
              type="checkbox"
              name="assignee_ids"
              value={user.id}
              defaultChecked={card.assignee_ids.includes(user.id)}
              className="sr-only"
            />
            @{user.username}
          </label>
        ))}
      </div>
    </div>
  );

  const quotaNote = showBilling ? (
    <CardQuota
      card={card}
      clientId={clientId === "none" ? null : clientId}
      format={format as BacklogCard["format"]}
      quotas={quotas}
      boardCards={boardCards}
      columns={boardColumns}
      className="mb-3"
    />
  ) : null;

  const clientField = (
    <div>
      <label className={labelClass} htmlFor="backlog-client">
        Cliente
      </label>
      <select
        id="backlog-client"
        name="client_id"
        value={clientId}
        onChange={(event) => setClientId(event.target.value)}
        className={inputClass}
      >
        <option value="none">Sem cliente</option>
        {clients.map((client) => (
          <option key={client.id} value={client.id}>
            {client.name}
          </option>
        ))}
      </select>
    </div>
  );

  const guideField = (
    <div>
      <label className={labelClass} htmlFor="backlog-guide">
        Guia de captação
      </label>
      <select
        id="backlog-guide"
        name="guide_id"
        defaultValue={card.guide_id ?? "none"}
        className={inputClass}
      >
        <option value="none">Sem guia</option>
        {guides.map((guide) => (
          <option key={guide.id} value={guide.id}>
            {guide.title}
          </option>
        ))}
      </select>
    </div>
  );

  const driveField = (
    <div>
      <label className={labelClass} htmlFor="backlog-drive">
        Link do Drive
      </label>
      <input
        id="backlog-drive"
        name="drive_url"
        defaultValue={card.drive_url ?? ""}
        placeholder="drive.google.com/..."
        className={inputClass}
      />
    </div>
  );

  const coverField = (
    <div>
      <label className={labelClass} htmlFor="backlog-cover">
        Capa (link de imagem, opcional)
      </label>
      <input
        id="backlog-cover"
        name="cover_url"
        defaultValue={card.cover_url ?? ""}
        placeholder="https://..."
        className={inputClass}
      />
    </div>
  );

  const whatsappField = (
    <label className="flex items-center gap-2 rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-700">
      <input
        type="checkbox"
        name="sent_whatsapp"
        defaultChecked={card.sent_whatsapp}
        className="h-4 w-4"
      />
      Enviado por WhatsApp
    </label>
  );

  const tagsField = (
    <div>
      <label className={labelClass} htmlFor="backlog-tags">
        Tags (separadas por vírgula)
      </label>
      <input
        id="backlog-tags"
        name="tags"
        defaultValue={card.tags.join(", ")}
        placeholder="natal, bastidor, promo"
        className={inputClass}
      />
    </div>
  );

  const captionField = (
    <div>
      <label className={labelClass} htmlFor="backlog-caption">
        Legenda do post
      </label>
      <textarea
        id="backlog-caption"
        name="caption"
        defaultValue={card.caption}
        onChange={(event) => setCaptionLength(event.target.value.length)}
        rows={6}
        className={inputClass}
      />
      <p
        className={`mt-1 text-right text-xs ${captionLength > 2200 ? "text-red-600" : "text-neutral-500"}`}
      >
        {captionLength}/2200
      </p>
    </div>
  );

  // Pelo cliente escolhido agora, não pelo gravado: libera o Instagram sem salvar e reabrir.
  const igAccount = clients.find((c) => c.id === clientId)?.instagram ?? null;
  const postFields = (
    <>
      {captionField}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {tagsField}
        {coverField}
      </div>
    </>
  );

  const clientPlanField = (
    <div>
      <label className={labelClass} htmlFor="backlog-client-plan">
        Plano pro cliente
      </label>
      <textarea
        id="backlog-client-plan"
        name="client_plan"
        defaultValue={card.client_plan}
        rows={4}
        placeholder={"Gancho: …\nCenário: …\nPalavra-chave: …"}
        className={inputClass}
      />
      <p className="mt-1 text-xs text-neutral-500">
        Aparece no calendário do portal do cliente. Uma linha por item, &ldquo;Rótulo: texto&rdquo;.
      </p>
    </div>
  );

  const descriptionField = (
    <div>
      <label className={labelClass} htmlFor="backlog-description">
        Observações internas
      </label>
      <textarea
        id="backlog-description"
        name="description"
        defaultValue={card.description}
        rows={3}
        className={inputClass}
      />
    </div>
  );

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {/* Mesmo formato do painel de visualização: centrado, com folga nas
          bordas e miolo rolando por dentro. */}
      <DialogContent className={`grid max-h-[calc(100dvh-6rem)] ${showBilling ? "h-[calc(100dvh-6rem)]" : ""} w-[calc(100%-3rem)] max-w-4xl grid-rows-[auto_minmax(0,1fr)_auto] gap-3 p-5 sm:max-w-4xl`}>
        <DialogHeader>
          <DialogTitle className={showBilling ? "sr-only" : "text-base"}>
            {showBilling ? "Editar entrega" : "Editar material"}
          </DialogTitle>
          {showBilling ? (
            <div role="tablist" aria-label="Etapas da entrega" className="flex items-center gap-2 border-b border-neutral-200 pb-3">
              {STEPS.map(([id, label], index) => (
                <div key={id} className="flex items-center gap-2">
                  {index > 0 ? <span aria-hidden className="h-px w-6 bg-neutral-300 sm:w-10" /> : null}
                  <button
                    type="button"
                    role="tab"
                    id={`backlog-tab-${id}`}
                    aria-selected={tab === id}
                    aria-controls={`backlog-panel-${id}`}
                    onClick={() => goTo(id)}
                    className={`flex items-center gap-2 rounded-md px-1.5 py-1 text-sm pointer-coarse:min-h-11 ${
                      tab === id ? "font-medium text-neutral-900" : "text-neutral-500 hover:text-neutral-800"
                    }`}
                  >
                    <span
                      className={`grid size-6 place-items-center rounded-full border text-xs font-medium ${
                        tab === id ? "border-transparent bg-(--tatu-ink) text-white" : "border-neutral-300"
                      }`}
                    >
                      {index + 1}
                    </span>
                    {label}
                    {id === "instagram" && card.ig_status === "agendado" ? (
                      <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" title="Agendado" />
                    ) : null}
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </DialogHeader>

        <form
          id="backlog-card-form"
          ref={formRef}
          onSubmit={handleSubmit}
          onInvalidCapture={(event) => {
            // Campo obrigatório vazio numa etapa escondida: abre a etapa e mostra o aviso.
            event.preventDefault();
            // O navegador avisa de todos os campos inválidos; só o primeiro interessa.
            if (invalidSeen.current) return;
            invalidSeen.current = true;
            setTimeout(() => (invalidSeen.current = false));
            showInvalid(event.target as HTMLElement);
          }}
          className="grid min-h-0 content-start gap-5 overflow-y-auto sm:grid-cols-[1fr_20rem] sm:content-stretch sm:overflow-hidden"
        >
          <input type="hidden" name="id" value={card.id} />

          <div className="flex flex-col gap-4 sm:min-h-0 sm:overflow-y-auto sm:pr-2">
            {showBilling ? (
              <>
                <div
                  role="tabpanel"
                  id="backlog-panel-instagram"
                  aria-labelledby="backlog-tab-instagram"
                  hidden={tab !== "instagram"}
                  className={tab === "instagram" ? "flex flex-col gap-4" : "hidden"}
                >
                  <BacklogInstagramTab
                    card={{ ...card, client_id: clientId === "none" ? null : clientId }}
                    account={igAccount}
                    format={format}
                    onFormat={setFormat}
                    scheduled={scheduled}
                    publishAt={publishAt}
                    onPublishAt={setPublishAt}
                    media={media}
                    onMedia={setMedia}
                    onSchedule={schedulePost}
                    busy={pending}
                    postFields={postFields}
                  />
                </div>
                <div
                  role="tabpanel"
                  id="backlog-panel-entrega"
                  aria-labelledby="backlog-tab-entrega"
                  hidden={tab !== "entrega"}
                  className={tab === "entrega" ? "flex flex-col gap-4" : "hidden"}
                >
                <p className="text-xs font-medium text-neutral-500">Quem e o quê</p>
                {titleField}
                <div className="grid grid-cols-2 gap-3">
                  {clientField}
                  {formatField}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {guideField}
                  {assigneesField}
                </div>

                <p className="mt-1 text-xs font-medium text-neutral-500">Quando</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass} htmlFor="backlog-capture-date">
                      Data da captação
                    </label>
                    <input
                      id="backlog-capture-date"
                      type="date"
                      name="capture_date"
                      value={captureDate}
                      onChange={(event) => setCaptureDate(event.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="backlog-capture-time">
                      Horário da captação
                    </label>
                    <input
                      id="backlog-capture-time"
                      type="time"
                      name="capture_time"
                      defaultValue={card.capture_time?.slice(0, 5) ?? ""}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="backlog-post-date">
                      Data da entrega
                    </label>
                    <input
                      id="backlog-post-date"
                      type="date"
                      name="post_date"
                      min={captureDate || undefined}
                      defaultValue={card.post_date ?? ""}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass} htmlFor="backlog-post-time">
                      Horário da entrega
                    </label>
                    <input
                      id="backlog-post-time"
                      type="time"
                      name="post_time"
                      defaultValue={card.post_time?.slice(0, 5) ?? ""}
                      className={inputClass}
                    />
                  </div>
                </div>

                <p className="mt-1 text-xs font-medium text-neutral-500">Material</p>
                <div className="grid grid-cols-2 gap-3">
                  {driveField}
                  {backupField}
                </div>

                <details className="rounded-md border border-neutral-200 px-3 py-2">
                  <summary className="cursor-pointer text-sm font-medium text-neutral-700">Mais detalhes</summary>
                  <div className="mt-3 flex flex-col gap-4">
                    {clientPlanField}
                    {descriptionField}
                    {whatsappField}
                  </div>
                </details>
                </div>
                <div
                  role="tabpanel"
                  id="backlog-panel-financeiro"
                  aria-labelledby="backlog-tab-financeiro"
                  hidden={tab !== "financeiro"}
                  className={tab === "financeiro" ? "flex flex-col gap-4" : "hidden"}
                >
                  <BillingFields card={card} services={services} onTotal={onTotal} />
                </div>
              </>
            ) : (
              <>
                {titleField}
                <div className="grid grid-cols-2 gap-3">
                  {formatField}
                  <div>
                    <label className={labelClass} htmlFor="backlog-post-date">
                      Data de post
                    </label>
                    <input
                      id="backlog-post-date"
                      type="date"
                      name="post_date"
                      defaultValue={card.post_date ?? ""}
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass} htmlFor="backlog-post-time">
                      Horário
                    </label>
                    <input
                      id="backlog-post-time"
                      type="time"
                      name="post_time"
                      defaultValue={card.post_time?.slice(0, 5) ?? ""}
                      className={inputClass}
                    />
                  </div>
                </div>

                {backupField}
                {assigneesField}
                {clientField}
                {guideField}
                {driveField}
                {coverField}
                {whatsappField}
                {tagsField}
                {captionField}
                {descriptionField}
              </>
            )}
          </div>

          {/* Coluna da direita: checklist, atividade e comentários. */}
          <div className="flex flex-col gap-4 border-neutral-200 sm:min-h-0 sm:overflow-y-auto sm:border-l sm:pl-5">
            {showBilling ? (
              <div className="rounded-md bg-neutral-50 px-3 py-2.5">
                <p className="text-xs text-neutral-500">Total desta entrega</p>
                <p className={`text-lg font-semibold tabular-nums ${money.incluso ? "text-emerald-700" : "text-neutral-900"}`}>
                  {money.incluso ? "Incluso no contrato" : formatBRL(money.cents)}
                </p>
                <p className="mt-2 text-xs text-neutral-500">O que está sendo entregue</p>
                {money.lines.length ? (
                  <ul className="mt-0.5 text-sm text-neutral-800">
                    {money.lines.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-0.5 text-sm text-neutral-400">Preencha os itens no Financeiro.</p>
                )}
              </div>
            ) : null}
            <ChecklistSection
              cardId={card.id}
              items={checklist.filter((item) => item.card_id === card.id)}
            />

            {quotaNote}

            <ActivitySection
              cardId={card.id}
              items={activity.filter((item) => item.card_id === card.id)}
              authorNameById={
                new Map(users.map((user) => [user.id, user.username]))
              }
              canComment={!isFirstColumn}
            />
          </div>
        </form>

        <DialogFooter className="flex-row items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleDelete}
            disabled={pending}
            className="text-sm text-red-500 hover:text-red-700 disabled:opacity-50"
          >
            Excluir
          </button>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={pending}
              className="text-sm text-neutral-500 hover:text-neutral-900 disabled:opacity-50"
            >
              Fechar
            </button>
            {showBilling && tab !== "entrega" ? (
              <button
                type="button"
                onClick={() => goTo(tab === "instagram" ? "financeiro" : "entrega")}
                disabled={pending}
                className="rounded-md border border-neutral-300 px-3 py-2 text-sm text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
              >
                ← Voltar
              </button>
            ) : null}
            {showBilling && tab === "entrega" ? (
              <button
                key="next"
                type="button"
                onClick={() => goTo("financeiro")}
                className="rounded-md bg-(--tatu-ink) px-4 py-2 text-sm font-medium text-white hover:bg-(--tatu-ink)/90"
              >
                Próximo: Financeiro →
              </button>
            ) : (
              <button
                key="save"
                type="submit"
                form="backlog-card-form"
                disabled={pending}
                className="rounded-md bg-(--tatu-ink) px-4 py-2 text-sm font-medium text-white hover:bg-(--tatu-ink)/90 disabled:opacity-50"
              >
                {pending ? "Salvando..." : "Salvar"}
              </button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
