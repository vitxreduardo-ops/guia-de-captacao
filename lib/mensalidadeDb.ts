import "server-only";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { listRecurring } from "@/lib/caixa";
import { listQuotas } from "@/lib/quotasDb";
import { quotaSlotForCard } from "@/lib/quotas";
import { contratosDoMes, inclusoNoContrato, tituloMensalidade, vencimento } from "@/lib/mensalidade";
import type { BacklogCard } from "@/lib/backlogTypes";

/**
 * Cria o card "Mensalidade de <mês>" de cada contrato fixo que vale no mês e
 * ainda não tem o seu. Pode rodar quantas vezes quiser: o índice único
 * (cliente, mês) segura a duplicata.
 */
export async function ensureMensalidades(mes: string) {
  const supabase = getSupabaseServerClient();
  const contratos = contratosDoMes(
    (await listRecurring()).map((r) => ({ clientId: r.clientId, cents: r.cents, dia: r.dia, inicio: r.inicio, fim: r.fim })),
    mes
  );
  if (contratos.length === 0) return 0;

  const { data: coluna, error: colErr } = await supabase
    .from("backlog_columns")
    .select("id")
    .eq("board", "entregas")
    .eq("billable", true)
    .eq("paid", false)
    .order("position")
    .limit(1)
    .maybeSingle();
  if (colErr) throw colErr;
  if (!coluna) throw new Error("O quadro de entregas não tem coluna de cobrança.");

  const { data: existentes, error: exErr } = await supabase
    .from("backlog_cards")
    .select("client_id")
    .eq("mensalidade_mes", `${mes}-01`);
  if (exErr) throw exErr;
  const tem = new Set((existentes ?? []).map((r) => r.client_id as string));

  let criados = 0;
  for (const c of contratos.filter((c) => !tem.has(c.clientId))) {
    const { error } = await supabase.from("backlog_cards").insert({
      column_id: coluna.id,
      position: 0,
      title: tituloMensalidade(mes),
      format: "card",
      client_id: c.clientId,
      contract_type: "mensal",
      quantity: 1,
      unit_price_cents: c.cents,
      billing_month: `${mes}-01`,
      due_on: vencimento(mes, c.dia),
      mensalidade_mes: `${mes}-01`,
    });
    // 23505: outra execução criou a mesma mensalidade agora há pouco.
    if (error && error.code !== "23505") throw error;
    if (error) continue;
    criados += 1;
    // Peças do mês criadas antes da mensalidade: as que cabem na cota vão a zero.
    const { data: pecas, error: pErr } = await supabase
      .from("backlog_cards")
      .select("id")
      .eq("client_id", c.clientId)
      .is("mensalidade_mes", null)
      .gt("unit_price_cents", 0)
      .or(`and(post_date.gte.${mes}-01,post_date.lte.${vencimento(mes, 31)}),and(post_date.is.null,created_at.gte.${mes}-01,created_at.lt.${vencimento(mes, 31)}T23:59:59.999)`);
    if (pErr) throw pErr;
    for (const peca of pecas ?? []) await zeraSeIncluso(peca.id as string);
  }
  return criados;
}

const SLOT_FIELDS = "id, client_id, service_id, format, post_date, created_at, contract_type, column_id, mensalidade_mes, unit_price_cents, custom_service, format_custom, items";
type SlotCard = Pick<BacklogCard, "id" | "client_id" | "service_id" | "format" | "post_date" | "created_at" | "contract_type" | "column_id" | "mensalidade_mes" | "unit_price_cents" | "custom_service" | "format_custom" | "items">;

/**
 * Peça de cliente com contrato fixo, dentro da cota do mês: já está paga pela
 * mensalidade, então o valor dela vai a zero. Passou da cota, fica o preço.
 */
export async function zeraSeIncluso(cardId: string) {
  const supabase = getSupabaseServerClient();
  const { data: card, error } = await supabase.from("backlog_cards").select(SLOT_FIELDS).eq("id", cardId).maybeSingle();
  if (error) throw error;
  const c = card as SlotCard | null;
  if (!c?.client_id || c.mensalidade_mes || !c.unit_price_cents) return;

  const mes = (c.post_date ?? c.created_at).slice(0, 7);
  const { data: contrato } = await supabase
    .from("recurring_clients")
    .select("client_id, cents, pay_day, starts_on, ends_on")
    .eq("client_id", c.client_id)
    .maybeSingle();
  if (!contrato) return;
  const vale = contratosDoMes(
    [{ clientId: c.client_id, cents: Number(contrato.cents), dia: contrato.pay_day, inicio: contrato.starts_on, fim: contrato.ends_on }],
    mes
  );
  if (vale.length === 0) return;

  const [quotas, { data: outros, error: outErr }] = await Promise.all([
    listQuotas([c.client_id]),
    supabase.from("backlog_cards").select(SLOT_FIELDS).eq("client_id", c.client_id),
  ]);
  if (outErr) throw outErr;
  if (!inclusoNoContrato(quotaSlotForCard(quotas, (outros ?? []) as SlotCard[], c))) return;

  const { error: upErr } = await supabase.from("backlog_cards").update({
      unit_price_cents: 0,
      // Itens também a zero, senão a tela mostra o preço antigo de cada linha.
      ...(c.items?.length ? { items: c.items.map((item) => ({ ...item, unit_price_cents: 0 })) } : {}),
    })
    .eq("id", cardId);
  if (upErr) throw upErr;
}
