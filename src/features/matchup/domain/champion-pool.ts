export const poolStorageKey = "ahriademia:pool:v1";
export const maxPoolSize = 20;

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export function parsePool(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const keys = parsed.filter(
      (key): key is string => typeof key === "string" && /^[A-Za-z0-9]{2,30}$/.test(key),
    );
    return [...new Set(keys)].slice(0, maxPoolSize);
  } catch {
    return [];
  }
}

export function togglePoolChampion(pool: readonly string[], championKey: string): string[] {
  if (pool.includes(championKey)) return pool.filter((key) => key !== championKey);
  if (pool.length >= maxPoolSize) return [...pool];
  return [...pool, championKey];
}

export function loadPool(storage?: StorageLike): string[] {
  try {
    return parsePool((storage ?? window.localStorage).getItem(poolStorageKey));
  } catch {
    return [];
  }
}

export function savePool(pool: readonly string[], storage?: StorageLike): boolean {
  try {
    (storage ?? window.localStorage).setItem(poolStorageKey, JSON.stringify(pool));
    return true;
  } catch {
    return false;
  }
}
