import { LineChart } from "@/components/instagram/LineChart";
import { pctChange } from "@/lib/instagramMetricas";

type Point = { day: string; value: number | null };

const n = (v: number) => v.toLocaleString("pt-BR");

/** Cartão de gráfico: título, total do período com a variação e o gráfico que preenche o resto. */
export function ChartCard({
  title,
  total,
  prevTotal,
  prevText,
  series,
  compare,
  labelA,
  labelB,
  emptyText,
  connect,
}: {
  title: string;
  /** Valor do cabeçalho; null quando não faz sentido (seguidores sem fotos). */
  total: number | null;
  prevTotal?: number | null;
  prevText: string;
  series: Point[];
  compare?: Point[];
  labelA: string;
  labelB?: string;
  emptyText: string;
  connect?: boolean;
}) {
  const pontos = series.filter((p) => p.value !== null).length;
  const pct = total !== null && prevTotal !== undefined ? pctChange(total, prevTotal) : null;
  return (
    <section className="flex min-h-72 flex-col rounded-xl border border-[var(--tatu-border)] bg-white p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="text-base">{title}</h2>
        {total !== null ? (
          <p className="text-sm tabular-nums">
            <strong className="text-lg font-normal">{n(total)}</strong>
            {pct !== null ? (
              <span className={`ml-2 text-xs ${pct < 0 ? "text-red-700" : "text-emerald-700"}`}>
                {pct > 0 ? "+" : ""}
                {pct.toLocaleString("pt-BR")}% <span className="opacity-60">{prevText}</span>
              </span>
            ) : null}
          </p>
        ) : null}
      </div>
      <div className="min-h-40 flex-1">
        {pontos < 2 ? (
          <div className="flex h-full min-h-40 items-center justify-center rounded-xl bg-[var(--tatu-cream)] px-4 text-center text-sm opacity-70">
            {emptyText}
          </div>
        ) : (
          <LineChart series={series} compare={compare} labelA={labelA} labelB={labelB} title={title} connect={connect} />
        )}
      </div>
    </section>
  );
}
