"use server";

import { revalidatePath } from "next/cache";
import { assertClientAllowed, getCurrentClientScope } from "@/lib/clientAccess";
import { QUOTA_FORMAT_ITEMS, textQuotaItem } from "@/lib/quotas";
import { setQuota } from "@/lib/quotasDb";
import { requireTeam } from "@/lib/session";

/** Um formulário por cliente: um campo por formato e, se houver, um serviço. */
export async function saveQuotasAction(formData: FormData) {
  await requireTeam();
  const clientId = String(formData.get("client_id"));
  assertClientAllowed(await getCurrentClientScope(), clientId);

  const qty = (key: string) => Math.max(0, Math.floor(Number(formData.get(key))) || 0);

  for (const item of QUOTA_FORMAT_ITEMS) await setQuota(clientId, item, qty(`q_${item}`));

  // Serviços já cadastrados vêm como `q_s:<id>` (catálogo) ou `q_t:<texto>` (escrito); o "novo" vem em dois campos.
  for (const key of formData.keys()) {
    if (key.startsWith("q_s:") || key.startsWith("q_t:")) await setQuota(clientId, key.slice(2), qty(key));
  }
  const newService = String(formData.get("new_service") ?? "");
  if (newService) await setQuota(clientId, `s:${newService}`, qty("new_service_qty") || 1);

  const newText = String(formData.get("new_text") ?? "").trim();
  if (newText) await setQuota(clientId, textQuotaItem(newText), qty("new_text_qty") || 1);

  revalidatePath("/admin/entregas");
}
