import {
  classifyItem,
  type ItemClass,
} from "../../features/champions/domain/item-classification";
import { getChampionCatalog } from "./data-dragon";

type RawItem = {
  name: string;
  plaintext?: string;
  gold: { base: number; total: number; purchasable: boolean };
  tags?: string[];
  into?: string[];
  from?: string[];
  maps?: Record<string, boolean>;
  requiredChampion?: string;
  requiredAlly?: string;
  inStore?: boolean;
};

type RawRune = {
  id: number;
  key: string;
  name: string;
  icon: string;
  shortDesc?: string;
};

type RawRuneStyle = {
  id: number;
  key: string;
  name: string;
  icon: string;
  slots: Array<{ runes: RawRune[] }>;
};

type RawSpell = {
  id: string;
  key: string;
  name: string;
  description: string;
  modes: string[];
  image: { full: string };
};

export type CatalogChampion = {
  id: number;
  key: string;
  name: string;
  englishName: string;
  difficulty: number;
};

export type CatalogItem = {
  id: number;
  name: string;
  plainText: string;
  goldTotal: number;
  goldBase: number;
  tags: string[];
  from: number[];
  into: number[];
  kind: ItemClass;
};

export type CatalogRune = {
  id: number;
  key: string;
  name: string;
  icon: string;
  shortDescription: string;
};

export type CatalogRuneStyle = {
  id: number;
  key: string;
  name: string;
  icon: string;
  /** Linha 0 = pedras-chave; linhas 1 a 3 = runas comuns. */
  slots: CatalogRune[][];
};

export type CatalogSpell = {
  id: number;
  key: string;
  name: string;
  description: string;
  image: string;
};

export type StaticCatalog = {
  version: string;
  champions: CatalogChampion[];
  items: CatalogItem[];
  runeStyles: CatalogRuneStyle[];
  spells: CatalogSpell[];
};

const summonersRiftMap = "11";
const cacheDurationMs = 6 * 60 * 60 * 1000;
let cached: { expiresAt: number; value: Promise<StaticCatalog> } | null = null;

/**
 * Variantes especiais do DDragon usam IDs de seis dígitos derivados do item-base,
 * por exemplo 323003 -> 3003 e 667666 -> 6676. Elas podem aparecer como mapa 11,
 * embora sejam variantes de Arena ou de outro modo.
 */
export function isArenaVariantItemId(
  itemId: number,
  knownIds: ReadonlySet<number>,
): boolean {
  const text = String(itemId);
  if (text.length !== 6) return false;

  const candidates = [
    text.startsWith("32") || text.startsWith("66") ? text.slice(2) : "",
    text.endsWith("66") ? text.slice(0, -2) : "",
  ];
  return candidates.some((candidate) => {
    const baseId = Number(candidate);
    return candidate !== "" && Number.isInteger(baseId) && knownIds.has(baseId);
  });
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Data Dragon request failed with HTTP ${response.status}.`);
  }
  return (await response.json()) as T;
}

const stripTags = (text: string) => text.replace(/<[^>]+>/g, "").trim();

async function loadCatalog(): Promise<StaticCatalog> {
  const versions = await fetchJson<string[]>(
    "https://ddragon.leagueoflegends.com/api/versions.json",
  );
  const version = versions[0];
  if (!version) throw new Error("Data Dragon did not return a game version.");
  const base = `https://ddragon.leagueoflegends.com/cdn/${version}/data/pt_BR`;

  const [championCatalog, rawItems, rawRunes, rawSpells] = await Promise.all([
    getChampionCatalog(),
    fetchJson<{ data: Record<string, RawItem> }>(`${base}/item.json`),
    fetchJson<RawRuneStyle[]>(`${base}/runesReforged.json`),
    fetchJson<{ data: Record<string, RawSpell> }>(`${base}/summoner.json`),
  ]);

  const champions = [...championCatalog.values()]
    .map((champion) => ({
      id: champion.championId,
      key: champion.championKey,
      name: champion.name,
      englishName: champion.englishName,
      difficulty: champion.difficulty,
    }))
    .sort((left, right) => left.name.localeCompare(right.name, "pt-BR"));

  const knownItemIds = new Set(
    Object.keys(rawItems.data).map(Number).filter(Number.isInteger),
  );
  const items: CatalogItem[] = [];
  const itemKeys = new Set<string>();
  for (const [rawId, item] of Object.entries(rawItems.data)) {
    const id = Number(rawId);
    if (!Number.isInteger(id)) continue;
    if (!item.gold.purchasable || item.inStore === false) continue;
    if (item.maps && item.maps[summonersRiftMap] !== true) continue;
    if (item.requiredChampion || item.requiredAlly) continue;
    if (isArenaVariantItemId(id, knownItemIds)) continue;

    const into = (item.into ?? []).map(Number).filter(Number.isInteger);
    const from = (item.from ?? []).map(Number).filter(Number.isInteger);
    const tags = item.tags ?? [];
    const itemKey = `${item.name.trim().toLocaleLowerCase("pt-BR")}|${item.gold.total}`;
    if (itemKeys.has(itemKey)) continue;
    itemKeys.add(itemKey);
    items.push({
      id,
      name: item.name,
      plainText: item.plaintext ?? "",
      goldTotal: item.gold.total,
      goldBase: item.gold.base,
      tags,
      from,
      into,
      kind: classifyItem({
        tags,
        into,
        goldTotal: item.gold.total,
        purchasable: item.gold.purchasable,
      }),
    });
  }
  items.sort((left, right) => left.name.localeCompare(right.name, "pt-BR"));

  const runeStyles = rawRunes.map((style) => ({
    id: style.id,
    key: style.key,
    name: style.name,
    icon: style.icon,
    slots: style.slots.map((slot) =>
      slot.runes.map((rune) => ({
        id: rune.id,
        key: rune.key,
        name: rune.name,
        icon: rune.icon,
        shortDescription: stripTags(rune.shortDesc ?? ""),
      })),
    ),
  }));

  const spells = Object.values(rawSpells.data)
    .filter((spell) => spell.modes.includes("CLASSIC"))
    .map((spell) => ({
      id: Number(spell.key),
      key: spell.id,
      name: spell.name,
      description: stripTags(spell.description),
      image: spell.image.full,
    }))
    .filter((spell) => Number.isInteger(spell.id))
    .sort((left, right) => left.name.localeCompare(right.name, "pt-BR"));

  return { version, champions, items, runeStyles, spells };
}

export function getStaticCatalog(): Promise<StaticCatalog> {
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const value = loadCatalog();
  cached = { expiresAt: Date.now() + cacheDurationMs, value };
  void value.catch(() => {
    if (cached?.value === value) cached = null;
  });
  return value;
}

/** Classificador usado pelas agregações de build (botas, itens completos, outros). */
export async function getItemClassifier(): Promise<(itemId: number) => ItemClass> {
  const catalog = await getStaticCatalog();
  const kinds = new Map(catalog.items.map((item) => [item.id, item.kind]));
  return (itemId) => kinds.get(itemId) ?? "OTHER";
}
