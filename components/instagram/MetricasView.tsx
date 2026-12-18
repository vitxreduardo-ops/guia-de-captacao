import type { ReactNode } from "react";
import { ChartCard } from "@/components/instagram/ChartCard";
import {
  dailySeries,
  monthLabel,
  pctChange,
  type DayRow,
  type MetricsData,
  type Periodo,
  type Totals,
} from "@/lib/instagramMetricas";

const n = (v: number) => v.toLocaleString("pt-BR");
const sinal = (v: number) => (v > 0 ? "+" : "") + n(v);

const CARDS: { key: keyof Totals; label: string }[] = [
  { key: "reach", label: "Alcance" },
  { key: "views", label: "Visualizações" },
  { key: "interactions", label: "Interações" },
];

function Variacao({ atual, anterior, texto }: { atual: number; anterior: number; texto: string }) {
  const p = pctChange(atual, anterior);
  if (p === null) return <span className="text-xs opacity-50">sem base de comparação</span>;
  return (
    <span className={`text-xs tabular-nums ${p < 0 ? "text-red-700" : "text-emerald-700"}`}>
      {p > 0 ? "+" : ""}
      {p.toLocaleString("pt-BR")}% <span className="opacity-60">{texto}</span>
    </span>
  );
}

/** Ganho de seguidores no intervalo: última foto menos a primeira; null com menos de 2 fotos. */
function ganho(rows: DayRow[]): number | null {
  const f = rows.map((r) => r.followers).filter((v): v is number => v !== null);
  return f.length < 2 ? null : f[f.length - 1] - f[0];
}

/** Mesma tela no painel e no link do cliente. `controls` é o seletor de período de cada página. */
export function MetricasView({
  data,
  periodo,
  controls,
  reconnectUrl,
}: {
  data: MetricsData;
  periodo: Periodo;
  controls: ReactNode;
  /** Só no painel: link para o cliente reautorizar. */
  reconnectUrl?: string;
}) {
  const { range } = periodo;
  const meses = periodo.kind === "meses";
  const labelA = meses ? monthLabel(periodo.a) : "Período";
  const labelB = meses ? monthLabel(periodo.b) : undefined;
  const prevText = meses ? `vs. ${labelB}` : "vs. período anterior";

  const serie = (pick: (r: DayRow) => number | null) => dailySeries(data.series, range.since, range.until, pick);
  const contra = (pick: (r: DayRow) => number | null) =>
    meses ? dailySeries(data.prevSeries, range.prevSince, range.prevUntil, pick) : undefined;

  const g = ganho(data.series);
  const gPrev = ganho(data.prevSeries);

  return (
    <div className="space-y-4 text-[var(--tatu-ink)]">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
        <p className="text-lg">{data.username ? `@${data.username}` : "Instagram"}</p>
        {controls}
      </div>
      {meses ? (
        <p className="text-sm opacity-70">
          Comparando {labelA} com {labelB}
          {periodo.cutDays ? `: só os primeiros ${periodo.cutDays} dias de cada mês, porque um deles ainda está em andamento.` : "."}
        </p>
      ) : null}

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
                <Variacao atual={data.totals?.[key] ?? 0} anterior={data.prevTotals?.[key] ?? 0} texto={prevText} />
              </div>
            ))}
            <div className="flex min-h-28 flex-col justify-between rounded-xl border border-[var(--tatu-border)] bg-white p-4">
              <p className="text-sm opacity-70">Novos seguidores</p>
              <p className="text-3xl tabular-nums">{g === null ? "—" : sinal(g)}</p>
              <span className="text-xs tabular-nums opacity-60">
                {g === null ? "o saldo aparece com 2 dias de fotos" : gPrev === null ? "sem base de comparação" : `antes: ${sinal(gPrev)}`}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
            <ChartCard
              title="Seguidores"
              total={[...data.series].reverse().find((r) => r.followers !== null)?.followers ?? null}
              prevText={prevText}
              series={serie((r) => r.followers)}
              compare={contra((r) => r.followers)}
              labelA={labelA}
              labelB={labelB}
              emptyText="O gráfico começa com a primeira foto diária de seguidores. Volte amanhã."
              connect
            />
            <ChartCard
              title="Visitas ao perfil"
              total={data.totals?.profileViews ?? null}
              prevTotal={data.prevTotals?.profileViews}
              prevText={prevText}
              series={serie((r) => r.profileViews)}
              compare={contra((r) => r.profileViews)}
              labelA={labelA}
              labelB={labelB}
              emptyText="Os números por dia estão sendo recuperados. Volte em alguns minutos."
            />
            <ChartCard
              title="Toques no link da bio"
              total={data.totals?.linkTaps ?? null}
              prevTotal={data.prevTotals?.linkTaps}
              prevText={prevText}
              series={serie((r) => r.linkTaps)}
              compare={contra((r) => r.linkTaps)}
              labelA={labelA}
              labelB={labelB}
              emptyText="Os números por dia estão sendo recuperados. Volte em alguns minutos."
            />

            <section className="flex min-h-72 flex-col rounded-xl border border-[var(--tatu-border)] bg-white p-4">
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
          </div>
        </>
      )}
    </div>
  );
}
