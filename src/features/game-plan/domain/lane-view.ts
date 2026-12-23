import type { ChampionRole } from "../../tier-list/domain/champion-entry";
import {
  summarizeDirectMatchup,
  type DirectMatchup,
  type MatchupRow,
} from "../../matchup/domain/matchup-options";

export type LaneView = {
  role: ChampionRole;
  allyName: string;
  enemyName: string;
  status: DirectMatchup["status"];
  games: number;
  winRate: number | null;
  advantage: number | null;
  message: string;
};

export function buildLaneView(input: {
  role: ChampionRole;
  allyName: string;
  enemyName: string;
  row: MatchupRow | undefined;
  minimumGames: number;
}): LaneView {
  const direct = summarizeDirectMatchup(
    input.row,
    input.minimumGames,
    input.allyName,
    input.enemyName,
  );
  return {
    role: input.role,
    allyName: input.allyName,
    enemyName: input.enemyName,
    status: direct.status,
    games: direct.games,
    winRate: direct.winRate,
    advantage: direct.advantage,
    message: direct.message,
  };
}
