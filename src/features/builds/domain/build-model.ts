import type { ChampionRole } from "../../tier-list/domain/champion-entry";

export const maxItems = 6;
export const maxSavedBuilds = 50;
export const maxNameLength = 60;
export const maxNotesLength = 600;

const roles: readonly ChampionRole[] = ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"];

export type BuildRunes = {
  primaryStyleId: number | null;
  keystoneId: number | null;
  /** Uma runa por linha (linhas 1 a 3 da árvore primária). */
  primaryPerkIds: [number | null, number | null, number | null];
  secondaryStyleId: number | null;
  /** Até duas runas, sempre de linhas diferentes da árvore secundária. */
  secondaryPerkIds: number[];
};

export type SavedBuild = {
  id: string;
  name: string;
  championKey: string;
  role: ChampionRole | null;
  /** Itens em ordem de prioridade de compra, incluindo as botas. */
  itemIds: number[];
  runes: BuildRunes;
  spellIds: number[];
  notes: string;
  createdAt: string;
  updatedAt: string;
};

/** Árvore de runas do Data Dragon: linha 0 = pedras-chave, linhas 1 a 3 = runas comuns. */
export type RuneTreeLike = {
  id: number;
  slots: ReadonlyArray<ReadonlyArray<{ id: number }>>;
};

