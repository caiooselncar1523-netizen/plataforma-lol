import assert from "node:assert/strict";
import { test } from "vitest";
import {
  aggregateMatchupStats,
  type MatchupMatch,
} from "../../../src/features/champions/application/aggregate-matchups";
import {
  describeOption,
  rankMatchupOptions,
  summarizeDirectMatchup,
  toMatchupOption,
} from "../../../src/features/matchup/domain/matchup-options";

const base = { patch: "16.23", eloBucket: "GOLD_PLUS" };

test("agrega confrontos diretos nas duas direções", () => {
  const input: MatchupMatch[] = [
    {
      ...base,
      matchId: "BR1_1",
      participants: [
        { championId: 103, role: "MID", won: true, teamId: 100 },
        { championId: 238, role: "MID", won: false, teamId: 200 },
        { championId: 64, role: "JUNGLE", won: true, teamId: 100 },
        { championId: 60, role: "JUNGLE", won: false, teamId: 200 },
      ],
    },
    {
      ...base,
      matchId: "BR1_2",
      participants: [
        { championId: 103, role: "MID", won: false, teamId: 200 },
        { championId: 238, role: "MID", won: true, teamId: 100 },
      ],
    },
  ];

  const rows = aggregateMatchupStats(input);
  const find = (championId: number, opponentId: number) =>
    rows.find(
      (row) => row.championId === championId && row.opponentId === opponentId,
    );

  assert.deepEqual(
    { g: find(103, 238)?.games, w: find(103, 238)?.wins },
    { g: 2, w: 1 },
  );
  assert.deepEqual(
    { g: find(238, 103)?.games, w: find(238, 103)?.wins },
    { g: 2, w: 1 },
  );
  assert.equal(find(64, 60)?.wins, 1);
  assert.equal(find(60, 64)?.wins, 0);
});

test("descarta espelhos, funções incompletas e partidas sem time", () => {
  const rows = aggregateMatchupStats([
    {
      ...base,
      matchId: "BR1_3",
      participants: [
        { championId: 1, role: "MID", won: true, teamId: 100 },
        { championId: 1, role: "MID", won: false, teamId: 200 },
        { championId: 2, role: "TOP", won: true, teamId: 100 },
        { championId: 3, role: "TOP", won: false, teamId: 100 },
        { championId: 4, role: "ADC", won: true, teamId: 0 },
        { championId: 5, role: "ADC", won: false, teamId: 0 },
        { championId: 6, role: "SUPPORT", won: true, teamId: 100 },
        { championId: 7, role: "SUPPORT", won: false, teamId: 200 },
        { championId: 8, role: "SUPPORT", won: false, teamId: 200 },
      ],
    },
  ]);
  assert.equal(rows.length, 0);
});

const rows = [
  { championId: 1, games: 40, wins: 26 },
  { championId: 2, games: 100, wins: 60 },
  { championId: 3, games: 10, wins: 9 },
  { championId: 4, games: 50, wins: 20 },
  { championId: 5, games: 30, wins: 15 },
];

test("rankMatchupOptions ordena pelo limite de Wilson e separa amostra insuficiente", () => {
  const ranked = rankMatchupOptions(rows, 15);

  assert.deepEqual(
    ranked.favorable.map((option) => option.championId),
    [2, 1],
    "100 partidas a 60% superam 40 partidas a 65%",
  );
  assert.deepEqual(
    ranked.challenging.map((option) => option.championId),
    [4],
  );
  assert.deepEqual(
    ranked.limited.map((option) => option.championId),
    [3],
    "90% em 10 partidas não é recomendação",
  );
  assert.ok(
    !ranked.favorable.some((option) => option.championId === 3),
    "amostra insuficiente nunca entra nas opções favoráveis",
  );
  assert.ok(
    !ranked.favorable.some((option) => option.championId === 5),
    "50% exato é equilibrado, não vantagem",
  );
});

test("rankMatchupOptions respeita o limite e retorna várias opções", () => {
  const many = Array.from({ length: 20 }, (_, index) => ({
    championId: index + 1,
    games: 40,
    wins: 24,
  }));
  assert.equal(rankMatchupOptions(many, 15, 5).favorable.length, 5);
  assert.ok(rankMatchupOptions(many, 15).favorable.length > 1);
});

test("summarizeDirectMatchup cobre sem dados, insuficiente e confiável", () => {
  assert.equal(
    summarizeDirectMatchup(null, 15, "Ahri", "Zed").status,
    "no-data",
  );

  const insufficient = summarizeDirectMatchup(
    { championId: 1, games: 10, wins: 9 },
    15,
    "Ahri",
    "Zed",
  );
  assert.equal(insufficient.status, "insufficient");
  assert.match(insufficient.message, /insuficiente/i);

  const reliable = summarizeDirectMatchup(
    { championId: 1, games: 100, wins: 58 },
    15,
    "Ahri",
    "Zed",
  );
  assert.equal(reliable.status, "reliable");
  assert.match(reliable.message, /costuma ir bem/);
  assert.match(reliable.message, /58,0%/);
});

test("describeOption cita taxa, amostra e mantém tom construtivo", () => {
  const good = describeOption(toMatchupOption(rows[1]!, 15), "Ahri", "Zed");
  assert.match(good, /60,0%/);
  assert.match(good, /100 partidas/);

  const hard = describeOption(toMatchupOption(rows[3]!, 15), "Yone", "Zed");
  assert.match(hard, /mais cuidado/);
  assert.doesNotMatch(hard, /ruim|péssim|lixo|nunca/i);
});
