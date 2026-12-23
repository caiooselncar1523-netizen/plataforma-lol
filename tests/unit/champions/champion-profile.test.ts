import assert from "node:assert/strict";
import { test } from "vitest";
import {
  buildInsightsFromRows,
  chooseRole,
  choosePatch,
  deriveRoleSummaries,
  matchupInsightsFromRows,
  type BuildRowInput,
  type ChampionStatInput,
} from "../../../src/features/champions/application/champion-profile";
import { lookupMatchups } from "../../../src/features/matchup/application/matchup-lookup";

const row = (
  kind: string,
  key: string,
  games: number,
  wins: number,
): BuildRowInput => ({ role: "MID", kind, key, games, wins });

const stat = (role: ChampionStatInput["role"], games: number): ChampionStatInput => ({
  patch: "16.23",
  role,
  tier: "A",
  score: 80,
  winRate: 51,
  pickRate: 8,
  banRate: 2,
  kda: 2.5,
  games,
  roleRate: 50,
});

test("deriveRoleSummaries usa a tier list e cai para a amostra de build", () => {
  const roles = deriveRoleSummaries(
    [stat("MID", 300)],
    [
      { role: "SUPPORT", kind: "SPELLS", key: "4-14", games: 40, wins: 20 },
      { role: "SUPPORT", kind: "SPELLS", key: "3-4", games: 10, wins: 4 },
      { role: "MID", kind: "SPELLS", key: "4-14", games: 999, wins: 1 },
    ],
  );
  assert.deepEqual(roles, [
    { role: "MID", games: 300 },
    { role: "SUPPORT", games: 50 },
  ]);
  assert.equal(chooseRole(null, roles), "MID");
  assert.equal(chooseRole("TOP", roles), "TOP", "função pedida vence, mesmo sem dados");
  assert.equal(chooseRole(null, []), null);
});

test("choosePatch prefere o pedido e cai para o mais recente", () => {
  assert.equal(choosePatch("16.22", ["16.23", "16.22"]), "16.22");
  assert.equal(choosePatch(null, ["16.23", "16.22"]), "16.23");
  assert.equal(choosePatch(null, []), null);
});

test("buildInsightsFromRows calcula taxa de uso, confiabilidade e ordem", () => {
  const rows = [
    row("SPELLS", "4-14", 80, 42),
    row("SPELLS", "3-4", 20, 8),
    row("ITEM", "3031", 70, 40),
    row("ITEM", "3036", 30, 12),
    row("BOOTS", "3020", 60, 33),
    row("CORE_ITEMS", "3031-3036-3072", 50, 24),
    row("CORE_ITEMS", "3031-3036-3094", 25, 20),
    row("CORE_ITEMS", "3031-3072-3094", 4, 4),
    row("RUNES", "8112-8100-8300", 55, 30),
    row(
      "RUNE_PAGE",
      "8112-8100-8300|8112,8126,8138,8135|8304,8345|5008,5008,5011",
      40,
      22,
    ),
  ];
  const insights = buildInsightsFromRows(rows, 20);

  assert.equal(insights.sampleGames, 100);
  assert.equal(insights.reliability, "reliable");
  assert.equal(insights.items[0]?.itemId, 3031);
  assert.equal(insights.items[0]?.usageRate, 70);
  assert.equal(insights.items[0]?.winRate, 57.14);
  assert.equal(insights.boots[0]?.itemId, 3020);
  assert.deepEqual(insights.runes[0], {
    keystoneId: 8112,
    primaryStyleId: 8100,
    secondaryStyleId: 8300,
    games: 55,
    wins: 30,
    winRate: 54.55,
    usageRate: 55,
    // 55 partidas: acima do mínimo (20), mas abaixo de 3x o mínimo (60).
    reliability: "low",
  });
  assert.deepEqual(insights.runePages[0], {
    keystoneId: 8112,
    primaryStyleId: 8100,
    secondaryStyleId: 8300,
    primaryPerkIds: [8112, 8126, 8138, 8135],
    secondaryPerkIds: [8304, 8345],
    statPerkIds: [5008, 5008, 5011],
    games: 40,
    wins: 22,
    winRate: 55,
    usageRate: 40,
    reliability: "low",
  });
  assert.deepEqual(insights.spells[0]?.spellIds, [4, 14]);

  assert.deepEqual(
    insights.coresMostUsed.map((core) => core.itemIds.join("-")),
    ["3031-3036-3072", "3031-3036-3094", "3031-3072-3094"],
  );
  // 4 vitórias em 4 partidas é amostra insuficiente: não pode liderar "melhor desempenho".
  assert.deepEqual(
    insights.coresBestPerforming.map((core) => core.itemIds.join("-")),
    ["3031-3036-3094", "3031-3036-3072"],
  );
  assert.equal(insights.coresMostUsed[2]?.reliability, "insufficient");
});

test("buildInsightsFromRows sem dados devolve amostra insuficiente e listas vazias", () => {
  const insights = buildInsightsFromRows([], 20);
  assert.equal(insights.sampleGames, 0);
  assert.equal(insights.reliability, "insufficient");
  assert.deepEqual(insights.items, []);
  assert.deepEqual(insights.coresBestPerforming, []);
  assert.deepEqual(insights.runePages, []);
});

test("matchupInsightsFromRows separa favoráveis, difíceis e amostra pequena", () => {
  const insights = matchupInsightsFromRows(
    [
      { role: "MID", opponentId: 1, games: 60, wins: 36 },
      { role: "MID", opponentId: 2, games: 60, wins: 20 },
      { role: "MID", opponentId: 3, games: 5, wins: 5 },
    ],
    15,
  );
  assert.deepEqual(insights.favorable.map((m) => m.opponentId), [1]);
  assert.deepEqual(insights.challenging.map((m) => m.opponentId), [2]);
  assert.equal(insights.limitedCount, 1);
  assert.equal(insights.minimumGames, 15);
});

test("lookupMatchups destaca o pool do jogador sem recomendar amostra insuficiente", () => {
  const lookup = lookupMatchups({
    rows: [
      { championId: 1, games: 100, wins: 60 },
      { championId: 2, games: 40, wins: 26 },
      { championId: 3, games: 5, wins: 5 },
    ],
    minimumGames: 15,
    poolIds: [3, 2, 99, 1],
  });

  assert.deepEqual(
    lookup.pool.map((option) => option.championId),
    [1, 2, 3],
    "confiáveis primeiro, amostra insuficiente por último",
  );
  assert.equal(lookup.pool[2]?.reliability, "insufficient");
  assert.deepEqual(lookup.poolWithoutData, [99]);
  assert.ok(!lookup.ranked.favorable.some((option) => option.championId === 3));
});
