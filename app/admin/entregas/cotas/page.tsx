import { ClientTabs } from "@/components/admin/ClientTabs";
import { PainelCotas } from "@/components/admin/PainelCotas";
import { getCurrentClientScope } from "@/lib/clientAccess";
import { getQuotaOverview } from "@/lib/quotasDb";
import { ENTREGAS_TABS } from "@/lib/secoesTabs";

export const dynamic = "force-dynamic";

function shift(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default async function EntregasCotasPage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string }>;
}) {
  const { mes } = await searchParams;
  const now = new Date();
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(mes ?? "")
    ? (mes as string)
    : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const overview = await getQuotaOverview(await getCurrentClientScope(), month);

  return (
    <>
      <div className="mb-4">
        <ClientTabs tabs={ENTREGAS_TABS} label="Abas das Entregas" />
      </div>
      <PainelCotas
        rows={overview.rows}
        clients={overview.clients}
        services={overview.services}
        quotas={overview.quotas}
        month={month}
        showAll
        nav={{ prev: `?mes=${shift(month, -1)}`, next: `?mes=${shift(month, 1)}` }}
      />
    </>
  );
}
