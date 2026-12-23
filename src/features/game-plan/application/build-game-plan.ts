import type { EloSlug } from "../../champions/domain/filters";
import type { ChampionRole } from "../../tier-list/domain/champion-entry";
import type { MatchupRow } from "../../matchup/domain/matchup-options";
import { buildLaneView, type LaneView } from "../domain/lane-view";
import { buildFocusOptions, type FocusOption } from "../domain/focus-options";
import {
  buildGamePlanBrief,
  fallbackGamePlanText,
  type GamePlanBrief,
} from "../domain/game-plan-brief";
import {
  buildTeamProfile,
  type TeamMember,
  type TeamProfile,
} from "../domain/team-profile";

export type GamePlanComposition = Record<ChampionRole, string>;

export function buildGamePlan(input: {
  playerRole: ChampionRole;
  allyMembers: Record<ChampionRole, TeamMember>;
  enemyMembers: Record<ChampionRole, TeamMember>;
  laneRows: Map<ChampionRole, MatchupRow | undefined>;
  patch: string | null;
  elo: EloSlug;
  minimumGames: number;
}): {
  composition: { ally: TeamProfile; enemy: TeamProfile };
  lanes: LaneView[];
  options: FocusOption[];
  brief: GamePlanBrief;
  fallbackText: string;
} {
  const roles: ChampionRole[] = ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"];
  const ally = buildTeamProfile(roles.map((role) => input.allyMembers[role]));
  const enemy = buildTeamProfile(roles.map((role) => input.enemyMembers[role]));

  const lanes = roles.map((role) =>
    buildLaneView({
      role,
      allyName: input.allyMembers[role].name,
      enemyName: input.enemyMembers[role].name,
      row: input.laneRows.get(role),
      minimumGames: input.minimumGames,
    }),
  );

  const options = buildFocusOptions({
    playerRole: input.playerRole,
    lanes,
    ally,
    enemy,
  });
  const brief = buildGamePlanBrief({
    patch: input.patch,
    elo: input.elo,
    ally,
    enemy,
    lanes,
    options,
    minimumGames: input.minimumGames,
  });

  return {
    composition: { ally, enemy },
    lanes,
    options,
    brief,
    fallbackText: fallbackGamePlanText(brief),
  };
}
