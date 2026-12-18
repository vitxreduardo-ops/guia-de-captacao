import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TatuLogo } from "@/components/TatuLogo";
import { MetricasView } from "@/components/instagram/MetricasView";
import { getPortalClientName } from "@/lib/clientPortal";
import {
  getMetricsSecret,
  loadMetrics,
  parseMetricsToken,
  secretsMatch,
  type Days,
} from "@/lib/instagramMetricas";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Resultados do Instagram", robots: { index: false, follow: false } };

/** Página pública só de leitura: o cliente abre o link e vê o próprio resultado. */
export default async function MetricasPublicaPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ dias?: string }>;
}) {
  const { token } = await params;
  const { dias } = await searchParams;
  const parsed = parseMetricsToken(decodeURIComponent(token));
  if (!parsed) notFound();
  const secret = await getMetricsSecret(parsed.clientId);
  if (!secret || !secretsMatch(secret, parsed.secret)) notFound();

  const days: Days = dias === "7" ? 7 : dias === "90" ? 90 : 30;
  const [data, nome] = await Promise.all([loadMetrics(parsed.clientId, days), getPortalClientName(parsed.clientId)]);

  return (
    <div className="min-h-svh bg-[var(--tatu-cream)] px-[max(1.25rem,env(safe-area-inset-left),env(safe-area-inset-right))] pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-[max(2.5rem,env(safe-area-inset-top))] text-[var(--tatu-ink)]">
      <div className="mx-auto w-full max-w-3xl">
        <TatuLogo className="mb-8 h-6 w-auto" />
        <h1 className="mb-6 text-3xl leading-tight">Resultados do Instagram{nome ? ` de ${nome}` : ""}</h1>
        <MetricasView
          data={data}
          days={days}
          hrefDias={(d) => `/metricas/${encodeURIComponent(token)}?dias=${d}`}
        />
      </div>
    </div>
  );
}
