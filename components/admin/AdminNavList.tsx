"use client";

import { useState } from "react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Search, X } from "lucide-react";
import { usePathnameInterno } from "@/lib/usePathnameInterno";
import {
  adminActions,
  isActive,
  type AdminAction,
} from "@/components/admin/adminActions";

/** Minúsculas e sem acento, pra "orcamento" achar "Orçamento". */
const normaliza = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/**
 * A lista de atalhos em si. Serve tanto à barra fixa do desktop quanto à
 * gaveta do celular — é a mesma navegação, só muda a moldura em volta.
 *
 * Os grupos são recolhíveis (árvore de um nível) e há uma busca no topo. Com
 * texto na busca a árvore some e entra a lista plana dos resultados.
 */
export function AdminNavList({
  isAdmin,
  allowedSections = null,
  onNavigate,
}: {
  isAdmin: boolean;
  /** `null` (padrão) = sem restrição, vê todas as seções. */
  allowedSections?: string[] | null;
  /** A gaveta usa pra se fechar quando a pessoa escolhe pra onde vai. */
  onNavigate?: () => void;
}) {
  const pathname = usePathnameInterno("/admin");
  const router = useRouter();
  const [busca, setBusca] = useState("");
  // Só o que a pessoa mexeu. Sem escolha, o grupo da página atual fica aberto
  // e os outros fechados — sem ler storage, então sem piscar na hidratação.
  const [escolhas, setEscolhas] = useState<Record<string, boolean>>({});

  const actions = adminActions(isAdmin, allowedSections);
  const grupoAtivo = actions.find((a) => isActive(pathname, a.href))?.group;
  const termo = normaliza(busca.trim());
  const buscando = termo.length > 0;
  const resultados = buscando
    ? actions.filter((a) => normaliza(a.label).includes(termo))
    : [];

  // Topo (sem grupo) e depois cada grupo, na ordem em que aparecem.
  const topo = actions.filter((a) => !a.group);
  const grupos: { nome: string; itens: AdminAction[] }[] = [];
  for (const a of actions) {
    if (!a.group) continue;
    const g = grupos.find((x) => x.nome === a.group);
    if (g) g.itens.push(a);
    else grupos.push({ nome: a.group, itens: [a] });
  }

  const item = (action: AdminAction) => {
    const active = isActive(pathname, action.href);
    return (
      <li key={action.href} className="group/atalho relative">
        <motion.div
          whileHover={{ scale: 1.05, x: 2 }}
          transition={{ type: "spring", bounce: 0, duration: 0.2 }}
          className="origin-left"
        >
          <Link
            href={action.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 rounded-md px-2 py-2 text-sm transition-[color,background-color,border-color,transform] duration-150 focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2 focus-visible:outline-none active:scale-[0.99] group-data-[colapsada=true]/barra:justify-center group-data-[colapsada=true]/barra:px-0 pointer-coarse:min-h-11 ${
              active
                ? "border border-neutral-200 bg-white font-medium text-neutral-900 shadow-[0_1px_2px_rgba(30,28,24,0.04)]"
                : "border border-transparent text-neutral-600 hover:bg-neutral-200/50 hover:text-neutral-900"
            }`}
          >
            <action.icon
              aria-hidden="true"
              className={`size-4 shrink-0 ${active ? "text-neutral-900" : "text-neutral-500"}`}
            />
            <span className="truncate group-data-[colapsada=true]/barra:sr-only">
              {action.label}
            </span>
          </Link>
        </motion.div>

        {/* Dica própria em vez do `title` do navegador: o nativo só aparece
          depois de ~1s, nunca no toque, e não acompanha o foco por teclado.
          Só existe com a barra fechada, quando o rótulo saiu da tela. */}
        <span
          role="presentation"
          className="pointer-events-none absolute top-1/2 left-full z-50 ml-2 hidden -translate-y-1/2 rounded-md bg-neutral-900 px-2 py-1 text-xs whitespace-nowrap text-white opacity-0 transition-opacity duration-100 group-hover/atalho:opacity-100 group-focus-within/atalho:opacity-100 group-data-[colapsada=true]/barra:block"
        >
          {action.label}
        </span>
      </li>
    );
  };

  return (
    <div>
      {/* Fechada, a barra tem 64px: não cabe campo de busca. */}
      <div className="relative mb-2 group-data-[colapsada=true]/barra:hidden">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-neutral-500"
        />
        <input
          type="search"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setBusca("");
            if (e.key === "Enter" && resultados[0]) {
              router.push(resultados[0].href);
              setBusca("");
              onNavigate?.();
            }
          }}
          placeholder="Buscar ferramenta"
          aria-label="Buscar ferramenta"
          className="h-9 w-full rounded-md border border-neutral-200 bg-white pr-8 pl-8 text-sm text-neutral-900 placeholder:text-neutral-500 focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:outline-none pointer-coarse:h-11 [&::-webkit-search-cancel-button]:appearance-none"
        />
        {buscando && (
          <button
            type="button"
            onClick={() => setBusca("")}
            aria-label="Limpar busca"
            className="absolute top-1/2 right-1.5 grid size-6 -translate-y-1/2 place-items-center rounded text-neutral-500 hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:outline-none"
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        )}
      </div>

      {buscando ? (
        <ul className="space-y-0.5" aria-live="polite">
          {resultados.length ? (
            resultados.map((a) => item(a))
          ) : (
            <li className="px-2 py-2 text-sm text-neutral-500">
              Nada encontrado.
            </li>
          )}
        </ul>
      ) : (
        <>
          <ul className="space-y-0.5">{topo.map((a) => item(a))}</ul>
          {grupos.map((g) => {
            const aberto = escolhas[g.nome] ?? g.nome === grupoAtivo;
            const id = `grupo-${g.nome}`;
            return (
              <section key={g.nome} className="pt-3">
                {/* Fechada a barra, o cabeçalho vira o traço separador e os
                  itens ficam sempre visíveis (só ícones). */}
                <button
                  type="button"
                  onClick={() =>
                    setEscolhas((e) => ({ ...e, [g.nome]: !aberto }))
                  }
                  aria-expanded={aberto}
                  aria-controls={id}
                  className="flex w-full items-center justify-between rounded-md px-2 py-1 text-[11px] font-semibold tracking-wider text-neutral-500 uppercase hover:text-neutral-900 focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:outline-none group-data-[colapsada=true]/barra:pointer-events-none group-data-[colapsada=true]/barra:mx-2 group-data-[colapsada=true]/barra:mb-1.5 group-data-[colapsada=true]/barra:h-px group-data-[colapsada=true]/barra:overflow-hidden group-data-[colapsada=true]/barra:bg-neutral-200 group-data-[colapsada=true]/barra:p-0 group-data-[colapsada=true]/barra:text-transparent pointer-coarse:min-h-11"
                >
                  {g.nome}
                  <ChevronRight
                    aria-hidden="true"
                    className={`size-3.5 transition-transform duration-150 group-data-[colapsada=true]/barra:hidden ${aberto ? "rotate-90" : ""}`}
                  />
                </button>
                {/* 0fr→1fr anima a altura sem medir; só este bloco se move. */}
                <div
                  id={id}
                  className={`grid transition-[grid-template-rows] duration-200 ease-out group-data-[colapsada=true]/barra:grid-rows-[1fr] ${aberto ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
                >
                  <ul
                    className={`ml-3 min-h-0 space-y-0.5 overflow-hidden border-l border-neutral-200 pl-1 group-data-[colapsada=true]/barra:visible group-data-[colapsada=true]/barra:ml-0 group-data-[colapsada=true]/barra:overflow-visible group-data-[colapsada=true]/barra:border-0 group-data-[colapsada=true]/barra:pl-0 ${aberto ? "" : "invisible"}`}
                  >
                    {g.itens.map((a) => item(a))}
                  </ul>
                </div>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
