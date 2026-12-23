import type { ChampionRole } from "../../tier-list/domain/champion-entry";
import { rankMatchupOptions } from "../../matchup/domain/matchup-options";
import {
  classifySample,
  winRatePercent,
  wilsonLowerBound,
  type SampleReliability,
} from "../domain/reliability";

export type ChampionStatInput = {
  patch: string;
  role: ChampionRole;
  tier: string;
  score: number;
  winRate: number;
  pickRate: number;
  banRate: number;
  kda: number;
  games: number;
  roleRate: number;
};

export type BuildRowInput = {
  role: ChampionRole;
  kind: string;
  key: string;
  games: number;
  wins: number;
};

export type MatchupRowInput = {
  role: ChampionRole;
  opponentId: number;
  games: number;
  wins: number;
};

export type UsageDto = {
  games: number;
  wins: number;
  winRate: number;
  /** Participação nas partidas da amostra de build deste campeão e função. */
  usageRate: number;
  reliability: SampleReliability;
};

export type ItemUsageDto = UsageDto & { itemId: number };
export type CoreBuildDto = UsageDto & { itemIds: number[] };
export type RunePageDto = UsageDto & {
  keystoneId: number;
  primaryStyleId: number;
  secondaryStyleId: number;
};
export type DetailedRunePageDto = RunePageDto & {
  primaryPerkIds: number[];
  secondaryPerkIds: number[];
  statPerkIds: number[];
};
export type SpellPairDto = UsageDto & { spellIds: [number, number] };

export type BuildInsightsDto = {
  sampleGames: number;
  reliability: SampleReliability;
  items: ItemUsageDto[];
  boots: ItemUsageDto[];
  coresMostUsed: CoreBuildDto[];
  coresBestPerforming: CoreBuildDto[];
  runes: RunePageDto[];
  runePages: DetailedRunePageDto[];
  spells: SpellPairDto[];
};

export type MatchupDto = {
  opponentId: number;
  games: number;
  wins: number;
  winRate: number;
  advantage: number;
  reliability: SampleReliability;
};

export type MatchupInsightsDto = {
  favorable: MatchupDto[];
  challenging: MatchupDto[];
  limitedCount: number;
  minimumGames: number;
};

export type RoleSummary = {
  role: ChampionRole;
  games: number;
};

const parseIds = (key: string): number[] =>
  key
    .split("-")
    .map(Number)
    .filter((value) => Number.isInteger(value) && value > 0);

const byUsage = <T extends { games: number; wins: number }>(left: T, right: T) =>
  right.games - left.games || right.wins - left.wins;

/** Funções em que o campeão aparece, da mais jogada para a menos jogada. */
export function deriveRoleSummaries(
  stats: readonly ChampionStatInput[],
  builds: readonly BuildRowInput[],
): RoleSummary[] {
  const games = new Map<ChampionRole, number>();
  for (const stat of stats) games.set(stat.role, stat.games);

  // Sem linha de estatística (amostra abaixo do mínimo da tier list), as partidas
  // com feitiços registrados dão a medida da amostra de build.
  const buildGames = new Map<ChampionRole, number>();
  for (const row of builds) {
    if (row.kind !== "SPELLS") continue;
    buildGames.set(row.role, (buildGames.get(row.role) ?? 0) + row.games);
  }
  for (const [role, value] of buildGames) {
    if (!games.has(role)) games.set(role, value);
  }

  return [...games.entries()]
    .map(([role, value]) => ({ role, games: value }))
    .sort((left, right) => right.games - left.games);
}

export function chooseRole(
  requested: ChampionRole | null,
  roles: readonly RoleSummary[],
): ChampionRole | null {
  return requested ?? roles[0]?.role ?? null;
}

export function choosePatch(
  requested: string | null,
  availablePatches: readonly string[],
): string | null {
  return requested ?? availablePatches[0] ?? null;
}

function sampleGamesFor(rows: readonly BuildRowInput[]): number {
  const sumOf = (kind: string) =>
    rows.filter((row) => row.kind === kind).reduce((total, row) => total + row.games, 0);
  const fromSpells = sumOf("SPELLS");
  if (fromSpells > 0) return fromSpells;
  const fromRunes = sumOf("RUNES");
  if (fromRunes > 0) return fromRunes;
  const fromBoots = sumOf("BOOTS");
  if (fromBoots > 0) return fromBoots;
  return rows
    .filter((row) => row.kind === "ITEM")
    .reduce((highest, row) => Math.max(highest, row.games), 0);
}

