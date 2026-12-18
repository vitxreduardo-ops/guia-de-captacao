"use client";

import { useState, useTransition } from "react";
import { gerarNovoLinkMetricasAction } from "./actions";

/** Copiar o link de leitura do cliente, gerar outro e copiar o de reconexão. */
export function LinksCliente({
  clientId,
  metricasPath,
  reconexaoPath,
  mostrarReconexao,
}: {
  clientId: string;
  metricasPath: string;
  reconexaoPath: string | null;
  mostrarReconexao: boolean;
}) {
  const [path, setPath] = useState(metricasPath);
  const [aviso, setAviso] = useState("");
  const [pending, start] = useTransition();

  async function copiar(p: string, texto: string) {
    await navigator.clipboard.writeText(window.location.origin + p);
    setAviso(texto);
  }

  const botao =
    "min-h-10 rounded-xl border border-[var(--tatu-border)] bg-white px-3 text-sm hover:bg-[var(--tatu-cream)] disabled:opacity-50";
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={botao} onClick={() => copiar(path, "Link do cliente copiado.")}>
          Copiar link do cliente
        </button>
        <button
          type="button"
          className={botao}
          disabled={pending}
          onClick={() => {
            if (!confirm("O link atual deixa de funcionar. Gerar um novo?")) return;
            start(async () => {
              setPath(await gerarNovoLinkMetricasAction(clientId));
              setAviso("Novo link gerado. O anterior não abre mais.");
            });
          }}
        >
          Gerar novo link
        </button>
        {mostrarReconexao && reconexaoPath ? (
          <button type="button" className={botao} onClick={() => copiar(reconexaoPath, "Link de reconexão copiado.")}>
            Copiar link de reconexão
          </button>
        ) : null}
      </div>
      <p role="status" className="min-h-5 text-sm opacity-70">
        {aviso}
      </p>
    </div>
  );
}
