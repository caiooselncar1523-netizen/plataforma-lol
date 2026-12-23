import assert from "node:assert/strict";
import { test } from "vitest";
import { buildFocusOptions } from "../../../src/features/game-plan/domain/focus-options";
import type { LaneView } from "../../../src/features/game-plan/domain/lane-view";
import { buildTeamProfile } from "../../../src/features/game-plan/domain/team-profile";

const lane = (role: LaneView["role"], advantage: number, games = 100): LaneView => ({
  role,
  allyName: role,
  enemyName: "Enemigo",
  status: "reliable",
  games,
  winRate: 50 + advantage,
  advantage,
  message: "",
});

test("retorna zero opções sem base suficiente", () => {
  const member = { name: "A", tags: ["Tank"], attack: 5, defense: 8, magic: 5, difficulty: 5 };
  const options = buildFocusOptions({
    playerRole: "MID",
    lanes: [
      { ...lane("TOP", 0), status: "no-data", winRate: null, advantage: null },
    ],
    ally: buildTeamProfile([member]),
    enemy: buildTeamProfile([member]),
  });
  assert.deepEqual(options, []);
});

test("retorna duas ou três opções sem retornar apenas uma", () => {
  const member = { name: "A", tags: ["Mage"], attack: 5, defense: 5, magic: 6, difficulty: 5 };
  const profile = buildTeamProfile([member]);
  const options = buildFocusOptions({
    playerRole: "JUNGLE",
    lanes: [lane("TOP", 6), lane("MID", -4), lane("JUNGLE", 2)],
    ally: profile,
    enemy: profile,
  });
  assert.ok(options.length === 2 || options.length === 3);
  assert.equal(options.length, 3);
  assert.ok(!options.some((option) => /\b(faça|vá|deve)\b/i.test(option.title)));
  assert.ok(options.every((option) => option.reasons.every((reason) => /\d|partidas|Data Dragon/.test(reason))));
});

test("opções neutras não usam imperativo", () => {
  const member = { name: "A", tags: ["Mage"], attack: 5, defense: 4, magic: 8, difficulty: 5 };
  const options = buildFocusOptions({
    playerRole: "SUPPORT",
    lanes: [],
    ally: buildTeamProfile([member]),
    enemy: buildTeamProfile([member]),
  });
  assert.equal(options.length, 2);
  assert.ok(options.every((option) => !/^Faça|^Vá|^Você deve/i.test(option.title)));
});
