/**
 * Itens de cobrança de uma entrega (ex.: 3 vídeos + 1 planejamento). Ficam em
 * `backlog_cards.items`; as colunas antigas do card (service_id, quantity,
 * unit_price_cents, custom_service) viram o resumo, então Financeiro e Extrato
 * continuam lendo o total sem saber dos itens.
 */
export interface CardItem {
  /** Serviço do catálogo, quando o nome bate com um; senão é texto livre. */
  service_id: string | null;
  name: string;
  quantity: number;
  unit_price_cents: number | null;
}

type CardMoney = {
  items?: CardItem[] | null;
  service_id: string | null;
  custom_service: string | null;
  quantity: number;
  unit_price_cents: number | null;
};

/** Itens do card; card antigo sem itens vira uma linha com os campos dele. */
export function cardItemsOf(card: CardMoney, serviceName?: (id: string) => string | undefined): CardItem[] {
  if (card.items?.length) return card.items;
  return [
    {
      service_id: card.service_id,
      name: card.custom_service ?? (card.service_id ? serviceName?.(card.service_id) ?? "" : ""),
      quantity: card.quantity || 1,
      unit_price_cents: card.unit_price_cents,
    },
  ];
}

/** Limpa o que veio do formulário: tira linhas vazias e quantidades inválidas. */
export function cleanCardItems(raw: unknown): CardItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item): CardItem => {
      const quantity = Math.floor(Number(item?.quantity));
      const price = item?.unit_price_cents;
      return {
        service_id: typeof item?.service_id === "string" && item.service_id ? item.service_id : null,
        name: String(item?.name ?? "").trim().replace(/\s+/g, " "),
        quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1,
        unit_price_cents: Number.isInteger(price) && price >= 0 ? price : null,
      };
    })
    .filter((item) => item.name || item.service_id || item.unit_price_cents !== null);
}

/** Campos de resumo gravados no card. `incluso` zera o valor de todos os itens. */
export function summarizeCardItems(input: CardItem[], incluso: boolean) {
  const items = incluso ? input.map((item) => ({ ...item, unit_price_cents: 0 })) : input;
  if (items.length === 0) {
    return { items: null, service_id: null, custom_service: null, quantity: 1, unit_price_cents: incluso ? 0 : null };
  }
  if (items.length === 1) {
    const [only] = items;
    return {
      items,
      service_id: only.service_id,
      // Nome do catálogo vem do serviço; só texto livre vai em custom_service.
      custom_service: only.service_id ? null : only.name || null,
      quantity: only.quantity,
      unit_price_cents: only.unit_price_cents,
    };
  }
  const priced = items.filter((item) => item.unit_price_cents !== null);
  return {
    items,
    service_id: items[0].service_id,
    // Vai na nota como a descrição do card: "3× Vídeo + 1× Planejamento".
    custom_service: items.map((item) => `${item.quantity}× ${item.name || "Item"}`).join(" + "),
    quantity: 1,
    unit_price_cents: priced.length
      ? priced.reduce((sum, item) => sum + item.quantity * (item.unit_price_cents ?? 0), 0)
      : null,
  };
}