export function buildInsightsFromRows(
  allRows: readonly BuildRowInput[],
  minimumGames: number,
  limits = { items: 12, boots: 4, cores: 8, runes: 5, spells: 4 },
): BuildInsightsDto {
  const sampleGames = sampleGamesFor(allRows);
  const usage = (row: BuildRowInput): UsageDto => ({
    games: row.games,
    wins: row.wins,
    winRate: winRatePercent(row.wins, row.games),
    usageRate: sampleGames > 0 ? Math.round((row.games / sampleGames) * 10000) / 100 : 0,
    reliability: classifySample(row.games, minimumGames),
  });
  const ofKind = (kind: string) =>
    allRows.filter((row) => row.kind === kind).sort(byUsage);

  const items = ofKind("ITEM")
    .slice(0, limits.items)
    .map((row) => ({ itemId: parseIds(row.key)[0] ?? 0, ...usage(row) }))
    .filter((item) => item.itemId > 0);
  const boots = ofKind("BOOTS")
    .slice(0, limits.boots)
    .map((row) => ({ itemId: parseIds(row.key)[0] ?? 0, ...usage(row) }))
    .filter((item) => item.itemId > 0);

  const cores = ofKind("CORE_ITEMS")
    .map((row) => ({ row, itemIds: parseIds(row.key) }))
    .filter(({ itemIds }) => itemIds.length > 0);
  const coresMostUsed = cores
    .slice(0, limits.cores)
    .map(({ row, itemIds }) => ({ itemIds, ...usage(row) }));
  // "Melhor desempenho" só considera núcleos com amostra mínima e ordena pelo
  // limite de Wilson, para uma build rara com poucas vitórias não ganhar destaque.
  const coresBestPerforming = cores
    .filter(({ row }) => classifySample(row.games, minimumGames) !== "insufficient")
    .sort(
      (left, right) =>
        wilsonLowerBound(right.row.wins, right.row.games) -
          wilsonLowerBound(left.row.wins, left.row.games) ||
        right.row.games - left.row.games,
    )
    .slice(0, limits.cores)
    .map(({ row, itemIds }) => ({ itemIds, ...usage(row) }));

  const runes = ofKind("RUNES")
    .slice(0, limits.runes)
    .flatMap((row) => {
      const [keystoneId, primaryStyleId, secondaryStyleId] = parseIds(row.key);
      return keystoneId && primaryStyleId && secondaryStyleId
        ? [{ keystoneId, primaryStyleId, secondaryStyleId, ...usage(row) }]
        : [];
    });
  const runePageCounts = new Map<string, number>();
  const selectedRuneKeys = new Set(
    runes.map(
      ({ keystoneId, primaryStyleId, secondaryStyleId }) =>
        `${keystoneId}-${primaryStyleId}-${secondaryStyleId}`,
    ),
  );
  const runePages = ofKind("RUNE_PAGE").flatMap((row) => {
    const [base, primaryText, secondaryText, statText] = row.key.split("|");
    if (
      !base ||
      !primaryText ||
      !secondaryText ||
      !statText ||
      !selectedRuneKeys.has(base)
    ) {
      return [];
    }
    const count = runePageCounts.get(base) ?? 0;
    if (count >= 3) return [];
    const [keystoneId, primaryStyleId, secondaryStyleId] = parseIds(base);
    const primaryPerkIds = primaryText.split(",").map(Number);
    const secondaryPerkIds = secondaryText.split(",").map(Number);
    const statPerkIds = statText.split(",").map(Number);
    if (
      !keystoneId ||
      !primaryStyleId ||
      !secondaryStyleId ||
      primaryPerkIds.length !== 4 ||
      secondaryPerkIds.length !== 2 ||
      statPerkIds.length !== 3 ||
      [...primaryPerkIds, ...secondaryPerkIds, ...statPerkIds].some(
        (id) => !Number.isInteger(id) || id < 1,
      )
    ) {
      return [];
    }
    runePageCounts.set(base, count + 1);
    return [
      {
        keystoneId,
        primaryStyleId,
        secondaryStyleId,
        primaryPerkIds,
        secondaryPerkIds,
        statPerkIds,
        ...usage(row),
      },
    ];
  });
  const spells = ofKind("SPELLS")
    .slice(0, limits.spells)
    .flatMap((row) => {
      const [first, second] = parseIds(row.key);
      return first && second
        ? [{ spellIds: [first, second] as [number, number], ...usage(row) }]
        : [];
    });

  return {
    sampleGames,
    reliability: classifySample(sampleGames, minimumGames),
    items,
    boots,
    coresMostUsed,
    coresBestPerforming,
    runes,
    runePages,
    spells,
  };
}

export function matchupInsightsFromRows(
  rows: readonly MatchupRowInput[],
  minimumGames: number,
  limit = 6,
): MatchupInsightsDto {
  const ranked = rankMatchupOptions(
    rows.map((row) => ({
      championId: row.opponentId,
      games: row.games,
      wins: row.wins,
    })),
    minimumGames,
    limit,
  );
  const toDto = (option: (typeof ranked.favorable)[number]): MatchupDto => ({
    opponentId: option.championId,
    games: option.games,
    wins: option.wins,
    winRate: option.winRate,
    advantage: option.advantage,
    reliability: option.reliability,
  });
  const limitedCount = rows.filter(
    (row) => classifySample(row.games, minimumGames) === "insufficient",
  ).length;
  return {
    favorable: ranked.favorable.map(toDto),
    challenging: ranked.challenging.map(toDto),
    limitedCount,
    minimumGames,
  };
}
