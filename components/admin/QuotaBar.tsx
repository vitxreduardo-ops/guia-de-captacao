"use client";

/**
 * Barra de carregamento da cota: o cheio é o entregue, o claro é o que está no
 * caminho, e o traço marca onde a cota acaba. Passou da cota, o excedente fica
 * vermelho além do traço.
 */
export function QuotaBar({ done, pending, qty }: { done: number; pending: number; qty: number }) {
  const total = Math.max(qty, done + pending);
  const pct = (n: number) => `${(n / total) * 100}%`;
  const doneOk = Math.min(done, qty);
  const doneExtra = done - doneOk;
  const pendingRoom = Math.max(0, Math.min(pending, total - done));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={qty}
      aria-valuenow={done}
      className="relative mt-1.5 flex h-2.5 w-full overflow-hidden rounded-full bg-neutral-100"
    >
      <div className="h-full bg-neutral-800" style={{ width: pct(doneOk) }} />
      <div className="h-full bg-red-500" style={{ width: pct(doneExtra) }} />
      <div className="h-full bg-neutral-300" style={{ width: pct(pendingRoom) }} />
      {total > qty ? (
        <span aria-hidden className="absolute inset-y-0 w-0.5 bg-white" style={{ left: pct(qty) }} />
      ) : null}
    </div>
  );
}
