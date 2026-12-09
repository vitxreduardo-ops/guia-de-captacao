export type StorageRole = "estudio" | "backup" | "entrega";

export const STORAGE_ROLE_LABELS: Record<StorageRole, string> = {
  estudio: "Em estúdio",
  backup: "Backup",
  entrega: "Entrega",
};

export function normalizeStorageRole(value: unknown): StorageRole {
  return value === "backup" || value === "entrega" ? value : "estudio";
}

export interface StorageLocation {
  id: string;
  name: string;
  role: StorageRole;
  capacityGb: number;
  usedGb: number;
  /** Passou disso, o espaço dispara o alerta de cheio. */
  limitPercent: number;
  /** Lido pelo app do Mac (disco físico). Nulo = espaço cadastrado à mão. */
  deviceKey: string | null;
  connected: boolean;
  readAt: string | null;
  /** Apelido que aparece num balão ao lado do nome original. */
  nickname: string | null;
  tags: string[];
}

export interface SubFolder {
  name: string;
  sizeGb: number;
  /** Data de criação da pasta no disco (ISO). */
  createdAt?: string;
}

export interface StorageItem {
  id: string;
  name: string;
  sizeGb: number;
  locationIds: string[];
  /** Criação da pasta: a data mais antiga entre os discos que a têm (cópia nasce depois do original). */
  folderCreatedAt: string | null;
  /** Pastas dentro do material, por espaço: o que cada disco tem lá dentro. */
  subfolders: Record<string, SubFolder[]>;
}

/** "1,8 TB" a partir de 1000 GB; abaixo, "179 GB". */
export function formatGb(gb: number): string {
  if (gb >= 1000) return `${(gb / 1000).toFixed(1).replace(".", ",")} TB`;
  return `${Math.round(gb)} GB`;
}

