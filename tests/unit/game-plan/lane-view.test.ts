import assert from "node:assert/strict";
import { test } from "vitest";
import { buildLaneView } from "../../../src/features/game-plan/domain/lane-view";

test("lane view usa a confiabilidade do confronto direto", () => {
  const lane = buildLaneView({
    role: "MID",
    allyName: "Zed",
    enemyName: "Ahri",
    row: { championId: 238, games: 100, wins: 58 },
    minimumGames: 15,
  });
  assert.equal(lane.status, "reliable");
  assert.equal(lane.games, 100);
  assert.equal(lane.winRate, 58);
  assert.equal(lane.advantage, 8);
  assert.match(lane.message, /Zed/);
});

test("lane view cobre amostra insuficiente e sem dados", () => {
  const insufficient = buildLaneView({
    role: "TOP",
    allyName: "Ornn",
    enemyName: "Aatrox",
    row: { championId: 266, games: 5, wins: 4 },
    minimumGames: 15,
  });
  assert.equal(insufficient.status, "insufficient");
  assert.match(insufficient.message, /insuficiente/);

  const empty = buildLaneView({
    role: "ADC",
    allyName: "Caitlyn",
    enemyName: "Jinx",
    row: undefined,
    minimumGames: 15,
  });
  assert.equal(empty.status, "no-data");
  assert.equal(empty.winRate, null);
});
