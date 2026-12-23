import assert from "node:assert/strict";
import { test } from "vitest";
import {
  buildGamePlanBrief,
  fallbackGamePlanText,
} from "../../../src/features/game-plan/domain/game-plan-brief";
import { buildTeamProfile } from "../../../src/features/game-plan/domain/team-profile";
import type { LaneView } from "../../../src/features/game-plan/domain/lane-view";

const member = {
  name: "A",
  tags: ["Mage"],
  attack: 3,
  defense: 4,
  magic: 8,
  difficulty: 6,
};

test("brief registra números e tem dados com rota confiável", () => {
  const profile = buildTeamProfile([member]);
  const lane: LaneView = {
    role: "MID",
    allyName: "Zed",
    enemyName: "Ahri",
    status: "reliable",
    games: 120,
    winRate: 52.1,
    advantage: 2.1,
    message: "Zed costuma ir bem.",
  };
  const brief = buildGamePlanBrief({
    patch: "16.24",
    elo: "all",
    ally: profile,
    enemy: profile,
    lanes: [lane],
    options: [
      {
        title: "Vale considerar apoiar a rota Meio",
        reasons: ["Zed venceu 52,1% em 120 partidas (+2,1 p.p.)."],
      },
    ],
    minimumGames: 15,
  });
  assert.equal(brief.hasData, true);
  assert.ok(brief.allowedNumbers.includes("52,1%"));
  assert.ok(brief.allowedNumbers.includes("120"));
  assert.ok(brief.allowedNumbers.includes("16.24"));
  assert.ok(brief.allowedNumbers.includes("+2,1 p.p."));
  assert.ok(brief.facts.some((fact) => fact.includes("120")));
  assert.match(fallbackGamePlanText(brief), /pistas/);
});

test("brief sem rota confiável entrega texto reserva sem dados", () => {
  const profile = buildTeamProfile([member]);
  const lane: LaneView = {
    role: "TOP",
    allyName: "Ornn",
    enemyName: "Aatrox",
    status: "no-data",
    games: 0,
    winRate: null,
    advantage: null,
    message: "Sem dados.",
  };
  const brief = buildGamePlanBrief({
    patch: null,
    elo: "all",
    ally: profile,
    enemy: profile,
    lanes: [lane],
    options: [],
    minimumGames: 15,
  });
  assert.equal(brief.hasData, false);
  assert.match(fallbackGamePlanText(brief), /Ainda não há partidas suficientes/);
});
