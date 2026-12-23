import { isChampionKey, roleSlugs } from "../../champions/domain/filters";
import type { ChampionRole } from "../../tier-list/domain/champion-entry";

export type GamePlanComposition = Record<"TOP" | "JUNGLE" | "MID" | "ADC" | "SUPPORT", string>;

export type GamePlanRequest = {
  role: ChampionRole;
  ally: GamePlanComposition;
  enemy: GamePlanComposition;
  elo: string;
  patch: string | null;
};

export type ValidateGamePlanRequest =
  | { ok: true; value: GamePlanRequest }
  | { ok: false; error: string };

const roles: ChampionRole[] = ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"];
const roleKeys: Record<ChampionRole, "top" | "jungle" | "mid" | "adc" | "support"> = {
  TOP: "top",
  JUNGLE: "jungle",
  MID: "mid",
  ADC: "adc",
  SUPPORT: "support",
};

export function validateGamePlanRequest(
  body: Record<string, unknown>,
): ValidateGamePlanRequest {
  if (typeof body.role !== "string" || !roleSlugs[body.role]) {
    return { ok: false, error: "A valid role is required." };
  }
  const role = roleSlugs[body.role];

  const readTeam = (value: unknown): GamePlanComposition | null => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
    const team = value as Record<string, unknown>;
    const result: Partial<GamePlanComposition> = {};
    for (const currentRole of roles) {
      const key = roleKeys[currentRole];
      const championKey = team[key];
      if (typeof championKey !== "string" || !isChampionKey(championKey)) return null;
      result[currentRole] = championKey;
    }
    return result as GamePlanComposition;
  };

  const ally = readTeam(body.ally);
  if (!ally) return { ok: false, error: "Five valid ally champions are required." };
  const enemy = readTeam(body.enemy);
  if (!enemy) return { ok: false, error: "Five valid enemy champions are required." };

  const allyKeys = roles.map((currentRole) => ally[currentRole].toLowerCase());
  const enemyKeys = roles.map((currentRole) => enemy[currentRole].toLowerCase());
  if (new Set(allyKeys).size !== 5) {
    return { ok: false, error: "Repeated champion in the ally team." };
  }
  if (new Set(enemyKeys).size !== 5) {
    return { ok: false, error: "Repeated champion in the enemy team." };
  }
  if (new Set([...allyKeys, ...enemyKeys]).size !== 10) {
    return { ok: false, error: "Repeated champion across both teams." };
  }

  const elo =
    typeof body.elo === "string" ? body.elo : "all";
  const patch =
    typeof body.patch === "string" ? body.patch : null;

  return {
    ok: true,
    value: { role, ally, enemy, elo, patch },
  };
}
