import type { ChampionRole } from "../../tier-list/domain/champion-entry";

export type MatchupParticipant = {
  championId: number;
  role: ChampionRole | null;
  won: boolean;
  teamId?: number | null;
};

export type MatchupMatch = {
  matchId: string;
  patch: string;
  eloBucket: string;
  participants: readonly MatchupParticipant[];
};

export type MatchupStatRow = {
  patch: string;
  eloBucket: string;
  championId: number;
  role: ChampionRole;
  opponentId: number;
  games: number;
  wins: number;
};

/**
 * Confrontos diretos: em cada função, o campeão de um time contra o do outro.
 * Funções sem exatamente um jogador por time (troca de rota, dados incompletos)
 * e espelhos (mesmo campeão nos dois lados) ficam de fora.
 */
export function aggregateMatchupStats(
  inputMatches: readonly MatchupMatch[],
): MatchupStatRow[] {
  const rows = new Map<string, MatchupStatRow>();
  const seenMatches = new Set<string>();

  const add = (
    match: MatchupMatch,
    role: ChampionRole,
    champion: MatchupParticipant,
    opponent: MatchupParticipant,
  ) => {
    const key = [
      match.patch,
      match.eloBucket,
      champion.championId,
      role,
      opponent.championId,
    ].join("|");
    const row = rows.get(key) ?? {
      patch: match.patch,
      eloBucket: match.eloBucket,
      championId: champion.championId,
      role,
      opponentId: opponent.championId,
      games: 0,
      wins: 0,
    };
    row.games += 1;
    row.wins += Number(champion.won);
    rows.set(key, row);
  };

  for (const match of inputMatches) {
    const matchKey = `${match.matchId}:${match.eloBucket}`;
    if (seenMatches.has(matchKey)) continue;
    seenMatches.add(matchKey);

    const byRole = new Map<ChampionRole, MatchupParticipant[]>();
    for (const participant of match.participants) {
      if (!participant.role || !participant.teamId) continue;
      const list = byRole.get(participant.role) ?? [];
      list.push(participant);
      byRole.set(participant.role, list);
    }

    for (const [role, players] of byRole) {
      if (players.length !== 2) continue;
      const [first, second] = players as [MatchupParticipant, MatchupParticipant];
      if (first.teamId === second.teamId) continue;
      if (first.championId === second.championId) continue;
      add(match, role, first, second);
      add(match, role, second, first);
    }
  }

  return [...rows.values()];
}
