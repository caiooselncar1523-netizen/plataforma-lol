import assert from "node:assert/strict";
import { test } from "vitest";
import { validateGamePlanRequest } from "../../../src/features/game-plan/domain/validate-request";

const team = (prefix: string) => ({
  top: `${prefix}Top`,
  jungle: `${prefix}Jungle`,
  mid: `${prefix}Mid`,
  adc: `${prefix}Adc`,
  support: `${prefix}Support`,
});

test("valida os dez campeões, função, elo e patch", () => {
  const result = validateGamePlanRequest({
    role: "jungle",
    ally: team("Ally"),
    enemy: team("Enemy"),
    elo: "all",
    patch: "16.24",
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.role, "JUNGLE");
  assert.equal(result.value.ally.MID, "AllyMid");
});

test("rejeita repetições dentro ou entre os times", () => {
  const ally = team("Ally");
  ally.mid = ally.top;
  assert.equal(
    validateGamePlanRequest({ role: "mid", ally, enemy: team("Enemy"), elo: "all" }).ok,
    false,
  );

  const enemy = team("Enemy");
  enemy.top = "AllyTop";
  assert.equal(
    validateGamePlanRequest({
      role: "top",
      ally: team("Ally"),
      enemy,
      elo: "all",
    }).ok,
    false,
  );
});