export function generateId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }
  return `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function emptyRunes(): BuildRunes {
  return {
    primaryStyleId: null,
    keystoneId: null,
    primaryPerkIds: [null, null, null],
    secondaryStyleId: null,
    secondaryPerkIds: [],
  };
}

export function emptyBuild(
  championKey = "",
  role: ChampionRole | null = null,
  now = new Date(),
): SavedBuild {
  const timestamp = now.toISOString();
  return {
    id: generateId(),
    name: "",
    championKey,
    role,
    itemIds: [],
    runes: emptyRunes(),
    spellIds: [],
    notes: "",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

const isPositiveInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0;

const positiveOrNull = (value: unknown): number | null =>
  isPositiveInteger(value) ? value : null;

function validDate(value: unknown, fallback: string): string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value))
    ? new Date(value).toISOString()
    : fallback;
}

/**
 * Valida qualquer entrada externa (armazenamento local, importação ou link
 * compartilhado) e devolve uma build segura, ou null se não houver o mínimo.
 */
export function sanitizeBuild(input: unknown, now = new Date()): SavedBuild | null {
  if (typeof input !== "object" || input === null) return null;
  const raw = input as Record<string, unknown>;

  const championKey =
    typeof raw.championKey === "string" && /^[A-Za-z0-9]{2,30}$/.test(raw.championKey)
      ? raw.championKey
      : null;
  if (!championKey) return null;

  const fallbackDate = now.toISOString();
  const rawRunes =
    typeof raw.runes === "object" && raw.runes !== null
      ? (raw.runes as Record<string, unknown>)
      : {};
  const rawPrimaryPerks = Array.isArray(rawRunes.primaryPerkIds)
    ? rawRunes.primaryPerkIds
    : [];
  const secondaryPerks = Array.isArray(rawRunes.secondaryPerkIds)
    ? [...new Set(rawRunes.secondaryPerkIds.filter(isPositiveInteger))].slice(0, 2)
    : [];

  return {
    id: typeof raw.id === "string" && raw.id.length > 0 && raw.id.length <= 80 ? raw.id : generateId(),
    name: typeof raw.name === "string" ? raw.name.trim().slice(0, maxNameLength) : "",
    championKey,
    role:
      typeof raw.role === "string" && roles.includes(raw.role as ChampionRole)
        ? (raw.role as ChampionRole)
        : null,
    itemIds: Array.isArray(raw.itemIds)
      ? [...new Set(raw.itemIds.filter(isPositiveInteger))].slice(0, maxItems)
      : [],
    runes: {
      primaryStyleId: positiveOrNull(rawRunes.primaryStyleId),
      keystoneId: positiveOrNull(rawRunes.keystoneId),
      primaryPerkIds: [
        positiveOrNull(rawPrimaryPerks[0]),
        positiveOrNull(rawPrimaryPerks[1]),
        positiveOrNull(rawPrimaryPerks[2]),
      ],
      secondaryStyleId: positiveOrNull(rawRunes.secondaryStyleId),
      secondaryPerkIds: secondaryPerks,
    },
    spellIds: Array.isArray(raw.spellIds)
      ? [...new Set(raw.spellIds.filter(isPositiveInteger))].slice(0, 2)
      : [],
    notes: typeof raw.notes === "string" ? raw.notes.slice(0, maxNotesLength) : "",
    createdAt: validDate(raw.createdAt, fallbackDate),
    updatedAt: validDate(raw.updatedAt, fallbackDate),
  };
}

/** Mensagens (em português) do que falta para salvar; vazio = pode salvar. */
export function validateForSave(build: SavedBuild): string[] {
  const problems: string[] = [];
  if (build.name.trim().length === 0) problems.push("Dê um nome para a build.");
  if (!build.championKey) problems.push("Escolha um campeão.");
  return problems;
}

export function addItem(build: SavedBuild, itemId: number): SavedBuild {
  if (build.itemIds.length >= maxItems || build.itemIds.includes(itemId)) return build;
  return { ...build, itemIds: [...build.itemIds, itemId] };
}

export function removeItemAt(build: SavedBuild, index: number): SavedBuild {
  if (index < 0 || index >= build.itemIds.length) return build;
  return { ...build, itemIds: build.itemIds.filter((_, position) => position !== index) };
}

export function moveItem(build: SavedBuild, from: number, to: number): SavedBuild {
  const { itemIds } = build;
  if (
    from === to ||
    from < 0 ||
    to < 0 ||
    from >= itemIds.length ||
    to >= itemIds.length
  ) {
    return build;
  }
  const next = [...itemIds];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved!);
  return { ...build, itemIds: next };
}

export function setPrimaryStyle(build: SavedBuild, styleId: number | null): SavedBuild {
  if (build.runes.primaryStyleId === styleId) return build;
  const conflictsWithSecondary = styleId !== null && build.runes.secondaryStyleId === styleId;
  return {
    ...build,
    runes: {
      ...build.runes,
      primaryStyleId: styleId,
      keystoneId: null,
      primaryPerkIds: [null, null, null],
      ...(conflictsWithSecondary
        ? { secondaryStyleId: null, secondaryPerkIds: [] }
        : {}),
    },
  };
}

export function setSecondaryStyle(build: SavedBuild, styleId: number | null): SavedBuild {
  if (build.runes.secondaryStyleId === styleId) return build;
  // A árvore secundária não pode repetir a primária.
  if (styleId !== null && styleId === build.runes.primaryStyleId) return build;
  return {
    ...build,
    runes: { ...build.runes, secondaryStyleId: styleId, secondaryPerkIds: [] },
  };
}

/** Seleciona a pedra-chave (linha 0) ou a runa da linha correspondente da árvore primária. */
export function selectPrimaryPerk(
  build: SavedBuild,
  tree: RuneTreeLike,
  perkId: number,
): SavedBuild {
  if (build.runes.primaryStyleId !== tree.id) return build;
  const row = tree.slots.findIndex((slot) => slot.some((rune) => rune.id === perkId));
  if (row < 0) return build;
  if (row === 0) {
    return { ...build, runes: { ...build.runes, keystoneId: perkId } };
  }
  if (row > 3) return build;
  const perks: BuildRunes["primaryPerkIds"] = [...build.runes.primaryPerkIds];
  perks[row - 1] = perkId;
  return { ...build, runes: { ...build.runes, primaryPerkIds: perks } };
}

/** Seleciona uma runa secundária: no máximo duas, e nunca duas da mesma linha. */
export function selectSecondaryPerk(
  build: SavedBuild,
  tree: RuneTreeLike,
  perkId: number,
): SavedBuild {
  if (build.runes.secondaryStyleId !== tree.id) return build;
  const rowOf = (id: number) =>
    tree.slots.findIndex((slot) => slot.some((rune) => rune.id === id));
  const row = rowOf(perkId);
  if (row < 1 || row > 3) return build;

  const current = build.runes.secondaryPerkIds;
  if (current.includes(perkId)) {
    return {
      ...build,
      runes: {
        ...build.runes,
        secondaryPerkIds: current.filter((id) => id !== perkId),
      },
    };
  }
  const sameRowRemoved = current.filter((id) => rowOf(id) !== row);
  // Já com duas runas de linhas diferentes: a mais antiga dá lugar à nova.
  const next = [...sameRowRemoved, perkId].slice(-2);
  return { ...build, runes: { ...build.runes, secondaryPerkIds: next } };
}

export function setSpell(build: SavedBuild, slot: 0 | 1, spellId: number | null): SavedBuild {
  const next: Array<number | null> = [build.spellIds[0] ?? null, build.spellIds[1] ?? null];
  const other = slot === 0 ? 1 : 0;
  if (spellId !== null && next[other] === spellId) {
    // Repetir o feitiço da outra posição troca os dois de lugar.
    next[other] = next[slot];
  }
  next[slot] = spellId;
  return { ...build, spellIds: next.filter((id): id is number => id !== null) };
}

export type BuildCompleteness = {
  items: number;
  keystone: boolean;
  primaryPerks: number;
  secondaryPerks: number;
  spells: number;
  complete: boolean;
};

export function buildCompleteness(build: SavedBuild): BuildCompleteness {
  const primaryPerks = build.runes.primaryPerkIds.filter((id) => id !== null).length;
  const secondaryPerks = build.runes.secondaryPerkIds.length;
  const keystone = build.runes.keystoneId !== null;
  return {
    items: build.itemIds.length,
    keystone,
    primaryPerks,
    secondaryPerks,
    spells: build.spellIds.length,
    complete:
      build.itemIds.length === maxItems &&
      keystone &&
      primaryPerks === 3 &&
      secondaryPerks === 2 &&
      build.spellIds.length === 2,
  };
}

export function totalGold(
  build: SavedBuild,
  goldFor: (itemId: number) => number | undefined,
): number {
  return build.itemIds.reduce((sum, itemId) => sum + (goldFor(itemId) ?? 0), 0);
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): string {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

const maxSharedLength = 4000;

/** Codifica a build num trecho seguro para URL (sem id e sem datas). */
export function encodeBuildForShare(build: SavedBuild): string {
  const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...shared } = build;
  return toBase64Url(JSON.stringify(shared));
}

export function decodeSharedBuild(encoded: string, now = new Date()): SavedBuild | null {
  if (!encoded || encoded.length > maxSharedLength) return null;
  try {
    const parsed: unknown = JSON.parse(fromBase64Url(encoded));
    if (typeof parsed !== "object" || parsed === null) return null;
    // Cada compartilhamento vira uma build nova: nunca reaproveita ids de terceiros.
    const { id: _ignoredId, ...rest } = parsed as Record<string, unknown>;
    return sanitizeBuild(rest, now);
  } catch {
    return null;
  }
}
