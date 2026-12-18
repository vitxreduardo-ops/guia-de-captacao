import Link from "next/link";
import { ClientTabs } from "@/components/admin/ClientTabs";
import { MetricasView } from "@/components/instagram/MetricasView";
import { PeriodControls } from "@/components/instagram/PeriodControls";
import { getCurrentClientScope } from "@/lib/clientAccess";
import { createInstagramInviteToken } from "@/lib/instagram";
import {
  getMetricsSecret,
  listConnectedAccounts,
  loadMetrics,
  metricsToken,
  monthOptions,
  parsePeriodo,
} from "@/lib/instagramMetricas";
import { ENTREGAS_TABS } from "@/lib/secoesTabs";
import { LinksCliente } from "./LinksCliente";

export const dynamic = "force-dynamic";

/** Sem as variáveis do app do Instagram (ex.: ambiente de teste) não há link de reconexão, mas a aba abre. */
function reconexaoPath(clientId: string): string | null {
  try {
    return `/conectar-instagram/${encodeURIComponent(createInstagramInviteToken(clientId))}`;
  } catch {
    return null;
  }
}

export default async function EntregasMetricasPage({
  searchParams,
}: {
  searchParams: Promise<{ cliente?: string; dias?: string; mes?: string; contra?: string }>;
}) {
  const { cliente, dias, mes, contra } = await searchParams;
  const periodo = parsePeriodo({ dias, mes, contra });
  const accounts = await listConnectedAccounts(await getCurrentClientScope());
  const atual = accounts.find((a) => a.clientId === cliente) ?? accounts[0];

  const data = atual ? await loadMetrics(atual.clientId, periodo.range) : null;
  const secret = atual ? await getMetricsSecret(atual.clientId) : null;
  // A conta escolhida troca sem perder o período (dias ou meses) da URL.
  const hrefConta = (clientId: string) => {
    const q = new URLSearchParams({ cliente: clientId });
    for (const [k, v] of Object.entries({ dias, mes, contra })) if (v) q.set(k, v);
    return `/admin/entregas/metricas?${q}`;
  };

  return (
    <>
      <div className="mb-4">
        <ClientTabs tabs={ENTREGAS_TABS} label="Abas das Entregas" />
      </div>
      {!atual || !data ? (
        <p className="rounded-xl border border-[var(--tatu-border)] bg-white p-5 text-base">
          Nenhum cliente com Instagram conectado ainda. Conecte em Financeiro → Clientes.
        </p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <nav aria-label="Contas conectadas" className="flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible">
            {accounts.map((a) => (
              <Link
                key={a.clientId}
                href={hrefConta(a.clientId)}
                aria-current={a.clientId === atual.clientId ? "page" : undefined}
                className={`flex min-h-12 shrink-0 flex-col justify-center rounded-xl border px-3 text-sm ${
                  a.clientId === atual.clientId
                    ? "border-[var(--tatu-ink)] bg-white"
                    : "border-[var(--tatu-border)] hover:bg-white"
                }`}
              >
                <span className="truncate">{a.name || a.username}</span>
                <span className="truncate text-xs opacity-60">
                  @{a.username}
                  {a.insightsOk ? "" : " · reconectar"}
                </span>
              </Link>
            ))}
          </nav>
          <div className="min-w-0 space-y-4">
            <MetricasView
              data={data}
              periodo={periodo}
              controls={
                <PeriodControls
                  basePath="/admin/entregas/metricas"
                  extra={{ cliente: atual.clientId }}
                  modo={periodo.kind === "meses" ? { kind: "meses", a: periodo.a, b: periodo.b } : { kind: "dias", days: periodo.days }}
                  months={monthOptions()}
                />
              }
              reconnectUrl={reconexaoPath(atual.clientId) ?? undefined}
            />
            {secret ? (
              <LinksCliente
                key={atual.clientId}
                clientId={atual.clientId}
                metricasPath={`/metricas/${encodeURIComponent(metricsToken(atual.clientId, secret))}`}
                reconexaoPath={reconexaoPath(atual.clientId)}
                mostrarReconexao={data.status === "sem-permissao"}
              />
            ) : null}
          </div>
        </div>
      )}
    </>
  );
}
