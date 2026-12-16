"use client";

import { confirmar } from "@/components/ConfirmHost";
import { BacklogInstagramTab } from "@/components/admin/BacklogInstagramTab";
import type { MediaState } from "@/components/admin/InstagramMediaPicker";
import { useRef, useState, useTransition } from "react";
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
import { formatBRL } from "@/lib/billingTypes";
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

/**
 * Cobrança da entrega. Escolher um serviço só preenche o valor sugerido — o
 * preço fica gravado no card, então mexer no catálogo depois não altera o que
 * já foi lançado.
 */
function BillingFields({
  card,
  services,
}: {
  card: BacklogCard;
  services: ServiceOption[];
}) {
  const [price, setPrice] = useState(
    card.unit_price_cents === null
      ? ""
      : (card.unit_price_cents / 100).toFixed(2).replace(".", ",")
  );
  // Peça mensal sem valor: a mensalidade do contrato já cobre.
  const incluso = card.contract_type === "mensal" && card.unit_price_cents === 0;
  // Volta o valor que estava ao sair de "Incluso no contrato".
  const [lastPrice, setLastPrice] = useState(incluso ? "" : price);

  return (
    <div className="rounded-md border border-neutral-200 bg-neutral-50 p-3">
      <div className="mb-3">
        <p className={labelClass}>Tipo de contrato</p>
        <div className="flex flex-wrap gap-1.5">
          {CONTRACT_TYPES.map((option) => (
            <label
              key={option}
              className="flex cursor-pointer items-center gap-1.5 rounded-md border border-neutral-300 px-3 py-1.5 text-sm text-neutral-700 has-checked:border-neutral-900 has-checked:bg-neutral-900 has-checked:text-white pointer-coarse:min-h-11"
            >
              <input
                type="radio"
                name="contract_type"
                value={option}
                defaultChecked={card.contract_type === option && !incluso}
                onChange={() => {
                  if (price === "0,00" && lastPrice) setPrice(lastPrice);
                }}
                className="sr-only"
              />
              {CONTRACT_TYPE_LABELS[option]}
            </label>
          ))}
          <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-neutral-300 px-3 py-1.5 text-sm text-neutral-700 has-checked:border-emerald-700 has-checked:bg-emerald-700 has-checked:text-white pointer-coarse:min-h-11">
            <input
              type="radio"
              name="contract_type"
              value="incluso"
              defaultChecked={incluso}
              onChange={() => {
                if (price !== "0,00") setLastPrice(price);
                setPrice("0,00");
              }}
              className="sr-only"
            />
            Incluso no contrato
          </label>
          <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-neutral-300 px-3 py-1.5 text-sm text-neutral-500 has-checked:border-neutral-900 has-checked:bg-neutral-900 has-checked:text-white pointer-coarse:min-h-11">
            <input
              type="radio"
              name="contract_type"
              onChange={() => {
                  if (price === "0,00" && lastPrice) setPrice(lastPrice);
                }}
              value="none"
              defaultChecked={!card.contract_type}
              className="sr-only"
            />
            Não definido
          </label>
        </div>
      </div>

      <p className={labelClass}>Cobrança</p>

      <div className="grid grid-cols-[1fr_5rem_7rem] gap-2">
        <select
          name="service_id"
          aria-label="Serviço"
          defaultValue={card.service_id ?? "none"}
          onChange={(event) => {
            const service = services.find((item) => item.id === event.target.value);
            if (service) {
              setPrice((service.price_cents / 100).toFixed(2).replace(".", ","));
            }
          }}
          className={inputClass}
        >
          <option value="none">Sem serviço</option>
          {services.map((service) => (
            <option key={service.id} value={service.id}>
              {service.name} — {formatBRL(service.price_cents)}
            </option>
          ))}
        </select>

        <input
          name="quantity"
          type="number"
          min={1}
          step={1}
          aria-label="Quantidade"
          defaultValue={card.quantity ?? 1}
          className={inputClass}
        />

        <input
          name="unit_price_cents"
          inputMode="decimal"
          aria-label="Valor unitário"
          placeholder="R$ 0,00"
          value={price}
          onChange={(event) => setPrice(event.target.value)}
          className={inputClass}
        />
      </div>

      {/* Data e forma normalmente vêm do diálogo que aparece ao arrastar para
          Entregue; aqui elas existem para corrigir sem mover o card de novo. */}
      <label className="mt-2 block text-xs font-medium text-neutral-600">
        Vence em
        <input
          type="date"
          name="due_on"
          defaultValue={card.due_on ?? ""}
          className={`mt-1 ${inputClass}`}
        />
        <span className="mt-1 block font-normal text-neutral-500">
          Quando o cliente deve pagar. Vazio = dia de pagamento do cliente.
        </span>
      </label>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="text-xs font-medium text-neutral-600">
          Recebido em
          <input
            type="date"
            name="paid_at"
            defaultValue={card.paid_at ?? ""}
            className={`mt-1 ${inputClass}`}
          />
        </label>
        <label className="text-xs font-medium text-neutral-600">
          Forma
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

      <label className="mt-2 block text-xs font-medium text-neutral-600">
        Mês de cobrança
        <input
          type="month"
          name="billing_month"
          defaultValue={card.billing_month?.slice(0, 7) ?? ""}
          className={`mt-1 ${inputClass}`}
        />
      </label>

      <p className="mt-1.5 text-xs text-neutral-500">
        Entra na nota do mês pela data da entrega, a não ser que o mês de
        cobrança esteja preenchido (material feito num mês e pago no seguinte),
        e só quando o card estiver numa coluna marcada como &quot;entra na
        nota&quot;. Com produto personalizado, é o nome dele que vai na nota; o
        catálogo não muda.
      </p>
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
  const [tab, setTab] = useState<"entrega" | "instagram">("entrega");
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

  const formatField = (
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
        {/* Planejamento, institucional, motion...: só nas entregas de cliente. */}
        {showBilling ? <option value="outro">Outro (escrever)</option> : null}
      </select>
      {format === "outro" ? (
        <input
          name="format_custom"
          aria-label="Nome do formato"
          defaultValue={card.format_custom ?? ""}
          placeholder="Ex.: Planejamento, Institucional"
          required
          autoFocus={card.format !== "outro"}
          className={`mt-2 ${inputClass}`}
        />
      ) : null}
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

  const igAccount = clients.find((c) => c.id === card.client_id)?.instagram ?? null;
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
      <DialogContent className="grid max-h-[calc(100dvh-6rem)] w-[calc(100%-3rem)] max-w-4xl grid-rows-[auto_minmax(0,1fr)_auto] gap-3 p-5 sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className={showBilling ? "sr-only" : "text-base"}>
            {showBilling ? "Editar entrega" : "Editar material"}
          </DialogTitle>
          {showBilling ? (
            <div role="tablist" aria-label="Seções do card" className="flex gap-1 border-b border-neutral-200">
              {(
                [
                  ["entrega", "Editar entrega"],
                  ["instagram", "Publicar no Instagram"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  id={`backlog-tab-${id}`}
                  aria-selected={tab === id}
                  aria-controls={`backlog-panel-${id}`}
                  tabIndex={tab === id ? 0 : -1}
                  onClick={() => setTab(id)}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                      event.preventDefault();
                      const next = id === "entrega" ? "instagram" : "entrega";
                      setTab(next);
                      document.getElementById(`backlog-tab-${next}`)?.focus();
                    }
                  }}
                  className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium sm:text-base pointer-coarse:min-h-11 ${
                    tab === id
                      ? "border-neutral-900 text-neutral-900"
                      : "border-transparent text-neutral-500 hover:text-neutral-800"
                  }`}
                >
                  {label}
                  {id === "instagram" && card.ig_status === "agendado" ? (
                    <span
                      className="ml-2 inline-block h-2 w-2 rounded-full bg-emerald-500 align-middle"
                      title="Agendado"
                    />
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}
        </DialogHeader>

        <form
          id="backlog-card-form"
          ref={formRef}
          onSubmit={handleSubmit}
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
                    card={card}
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
                {titleField}
                <div className="grid grid-cols-2 gap-3">
                  {clientField}
                  {guideField}
                </div>
                {/* Fora da seção do Instagram: escondido ali, o card ficava
                    "Reel" por padrão e o portal mostrava o formato errado. */}
                <div className="grid grid-cols-2 gap-3">
                  {formatField}
                  {showBilling ? (
                    <div>
                      <label className={labelClass} htmlFor="backlog-custom-service">
                        Serviço
                      </label>
                      <input
                        id="backlog-custom-service"
                        name="custom_service"
                        defaultValue={card.custom_service ?? ""}
                        placeholder="Ex.: planejamento, motion"
                        className={inputClass}
                      />
                    </div>
                  ) : null}
                </div>
                {assigneesField}

                {/* Captação antes da entrega: é a ordem em que acontece. */}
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

                {driveField}
                {backupField}

                <BillingFields card={card} services={services} />

                {clientPlanField}
                {descriptionField}
                {whatsappField}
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
            <button
              type="submit"
              form="backlog-card-form"
              disabled={pending}
              className="rounded-md bg-(--tatu-ink) px-4 py-2 text-sm font-medium text-white hover:bg-(--tatu-ink)/90 disabled:opacity-50"
            >
              {pending ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
