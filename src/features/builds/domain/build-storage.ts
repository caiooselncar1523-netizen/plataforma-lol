import {
  generateId,
  maxSavedBuilds,
  sanitizeBuild,
  type SavedBuild,
} from "./build-model";

export const buildStorageKey = "ahriademia:builds:v1";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

/** Lê o JSON salvo descartando entradas inválidas; nunca lança. */
export function parseStoredBuilds(raw: string | null): SavedBuild[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const builds: SavedBuild[] = [];
    for (const entry of parsed) {
      const build = sanitizeBuild(entry);
      if (!build || seen.has(build.id)) continue;
      seen.add(build.id);
      builds.push(build);
    }
    return builds.slice(0, maxSavedBuilds);
  } catch {
    return [];
  }
}

export function loadBuilds(storage?: StorageLike): SavedBuild[] {
  try {
    const target = storage ?? window.localStorage;
    return parseStoredBuilds(target.getItem(buildStorageKey));
  } catch {
    return [];
  }
}

/** Devolve false se o navegador bloquear ou lotar o armazenamento (aba anônima, por exemplo). */
export function saveBuilds(builds: readonly SavedBuild[], storage?: StorageLike): boolean {
  try {
    const target = storage ?? window.localStorage;
    target.setItem(buildStorageKey, JSON.stringify(builds.slice(0, maxSavedBuilds)));
    return true;
  } catch {
    return false;
  }
}

/** Insere ou atualiza uma build, mantendo a mais recente primeiro. */
export function upsertBuild(
  builds: readonly SavedBuild[],
  build: SavedBuild,
  now = new Date(),
): { builds: SavedBuild[]; limitReached: boolean } {
  const exists = builds.some((entry) => entry.id === build.id);
  if (!exists && builds.length >= maxSavedBuilds) {
    return { builds: [...builds], limitReached: true };
  }
  const updated = { ...build, updatedAt: now.toISOString() };
  return {
    builds: [updated, ...builds.filter((entry) => entry.id !== build.id)],
    limitReached: false,
  };
}

export function deleteBuild(builds: readonly SavedBuild[], id: string): SavedBuild[] {
  return builds.filter((entry) => entry.id !== id);
}

export function duplicateBuild(build: SavedBuild, now = new Date()): SavedBuild {
  const timestamp = now.toISOString();
  return {
    ...build,
    id: generateId(),
    name: `${build.name} (cópia)`.slice(0, 60),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export function exportBuildsJson(builds: readonly SavedBuild[]): string {
  return JSON.stringify(builds, null, 2);
}

export type ImportResult = {
  builds: SavedBuild[];
  imported: number;
  skipped: number;
};

/** Importa um arquivo de builds sem sobrescrever as existentes (ids novos). */
export function importBuildsJson(text: string, existing: readonly SavedBuild[]): ImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { builds: [...existing], imported: 0, skipped: 0 };
  }
  const entries = Array.isArray(parsed) ? parsed : [parsed];
  const merged = [...existing];
  let imported = 0;
  let skipped = 0;
  for (const entry of entries) {
    const build = sanitizeBuild(entry);
    if (!build || build.name.length === 0 || merged.length >= maxSavedBuilds) {
      skipped += 1;
      continue;
    }
    merged.unshift({ ...build, id: generateId() });
    imported += 1;
  }
  return { builds: merged, imported, skipped };
}
