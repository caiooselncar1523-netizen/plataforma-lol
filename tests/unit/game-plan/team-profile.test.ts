import assert from "node:assert/strict";
import { test } from "vitest";
import {
  buildTeamProfile,
  damageLeanDifferenceThreshold,
  frontlineFighterDefenseThreshold,
} from "../../../src/features/game-plan/domain/team-profile";

test("perfil soma tags, estima dano e identifica frontline", () => {
  const profile = buildTeamProfile([
    { name: "Ornn", tags: ["Tank", "Fighter"], attack: 5, defense: 9, magic: 3, difficulty: 5 },
    { name: "Rammus", tags: ["Tank"], attack: 4, defense: 8, magic: 2, difficulty: 4 },
    { name: "Zed", tags: ["Assassin"], attack: 9, defense: 2, magic: 1, difficulty: 7 },
  ]);
  assert.equal(profile.size, 3);
  assert.equal(profile.damageLean, "physical");
  assert.equal(profile.hasFrontline, true);
  assert.equal(profile.tagCounts.Tank, 2);
  assert.equal(profile.averageDifficulty, 5.3);
  assert.ok(damageLeanDifferenceThreshold >= 3);
  assert.ok(frontlineFighterDefenseThreshold >= 6);
});

test("perfil vazio e composição mista têm resultados seguros", () => {
  assert.deepEqual(buildTeamProfile([]), {
    size: 0,
    damageLean: "mixed",
    hasFrontline: false,
    tagCounts: {},
    averageDifficulty: 0,
  });
  const profile = buildTeamProfile([
    { name: "A", tags: ["Mage"], attack: 5, defense: 4, magic: 6, difficulty: 5 },
  ]);
  assert.equal(profile.damageLean, "mixed");
  assert.equal(profile.hasFrontline, false);
});
