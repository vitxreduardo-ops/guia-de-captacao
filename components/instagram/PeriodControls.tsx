"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

type Props = {
  basePath: string;
  /** Parâmetros que ficam em qualquer troca (ex.: a conta escolhida). */
  extra?: Record<string, string>;
  modo: { kind: "dias"; days: number } | { kind: "meses"; a: string; b: string };
  months: { value: string; label: string }[];
};

/** Período em dias, ou "Comparar meses" com dois seletores. Tudo vive na URL. */
export function PeriodControls({ basePath, extra = {}, modo, months }: Props) {
  const router = useRouter();
  const href = (p: Record<string, string>) => `${basePath}?${new URLSearchParams({ ...extra, ...p })}`;
  const atual = months[0]?.value;
  const item = (ativo: boolean) =>
    `flex min-h-9 min-w-14 items-center justify-center rounded-lg px-3 text-sm whitespace-nowrap ${
      ativo ? "bg-[var(--tatu-ink)] text-white" : "hover:bg-[var(--tatu-cream)]"
    }`;
  const select =
    "min-h-9 rounded-lg border border-[var(--tatu-border)] bg-white px-2 text-sm text-[var(--tatu-ink)]";

  return (
    <div className="flex max-w-full min-w-0 flex-wrap items-center justify-end gap-2">
      {modo.kind === "meses" ? (
        <div className="flex max-w-full flex-wrap items-center gap-2 text-sm">
          <select
            aria-label="Mês principal"
            className={select}
            value={modo.a}
            onChange={(e) => router.push(href({ mes: e.target.value, contra: modo.b }), { scroll: false })}
          >
            {months.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
          <span className="opacity-60">contra</span>
          <select
            aria-label="Mês de comparação"
            className={select}
            value={modo.b}
            onChange={(e) => router.push(href({ mes: modo.a, contra: e.target.value }), { scroll: false })}
          >
            {months.map((m) => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
        </div>
      ) : null}
      <nav aria-label="Período" className="flex max-w-full gap-1 overflow-x-auto rounded-xl border border-[var(--tatu-border)] bg-white p-1">
        {[7, 30, 90].map((d) => (
          <Link
            key={d}
            href={href({ dias: String(d) })}
            scroll={false}
            aria-current={modo.kind === "dias" && modo.days === d ? "page" : undefined}
            className={item(modo.kind === "dias" && modo.days === d)}
          >
            {d} dias
          </Link>
        ))}
        <Link
          href={href({ mes: atual ?? "" })}
          scroll={false}
          aria-current={modo.kind === "meses" ? "page" : undefined}
          className={item(modo.kind === "meses")}
        >
          Comparar meses
        </Link>
      </nav>
    </div>
  );
}
