"use server";

import { assertClientAllowed, getCurrentClientScope } from "@/lib/clientAccess";
import { metricsToken, rotateMetricsSecret } from "@/lib/instagramMetricas";
import { requireTeam } from "@/lib/session";

/** Troca o segredo do cliente: o link antigo para de abrir. Devolve o caminho do novo. */
export async function gerarNovoLinkMetricasAction(clientId: string): Promise<string> {
  await requireTeam();
  assertClientAllowed(await getCurrentClientScope(), clientId);
  return `/metricas/${encodeURIComponent(metricsToken(clientId, await rotateMetricsSecret(clientId)))}`;
}
