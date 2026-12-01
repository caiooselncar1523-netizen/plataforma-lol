import {
  rankMatchupOptions,
  toMatchupOption,
  type MatchupOption,
  type MatchupRow,
  type RankedMatchups,
} from "../domain/matchup-options";

export type MatchupLookup = {
  ranked: RankedMatchups;
  /** Campeões do pool do jogador com dados contra o inimigo, do melhor para o menos favorável. */
  pool: MatchupOption[];
  /** Campeões do pool sem nenhuma partida registrada contra o inimigo. */
  poolWithoutData: number[];
};

/**
 * Consulta de confrontos contra um inimigo: as opções gerais e, se o jogador
 * informou o próprio pool, a leitura de cada campeão dele. O pool nunca vira
 * uma ordem: segue a lista completa, só destacada.
 */
export function lookupMatchups(input: {
  rows: readonly MatchupRow[];
  minimumGames: number;
  poolIds?: readonly number[];
  limit?: number;
}): MatchupLookup {
  const { rows, minimumGames, poolIds = [], limit = 8 } = input;
  const ranked = rankMatchupOptions(rows, minimumGames, limit);

  const rowsById = new Map(rows.map((row) => [row.championId, row]));
  const pool: MatchupOption[] = [];
  const poolWithoutData: number[] = [];
  for (const championId of new Set(poolIds)) {
    const row = rowsById.get(championId);
    if (!row || row.games === 0) {
      poolWithoutData.push(championId);
      continue;
    }
    pool.push(toMatchupOption(row, minimumGames));
  }

  const rank = { reliable: 0, low: 1, insufficient: 2 } as const;
  pool.sort(
    (left, right) =>
      rank[left.reliability] - rank[right.reliability] ||
      right.lowerBound - left.lowerBound ||
      right.games - left.games,
  );

  return { ranked, pool, poolWithoutData };
}
