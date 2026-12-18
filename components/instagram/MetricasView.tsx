import Link from "next/link";
import { FollowersChart } from "@/components/instagram/FollowersChart";
import { pctChange, type Days, type MetricsData, type Totals } from "@/lib/instagramMetricas";

const DIAS: Days[] = [7, 30, 90];
const n = (v: number) => v.toLocaleString("pt-BR");

const CARDS: { key: keyof Totals; label: string }[] = [
  { key: "reach", label: "Alcance" },
  { key: "views", label: "Visualizações" },
  { key: "interactions", label: "Interações" },
  { key: "profileViews", label: "Visitas ao perfil" },
];

function Variacao({ atual, anterior }: { atual: number; anterior: number }) {
  const p = pctChange(atual, anterior);
  if (p === null) return <span className="text-xs opacity-50">sem base de comparação</span>;
  return (
    <span className={`text-xs tabular-nums ${p < 0 ? "text-red-700" : "text-emerald-700"}`}>
      {p > 0 ? "+" : ""}
      {p.toLocaleString("pt-BR")}% <span className="opacity-60">vs. período anterior</span>
    </span>
  );
}

/** Mesma tela no painel e no link do cliente; `publico` só some com o que é do painel. */
export function MetricasView({
  data,
  days,
  hrefDias,
  reconnectUrl,
}: {
  data: MetricsData;
  days: Days;
  /** Endereço de cada período; a conta e o resto da URL já vão dentro. */
  hrefDias: (d: Days) => string;
  /** Só no painel: link para o cliente reautorizar. */
  reconnectUrl?: string;
}) {
  return (
    <div className="space-y-4 text-[var(--tatu-ink)]">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
        <p className="text-lg">{data.username ? `@${data.username}` : "Instagram"}</p>
        <nav aria-label="Período" className="flex gap-1 rounded-xl border border-[var(--tatu-border)] bg-white p-1">
          {DIAS.map((d) => (
            <Link
              key={d}
              href={hrefDias(d)}
              scroll={false}
              aria-current={d === days ? "page" : undefined}
              className={`flex min-h-9 min-w-14 items-center justify-center rounded-lg px-3 text-sm ${
                d === days ? "bg-[var(--tatu-ink)] text-white" : "hover:bg-[var(--tatu-cream)]"
              }`}
            >
              {d} dias
            </Link>
          ))}
        </nav>
      </div>

      {data.status === "sem-permissao" || data.status === "erro" ? (
        <div className="min-h-40 rounded-xl border border-[var(--tatu-border)] bg-white p-5">
          <p className="text-base">
            {data.status === "sem-permissao"
              ? "Esta conta ainda não liberou as métricas."
              : "Não deu pra buscar as métricas agora. Tente de novo em instantes."}
          </p>
          {data.status === "sem-permissao" && reconnectUrl ? (
            <p className="mt-2 text-sm opacity-70">
              Mande o link de reconexão para o cliente autorizar de novo e incluir a permissão de métricas.
            </p>
          ) : null}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {CARDS.map(({ key, label }) => (
              <div key={key} className="flex min-h-28 flex-col justify-between rounded-xl border border-[var(--tatu-border)] bg-white p-4">
                <p className="text-sm opacity-70">{label}</p>
                <p className="text-3xl tabular-nums">{n(data.totals?.[key] ?? 0)}</p>
                <Variacao atual={data.totals?.[key] ?? 0} anterior={data.prevTotals?.[key] ?? 0} />
              </div>
            ))}
          </div>

          <section className="rounded-xl border border-[var(--tatu-border)] bg-white p-4">
            <h2 className="mb-3 text-base">Seguidores</h2>
            <FollowersChart series={data.series} />
          </section>

          <section className="min-h-48 rounded-xl border border-[var(--tatu-border)] bg-white p-4">
            <h2 className="mb-3 text-base">Posts que mais renderam</h2>
            {data.topPosts.length === 0 ? (
              <p className="text-sm opacity-70">Nenhum post publicado neste período.</p>
            ) : (
              <ol className="space-y-2">
                {data.topPosts.map((p) => (
                  <li key={p.id}>
                    <a
                      href={p.permalink}
                      target="_blank"
                      rel="noreferrer"
                      className="flex min-h-14 items-center gap-3 rounded-lg p-1 hover:bg-[var(--tatu-cream)]"
                    >
                      {p.thumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.thumb} alt="" className="size-12 shrink-0 rounded-md object-cover" />
                      ) : (
                        <span className="size-12 shrink-0 rounded-md bg-[var(--tatu-cream)]" />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{p.caption || "Sem legenda"}</span>
                        <span className="block text-xs tabular-nums opacity-70">
                          {n(p.likes)} curtidas · {n(p.comments)} comentários
                        </span>
                      </span>
                    </a>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}
    </div>
  );
}
