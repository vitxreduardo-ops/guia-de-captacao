"use client";

import { useState } from "react";

type Point = { day: string; value: number | null };

const fmtDay = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
const fmtNum = (v: number) => v.toLocaleString("pt-BR");

/** Sem `connect`, a linha quebra onde falta dado (null); com ele, liga os pontos que existem. */
function pathOf(points: Point[], x: (i: number) => number, y: (v: number) => number, connect: boolean): string {
  let d = "";
  let pen = false;
  points.forEach((p, i) => {
    if (p.value === null) {
      if (!connect) pen = false;
      return;
    }
    d += `${pen ? "L" : "M"}${x(i).toFixed(2)},${y(p.value).toFixed(2)} `;
    pen = true;
  });
  return d;
}

/**
 * Gráfico de linha com dica ao passar o mouse, tocar ou usar as setas.
 * `compare` (mês de comparação) entra tracejado, alinhado pelo dia do período.
 * Preenche a altura do pai: o cartão decide o tamanho, o gráfico só se ajusta.
 */
export function LineChart({
  series,
  compare,
  labelA,
  labelB,
  title,
  connect = false,
}: {
  series: Point[];
  compare?: Point[];
  labelA: string;
  labelB?: string;
  title: string;
  /** Liga os pontos por cima dos dias sem dado (seguidores só têm uma foto por dia). */
  connect?: boolean;
}) {
  const [idx, setIdx] = useState<number | null>(null);
  const n = Math.max(series.length, compare?.length ?? 0);
  const todos = [...series, ...(compare ?? [])].map((p) => p.value).filter((v): v is number => v !== null);
  const min = Math.min(...todos);
  const max = Math.max(...todos);
  const span = max - min || 1;
  const px = (i: number) => (n === 1 ? 0.5 : i / (n - 1));
  const py = (v: number) => 1 - (v - min) / span;
  // A linha ocupa de 6% a 94% da altura: o ponto de hover nunca cola na borda.
  const Y = (v: number) => 6 + py(v) * 88;

  const a = idx === null ? undefined : series[idx];
  const b = idx === null || !compare ? undefined : compare[idx];
  const texto =
    a || b
      ? [
          a ? `${labelA}, ${fmtDay(a.day)}: ${a.value === null ? "sem dado" : fmtNum(a.value)}` : "",
          b && labelB ? `${labelB}, ${fmtDay(b.day)}: ${b.value === null ? "sem dado" : fmtNum(b.value)}` : "",
        ]
          .filter(Boolean)
          .join(". ")
      : "";

  const mover = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    setIdx(Math.round(f * (n - 1)));
  };
  const teclar = (e: React.KeyboardEvent) => {
    const passo = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (passo) {
      e.preventDefault();
      setIdx((c) => Math.min(n - 1, Math.max(0, (c ?? n - 1) + passo)));
    } else if (e.key === "Home") setIdx(0);
    else if (e.key === "End") setIdx(n - 1);
    else if (e.key === "Escape") setIdx(null);
  };

  const left = idx === null ? 0 : px(idx) * 100;
  const first = series[0] ?? compare?.[0];
  const last = series[series.length - 1] ?? compare?.[compare.length - 1];

  return (
    <div className="flex h-full min-h-40 flex-col">
      <div
        role="group"
        aria-label={`${title}: use as setas para ler cada dia`}
        tabIndex={0}
        onPointerMove={mover}
        onPointerLeave={() => setIdx(null)}
        onKeyDown={teclar}
        onFocus={() => setIdx((c) => c ?? n - 1)}
        onBlur={() => setIdx(null)}
        className="relative min-h-32 flex-1 cursor-crosshair rounded-lg outline-none [touch-action:pan-y] focus-visible:ring-2 focus-visible:ring-[var(--tatu-ink)]"
      >
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
          {compare ? (
            <path
              d={pathOf(compare, (i) => px(i) * 100, Y, connect)}
              fill="none"
              stroke="var(--tatu-ink)"
              strokeOpacity="0.4"
              strokeWidth="2"
              strokeDasharray="4 4"
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
          <path
            d={pathOf(series, (i) => px(i) * 100, Y, connect)}
            fill="none"
            stroke="var(--tatu-ink)"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        {idx !== null ? (
          <>
            <div className="pointer-events-none absolute inset-y-0 w-px bg-[var(--tatu-ink)] opacity-20" style={{ left: `${left}%` }} />
            {[a, b].map((p, k) =>
              p && p.value !== null ? (
                <div
                  key={k}
                  className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-[var(--tatu-ink)]"
                  style={{ left: `${left}%`, top: `${Y(p.value)}%`, opacity: k === 0 ? 1 : 0.5 }}
                />
              ) : null
            )}
            <div
              className="pointer-events-none absolute top-1 z-10 w-max max-w-[14rem] -translate-x-1/2 rounded-lg bg-[var(--tatu-ink)] px-2.5 py-1.5 text-xs text-white shadow-md"
              style={{ left: `clamp(4.5rem, ${left}%, calc(100% - 4.5rem))` }}
            >
              {a ? (
                <p className="tabular-nums">
                  <span className="opacity-70">{labelB ? `${labelA} · ` : ""}{fmtDay(a.day)}</span>{" "}
                  <strong>{a.value === null ? "sem dado" : fmtNum(a.value)}</strong>
                </p>
              ) : null}
              {b && labelB ? (
                <p className="tabular-nums">
                  <span className="opacity-70">{labelB} · {fmtDay(b.day)}</span>{" "}
                  <strong>{b.value === null ? "sem dado" : fmtNum(b.value)}</strong>
                </p>
              ) : null}
            </div>
          </>
        ) : null}
        <span className="sr-only" aria-live="polite">{texto}</span>
      </div>
      <div className="mt-1 flex justify-between text-xs tabular-nums opacity-60">
        <span>{first ? fmtDay(first.day) : ""}</span>
        <span>
          {fmtNum(min)} a {fmtNum(max)}
        </span>
        <span>{last ? fmtDay(last.day) : ""}</span>
      </div>
    </div>
  );
}
