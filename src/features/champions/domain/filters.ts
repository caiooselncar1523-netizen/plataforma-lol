import type { ChampionRole } from "../../tier-list/domain/champion-entry";

export const roleSlugs: Record<string, ChampionRole> = {
  top: "TOP",
  jungle: "JUNGLE",
  mid: "MID",
  adc: "ADC",
  support: "SUPPORT",
};

export const eloSlugs = [
  "all",
  "iron",
  "bronze",
  "silver",
  "gold",
  "platinum",
  "emerald",
  "diamond",
  "master",
] as const;
export type EloSlug = (typeof eloSlugs)[number];

export type EloBucketName =
  | "ALL"
  | "BRONZE_PLUS"
  | "SILVER_PLUS"
  | "GOLD_PLUS"
  | "PLATINUM_PLUS"
  | "EMERALD_PLUS"
  | "DIAMOND_PLUS"
  | "MASTER_PLUS";

// Mesmo mapeamento da API da tier list: "Ferro+" equivale a todas as partidas.
const eloBuckets: Record<EloSlug, EloBucketName> = {
  all: "ALL",
  iron: "ALL",
  bronze: "BRONZE_PLUS",
  silver: "SILVER_PLUS",
  gold: "GOLD_PLUS",
  platinum: "PLATINUM_PLUS",
  emerald: "EMERALD_PLUS",
  diamond: "DIAMOND_PLUS",
  master: "MASTER_PLUS",
};

export const eloLabels: Record<EloSlug, string> = {
  all: "Todos os elos",
  iron: "Ferro+",
  bronze: "Bronze+",
  silver: "Prata+",
  gold: "Ouro+",
  platinum: "Platina+",
  emerald: "Esmeralda+",
  diamond: "Diamante+",
  master: "Mestre+",
};

export type ChampionFilters = {
  role: ChampionRole | null;
  elo: EloSlug;
  eloBucket: EloBucketName;
  patch: string | null;
};

export type FilterParseResult =
  | { ok: true; value: ChampionFilters }
  | { ok: false; error: string };

const patchPattern = /^\d{1,3}\.\d{1,3}$/;

export function isValidPatch(patch: string): boolean {
  return patchPattern.test(patch);
}

export function parseChampionFilters(params: URLSearchParams): FilterParseResult {
  const region = params.get("regiao")?.toLowerCase() ?? "br";
  if (region !== "br") {
    return { ok: false, error: "Only the BR region is available." };
  }

  const roleParam = params.get("funcao")?.toLowerCase() ?? null;
  if (roleParam !== null && roleParam !== "all" && !roleSlugs[roleParam]) {
    return { ok: false, error: "Invalid role filter." };
  }

  const eloParam = (params.get("elo")?.toLowerCase() ?? "all") as EloSlug;
  if (!eloSlugs.includes(eloParam)) {
    return { ok: false, error: "Invalid elo filter." };
  }

  const patchParam = params.get("patch");
  if (patchParam !== null && !isValidPatch(patchParam)) {
    return { ok: false, error: "Invalid patch format." };
  }

  return {
    ok: true,
    value: {
      role: roleParam && roleParam !== "all" ? roleSlugs[roleParam]! : null,
      elo: eloParam,
      eloBucket: eloBuckets[eloParam],
      patch: patchParam,
    },
  };
}

export function comparePatchesDescending(left: string, right: string): number {
  const leftParts = left.split(".").map(Number);
  const rightParts = right.split(".").map(Number);
  for (let index = 0; index < Math.max(leftParts.length, rightParts.length); index += 1) {
    const difference = (rightParts[index] ?? 0) - (leftParts[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

export function isChampionKey(value: string): boolean {
  return /^[A-Za-z0-9]{2,30}$/.test(value);
}
