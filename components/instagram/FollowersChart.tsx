const W = 600;
const H = 160;
const PAD = 8;

/** Seguidores por dia. Altura fixa: com poucos pontos mostra aviso na mesma moldura. */
export function FollowersChart({ series }: { series: { day: string; followers: number }[] }) {
  if (series.length < 2) {
    return (
      <div className="flex h-40 items-center justify-center rounded-xl bg-[var(--tatu-cream)] px-4 text-center text-sm opacity-70">
        {series.length === 0
          ? "O gráfico começa hoje: a primeira foto de seguidores é gravada no próximo ciclo diário."
          : "Só há uma foto até agora. Amanhã o gráfico ganha o segundo ponto."}
      </div>
    );
  }
  const vals = series.map((s) => s.followers);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const x = (i: number) => PAD + (i / (series.length - 1)) * (W - PAD * 2);
  const y = (v: number) => H - PAD - ((v - min) / span) * (H - PAD * 2);
  const pts = series.map((s, i) => `${x(i).toFixed(1)},${y(s.followers).toFixed(1)}`);
  const fmt = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="h-40 w-full"
        role="img"
        aria-label={`Seguidores de ${fmt(series[0].day)} a ${fmt(series[series.length - 1].day)}: de ${vals[0]} para ${vals[vals.length - 1]}`}
      >
        <polygon points={`${PAD},${H - PAD} ${pts.join(" ")} ${W - PAD},${H - PAD}`} fill="var(--tatu-ink)" opacity="0.07" />
        <polyline points={pts.join(" ")} fill="none" stroke="var(--tatu-ink)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-1 flex justify-between text-xs tabular-nums opacity-60">
        <span>{fmt(series[0].day)}</span>
        <span>
          {min.toLocaleString("pt-BR")} a {max.toLocaleString("pt-BR")} seguidores
        </span>
        <span>{fmt(series[series.length - 1].day)}</span>
      </div>
    </div>
  );
}