/** "1,5" ou "1.5" → 1.5; lixo vira 0. */
export function parseGb(value: unknown): number {
  const n = Number(String(value ?? "").trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function usedPercent(l: StorageLocation): number {
  return Math.round((l.usedGb / l.capacityGb) * 100);
}

export function freeGb(l: StorageLocation): number {
  return Math.max(0, l.capacityGb - l.usedGb);
}

export function isFull(l: StorageLocation): boolean {
  return usedPercent(l) >= l.limitPercent;
}

/** Materiais com menos de duas cópias (contando só lugares que ainda existem). */
export function onlyOnePlace(items: StorageItem[], locations: StorageLocation[]): StorageItem[] {
  const ids = new Set(locations.map((l) => l.id));
  return items.filter((i) => i.locationIds.filter((id) => ids.has(id)).length < 2);
}

export interface ReadFolder {
  name: string;
  sizeGb: number;
  createdAt?: string;
  subfolders?: SubFolder[];
}

export interface FolderChange {
  sizeGb: number;
  folderCreatedAt: string | null;
  locationIds: string[];
  subfolders: Record<string, SubFolder[]>;
}

/** A mais antiga das duas datas; vazia perde. */
function maisAntiga(a: string | null | undefined, b: string | null | undefined): string | null {
  if (!a) return b ?? null;
  if (!b) return a;
  return new Date(a) <= new Date(b) ? a : b;
}

const nameKey = (n: string) => n.normalize("NFC").trim().toLowerCase();

/**
 * Compara as pastas lidas num disco com os materiais cadastrados: pasta de
 * mesmo nome é o mesmo material. Cria o que falta, marca o disco nos que
 * existem e tira o disco dos que sumiram da pasta.
 */
export function reconcileFolders(
  items: StorageItem[],
  locationId: string,
  folders: ReadFolder[]
): {
  creates: (FolderChange & { name: string })[];
  updates: (FolderChange & { id: string })[];
} {
  const byName = new Map(items.map((i) => [nameKey(i.name), i]));
  const seen = new Set<string>();
  const creates: (FolderChange & { name: string })[] = [];
  const updates = new Map<string, FolderChange & { id: string }>();

  for (const f of folders) {
    const key = nameKey(f.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const subs = f.subfolders ?? [];
    const item = byName.get(key);
    if (!item) {
      creates.push({ name: f.name, sizeGb: f.sizeGb, folderCreatedAt: f.createdAt ?? null, locationIds: [locationId], subfolders: { [locationId]: subs } });
      continue;
    }
    const has = item.locationIds.includes(locationId);
    const mudouSubs = JSON.stringify(item.subfolders[locationId] ?? []) !== JSON.stringify(subs);
    const criada = maisAntiga(item.folderCreatedAt, f.createdAt);
    const mudouData = (criada ? new Date(criada).getTime() : null) !== (item.folderCreatedAt ? new Date(item.folderCreatedAt).getTime() : null);
    if (!has || mudouSubs || mudouData || Math.abs(item.sizeGb - f.sizeGb) > 0.01) {
      updates.set(item.id, {
        id: item.id,
        sizeGb: f.sizeGb,
        folderCreatedAt: criada,
        locationIds: has ? item.locationIds : [...item.locationIds, locationId],
        subfolders: { ...item.subfolders, [locationId]: subs },
      });
    }
  }
  for (const item of items) {
    if (seen.has(nameKey(item.name)) || !item.locationIds.includes(locationId)) continue;
    const resto = { ...item.subfolders };
    delete resto[locationId];
    updates.set(item.id, {
      id: item.id,
      sizeGb: item.sizeGb,
      folderCreatedAt: item.folderCreatedAt,
      locationIds: item.locationIds.filter((id) => id !== locationId),
      subfolders: resto,
    });
  }
  return { creates, updates: [...updates.values()] };
}

/** Sem acento nem maiúscula: "Clínica" acha "clinica". */
export function normalizarBusca(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export interface Resultado {
  item: StorageItem;
  /** Todos os discos onde o material existe. */
  locais: StorageLocation[];
  /** O nome do material bate na busca. */
  pastaBate: boolean;
  /** Subpastas que batem, cada uma no disco em que está. */
  subs: { local: StorageLocation; sub: SubFolder }[];
}

/**
 * Acha materiais e subpastas em todos os discos. Todas as palavras da busca
 * precisam aparecer. Se o material já bate pelo nome, só entram as subpastas
 * que também batem pelo próprio nome — listar todas seria ruído.
 */
export function buscar(items: StorageItem[], locations: StorageLocation[], consulta: string): Resultado[] {
  const termos = normalizarBusca(consulta).split(/\s+/).filter(Boolean);
  if (!termos.length) return [];
  const bate = (texto: string) => {
    const n = normalizarBusca(texto);
    return termos.every((t) => n.includes(t));
  };
  const porId = new Map(locations.map((l) => [l.id, l]));
  const out: Resultado[] = [];
  for (const item of items) {
    const locais = item.locationIds.map((id) => porId.get(id)).filter((l): l is StorageLocation => !!l);
    const pastaBate = bate(item.name);
    const subs: Resultado["subs"] = [];
    for (const local of locais) {
      for (const sub of item.subfolders[local.id] ?? []) {
        if (pastaBate ? bate(sub.name) : bate(`${item.name} ${sub.name}`)) subs.push({ local, sub });
      }
    }
    if (pastaBate || subs.length) out.push({ item, locais, pastaBate, subs });
  }
  return out.sort((a, b) => b.item.sizeGb - a.item.sizeGb);
}

export interface GrupoDuplicado {
  local: StorageLocation;
  /** Tamanho de cada pasta do grupo. */
  sizeGb: number;
  caminhos: string[];
}

// ponytail: duplicidade = pastas do mesmo nível no mesmo disco com tamanho igual (±1 MB); não compara o conteúdo.
// Troque os dois valores abaixo para ficar mais ou menos exigente. Hash de arquivo só se isso não bastar.
const DUP_MIN_GB = 0.5;
const DUP_TOLERANCIA_GB = 0.001;

/**
 * Pastas que provavelmente são cópia uma da outra dentro do mesmo disco.
 * Subpastas têm tamanho certo por disco. O tamanho do material, não: é o da última
 * leitura de qualquer disco, então só entra se o material existe em um disco só.
 */
export function acharDuplicados(items: StorageItem[], locations: StorageLocation[]): GrupoDuplicado[] {
  const ids = new Set(locations.map((l) => l.id));
  const out: GrupoDuplicado[] = [];
  for (const local of locations) {
    const nivel: { caminho: string; sizeGb: number; material: boolean }[] = [];
    for (const item of items) {
      if (!item.locationIds.includes(local.id)) continue;
      if (item.locationIds.filter((id) => ids.has(id)).length === 1) {
        nivel.push({ caminho: item.name, sizeGb: item.sizeGb, material: true });
      }
      for (const sub of item.subfolders[local.id] ?? []) {
        nivel.push({ caminho: `${item.name} › ${sub.name}`, sizeGb: sub.sizeGb, material: false });
      }
    }
    const grupos = new Map<string, { sizeGb: number; caminhos: string[] }>();
    for (const e of nivel) {
      if (e.sizeGb < DUP_MIN_GB) continue;
      const chave = `${e.material ? "m" : "s"}${Math.round(e.sizeGb / DUP_TOLERANCIA_GB)}`;
      const g = grupos.get(chave) ?? { sizeGb: e.sizeGb, caminhos: [] };
      g.caminhos.push(e.caminho);
      grupos.set(chave, g);
    }
    for (const g of grupos.values()) if (g.caminhos.length > 1) out.push({ local, ...g });
  }
  return out.sort((a, b) => b.sizeGb - a.sizeGb);
}

/** "Tatu, CreativeHome" vira ["Tatu", "CreativeHome"]: sem vazios e sem repetidos (ignora maiúscula). */
export function parseTags(raw: unknown): string[] {
  const seen = new Set<string>();
  return String(raw ?? "")
    .split(/[,;\n]/)
    .map((t) => t.trim().slice(0, 30))
    .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
    .slice(0, 8);
}
