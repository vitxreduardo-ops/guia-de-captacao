"use client";

import { CardQuota } from "@/components/admin/CardQuota";
import type { ClientQuota } from "@/lib/quotas";
import { cardIncluso } from "@/lib/mensalidade";
import { useState, useTransition } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  BACKLOG_FORMAT_LABELS,
  formatLabel,
  DEFAULT_DURATION_MINUTES,
  checklistProgress,
  type BacklogActivity,
  type BacklogCard,
  type BacklogColumn,
  type BacklogChecklistItem,
} from "@/lib/backlogTypes";
import { formatBRL, lineTotalCents } from "@/lib/billingTypes";
import {
  CONTRACT_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
  formatBacklogDateShort,
} from "@/lib/backlogTypes";
import { formatProtocol } from "@/lib/protocol";
import { createBacklogNoteAction } from "@/app/admin/kanbanActions";

function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function Field({
  label,
  children,
  numeric = false,
}: {
  label: string;
  children: React.ReactNode;
  /** Valores em dinheiro em fonte tabular, pra os dígitos não dançarem. */
  numeric?: boolean;
}) {
  return (
    <div>
      <p className="text-xs font-medium text-neutral-500">{label}</p>
      <div
        className={`mt-0.5 text-sm text-neutral-900 ${
          numeric ? "tabular-nums" : ""
        }`}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * Visualização do material: só leitura, com um botão que leva pro drawer de
 * edição. Serve pro clique no card, que antes caía direto no formulário.
 */
export function BacklogCardView({
  card,
  checklist,
  activity,
  columnName,
  columnColor,
  clientName,
  assigneeNames,
  guideTitle,
  authorNameById,
  canComment,
  showBilling = false,
  quotas = [],
  boardCards = [],
  boardColumns = [],
  onClose,
  onEdit,
}: {
  card: BacklogCard;
  checklist: BacklogChecklistItem[];
  activity: BacklogActivity[];
  columnName: string;
  columnColor: string;
  clientName: string | null;
  assigneeNames: string[];
  guideTitle: string | null;
  authorNameById: Map<string, string>;
  /** Comentário só é liberado fora da primeira coluna, como no drawer. */
  canComment: boolean;
  /** Cobrança e vocabulário de entrega só valem no quadro de clientes. */
  showBilling?: boolean;
  quotas?: ClientQuota[];
  boardCards?: BacklogCard[];
  boardColumns?: BacklogColumn[];
  onClose: () => void;
  onEdit: () => void;
}) {
  const items = checklist.filter((item) => item.card_id === card.id);
  const progress = checklistProgress(card.id, checklist);
  const history = activity.filter((item) => item.card_id === card.id);

  const [draft, setDraft] = useState("");
  // No celular a lista inteira empurra o painel; começa com as 3 últimas.
  const [showAllActivity, setShowAllActivity] = useState(false);
  const [pending, startTransition] = useTransition();

  function addNote() {
    const message = draft.trim();
    if (!message) return;
    startTransition(async () => {
      await createBacklogNoteAction(card.id, message);
      setDraft("");
    });
  }

  const hours = Math.max(
    1,
    Math.round((card.duration_minutes ?? DEFAULT_DURATION_MINUTES) / 60)
  );

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {/* Centralizado, com folga nas bordas e altura limitada — o conteúdo
          rola por dentro. */}
      <DialogContent className="grid max-h-[calc(100dvh-6rem)] w-[calc(100%-3rem)] max-w-4xl grid-rows-[auto_minmax(0,1fr)_auto] gap-3 p-5 sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="text-base">{card.title}</DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono tabular-nums">OS {formatProtocol(card.protocol_code)}</span>
            <span aria-hidden>·</span>
            <span className="flex items-center gap-1.5">
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{ backgroundColor: columnColor }}
              />
              {columnName}
            </span>
            <span aria-hidden>·</span>
            <span>{formatLabel(card, showBilling)}</span>
            {card.approved_at ? (
              <>
                <span aria-hidden>·</span>
                <span className="text-emerald-600">Aprovado</span>
              </>
            ) : null}
          </DialogDescription>
        </DialogHeader>

        {/* Duas colunas como no ClickUp: dados à esquerda, histórico e
            comentários à direita. Empilha no celular. */}
        <div className="grid min-h-0 content-start gap-5 overflow-y-auto sm:grid-cols-[1fr_20rem] sm:content-stretch sm:overflow-hidden">
          <div className="flex flex-col gap-4 sm:min-h-0 sm:overflow-y-auto sm:pr-2">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Cliente">{clientName ?? "—"}</Field>
            {showBilling ? (
              <Field label="Guia de captação">{guideTitle ?? "—"}</Field>
            ) : null}
            <Field label={assigneeNames.length > 1 ? "Responsáveis" : "Responsável"}>
              {assigneeNames.length > 0
                ? assigneeNames.map((name) => `@${name}`).join(", ")
                : "—"}
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {showBilling ? (
              <>
                <Field label="Data da captação">
                  {card.capture_date ? formatDate(card.capture_date) : "Sem data"}
                </Field>
                <Field label="Horário da captação">
                  {card.capture_time ? card.capture_time.slice(0, 5) : "Sem horário"}
                </Field>
              </>
            ) : null}
            <Field label={showBilling ? "Data da entrega" : "Data de post"}>
              {card.post_date ? formatDate(card.post_date) : "Sem data"}
            </Field>
            <Field label={showBilling ? "Horário da entrega" : "Horário"}>
              {card.post_time
                ? `${card.post_time.slice(0, 5)} · ${hours}h`
                : "Sem horário"}
            </Field>
          </div>

          <Field label="Onde foi feito o backup">
            {card.backup_location ?? "—"}
          </Field>

          {card.custom_service && !((card.items?.length ?? 0) > 1) ? (
            <Field label="Serviço">{card.custom_service}</Field>
          ) : null}

          {cardIncluso(quotas, boardCards, card) ? (
            <Field label="Cobrança">
              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-xs text-emerald-700">
                Incluso no contrato
              </span>
            </Field>
          ) : (card.items?.length ?? 0) > 1 ? (
            <Field label="Cobrança" numeric>
              {card.items!.map((item, i) => (
                <span key={i} className="block">
                  {item.quantity} × {item.name || "Item"} · {formatBRL(item.unit_price_cents ?? 0)}
                </span>
              ))}
              <strong className="block">Total {formatBRL(card.unit_price_cents ?? 0)}</strong>
            </Field>
          ) : card.unit_price_cents !== null ? (
            <Field label="Cobrança" numeric>
              {card.quantity} × {formatBRL(card.unit_price_cents)} ={" "}
              <strong>{formatBRL(lineTotalCents(card))}</strong>
            </Field>
          ) : null}

          {showBilling && card.contract_type ? (
            <Field label="Contrato">
              {CONTRACT_TYPE_LABELS[card.contract_type]}
            </Field>
          ) : null}

          {showBilling ? (
            <Field label="Pagamento">
              {card.paid_at || card.payment_method || card.due_on
                ? [
                    !card.paid_at && card.due_on
                      ? `Vence em ${formatBacklogDateShort(card.due_on)}`
                      : null,
                    card.paid_at
                      ? `Recebido em ${formatBacklogDateShort(card.paid_at)}`
                      : card.due_on
                        ? null
                        : "Pago",
                    card.payment_method
                      ? PAYMENT_METHOD_LABELS[card.payment_method]
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : "Ainda não recebido"}
            </Field>
          ) : null}

          {showBilling ? null : (
            <Field label="Guia de captação">{guideTitle ?? "—"}</Field>
          )}

          <Field label="Link do Drive">
            {card.drive_url ? (
              <a
                href={card.drive_url}
                target="_blank"
                rel="noreferrer"
                className="text-neutral-700 underline hover:text-neutral-900"
              >
                Abrir no Drive ↗
              </a>
            ) : (
              "—"
            )}
          </Field>

          <Field label="Enviado por WhatsApp">
            {card.sent_whatsapp ? "Sim" : "Não"}
          </Field>

          {card.tags.length > 0 ? (
            <Field label="Tags">
              {card.tags.map((tag) => `#${tag}`).join(" ")}
            </Field>
          ) : null}

          {card.caption ? (
            <Field label="Legenda do post">
              <p className="whitespace-pre-wrap">{card.caption}</p>
            </Field>
          ) : null}

          {card.client_plan ? (
            <Field label="Plano pro cliente">
              <p className="whitespace-pre-wrap">{card.client_plan}</p>
            </Field>
          ) : null}

          {card.description ? (
            <Field label="Observações internas">
              <p className="whitespace-pre-wrap">{card.description}</p>
            </Field>
          ) : null}

          <div>
            <p className="text-xs font-medium text-neutral-500">
              Checklist{progress ? ` · ${progress.done}/${progress.total}` : ""}
            </p>
            {items.length === 0 ? (
              <p className="mt-0.5 text-sm text-neutral-500">Sem tarefas.</p>
            ) : (
              <ul className="mt-1 flex flex-col gap-1">
                {items.map((item) => (
                  <li
                    key={item.id}
                    className={`text-sm ${
                      item.done
                        ? "text-neutral-400 line-through"
                        : "text-neutral-800"
                    }`}
                  >
                    {item.done ? "☑" : "☐"} {item.label}
                  </li>
                ))}
              </ul>
            )}
          </div>

          </div>

          {/* Coluna da direita: histórico e comentários. */}
          <div className="flex flex-col gap-2 border-neutral-200 sm:min-h-0 sm:overflow-y-auto sm:border-l sm:pl-5">
            {showBilling ? (
              <CardQuota
                card={card}
                clientId={card.client_id}
                format={card.format}
                quotas={quotas}
                boardCards={boardCards}
                columns={boardColumns}
              />
            ) : null}

            <p className="text-xs font-medium text-neutral-500">
              Atividade e comentários
            </p>

            {canComment ? (
              <div className="flex gap-1">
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
                  className="min-w-0 flex-1 rounded-md border border-neutral-300 px-2.5 py-1.5 text-sm focus:border-neutral-500 focus:outline-none disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={addNote}
                  disabled={pending}
                  aria-label="Adicionar comentário"
                  className="shrink-0 rounded-md border border-neutral-300 px-2.5 py-1.5 text-sm text-neutral-600 hover:bg-neutral-50 disabled:opacity-50"
                >
                  +
                </button>
              </div>
            ) : (
              <p className="text-xs text-neutral-500">
                Comentário fica liberado a partir de Captado.
              </p>
            )}

            {history.length === 0 ? (
              <p className="text-sm text-neutral-500">Nada registrado ainda.</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {history.map((item, index) => (
                  <li
                    key={item.id}
                    className={`text-xs text-neutral-700 ${
                      index >= 3 && !showAllActivity ? "hidden sm:list-item" : ""
                    }`}
                  >
                    <span
                      className={
                        item.kind === "note"
                          ? "text-neutral-900"
                          : "text-neutral-600"
                      }
                    >
                      {item.kind === "answer"
                        ? "🗄 "
                        : item.kind === "move"
                          ? "↪ "
                          : "💬 "}
                      {item.message}
                    </span>
                    <span className="ml-1 text-neutral-400">
                      {item.author_id
                        ? `${authorNameById.get(item.author_id) ?? "alguém"} · `
                        : ""}
                      {formatDateTime(item.created_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {/* Só no celular: no desktop a coluna já rola por dentro. */}
            {history.length > 3 && !showAllActivity ? (
              <button
                type="button"
                onClick={() => setShowAllActivity(true)}
                className="self-start text-xs text-neutral-500 underline hover:text-neutral-900 sm:hidden"
              >
                Ver mais {history.length - 3} registros
              </button>
            ) : null}
          </div>
        </div>

        <DialogFooter className="flex-row justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="text-sm text-neutral-500 hover:text-neutral-900"
          >
            Fechar
          </button>
          <button
            type="button"
            onClick={onEdit}
            className="rounded-md bg-(--tatu-ink) px-4 py-2 text-sm font-medium text-white hover:bg-(--tatu-ink)/90"
          >
            Editar
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
