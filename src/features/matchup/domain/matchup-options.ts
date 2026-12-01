import {
  classifySample,
  winRatePercent,
  wilsonLowerBound,
  type SampleReliability,
} from "../../champions/domain/reliability";
import { formatGames, formatPercent, formatSignedPoints } from "../../champions/domain/format";

export type MatchupRow = {
  championId: number;
  games: number;
  wins: number;
};

export type MatchupOption = MatchupRow & {
  winRate: number;
  /** Diferença para o equilíbrio de 50%, em pontos percentuais. */
  advantage: number;
  /** Limite inferior de Wilson (%), usado só para ordenar sem premiar amostra pequena. */
  lowerBound: number;
  reliability: SampleReliability;
};

export type RankedMatchups = {
  /** Campeões que costumam ir bem contra o inimigo escolhido. */
  favorable: MatchupOption[];
  /** Campeões que costumam sofrer contra o inimigo escolhido. */
  challenging: MatchupOption[];
  /** Amostra abaixo do mínimo: listados à parte e nunca tratados como recomendação. */
  limited: MatchupOption[];
};

export function toMatchupOption(row: MatchupRow, minimumGames: number): MatchupOption {
  const winRate = winRatePercent(row.wins, row.games);
  return {
    ...row,
    winRate,
    advantage: Math.round((winRate - 50) * 100) / 100,
    lowerBound: wilsonLowerBound(row.wins, row.games),
    reliability: classifySample(row.games, minimumGames),
  };
}

/**
 * Separa as opções em "vão bem", "sofrem" e "poucos dados". Nunca devolve uma
 * única escolha: a política da Riot pede várias opções com motivo, sem ditar a decisão.
 */
export function rankMatchupOptions(
  rows: readonly MatchupRow[],
  minimumGames: number,
  limit = 8,
): RankedMatchups {
  const options = rows
    .filter((row) => row.games > 0)
    .map((row) => toMatchupOption(row, minimumGames));
  const reliable = options.filter((option) => option.reliability !== "insufficient");

  const favorable = reliable
    .filter((option) => option.winRate > 50)
    .sort(
      (left, right) =>
        right.lowerBound - left.lowerBound || right.games - left.games,
    )
    .slice(0, limit);

  const challenging = reliable
    .filter((option) => option.winRate < 50)
    .map((option) => ({
      option,
      lossBound: wilsonLowerBound(option.games - option.wins, option.games),
    }))
    .sort(
      (left, right) =>
        right.lossBound - left.lossBound || right.option.games - left.option.games,
    )
    .map(({ option }) => option)
    .slice(0, limit);

  const limited = options
    .filter((option) => option.reliability === "insufficient")
    .sort((left, right) => right.games - left.games)
    .slice(0, limit);

  return { favorable, challenging, limited };
}

export type DirectMatchup = {
  status: "no-data" | "insufficient" | "low" | "reliable";
  games: number;
  wins: number;
  winRate: number | null;
  advantage: number | null;
  message: string;
};

/** Leitura do confronto direto entre dois campeões, com tom construtivo (RN-06). */
export function summarizeDirectMatchup(
  row: MatchupRow | null | undefined,
  minimumGames: number,
  championName: string,
  enemyName: string,
): DirectMatchup {
  if (!row || row.games === 0) {
    return {
      status: "no-data",
      games: 0,
      wins: 0,
      winRate: null,
      advantage: null,
      message: `Ainda não há partidas coletadas de ${championName} contra ${enemyName} nesta função.`,
    };
  }

  const option = toMatchupOption(row, minimumGames);
  const base = {
    games: row.games,
    wins: row.wins,
    winRate: option.winRate,
    advantage: option.advantage,
  };

  if (option.reliability === "insufficient") {
    return {
      ...base,
      status: "insufficient",
      message: `Amostra insuficiente: só ${formatGames(row.games)} partidas de ${championName} contra ${enemyName}. Ainda não dá para tirar conclusões.`,
    };
  }

  const tendency =
    option.advantage > 1
      ? "costuma ir bem"
      : option.advantage < -1
        ? "costuma ter mais dificuldade"
        : "tem um confronto equilibrado";
  const caution =
    option.reliability === "low"
      ? " A amostra ainda é baixa: use como pista, não como regra."
      : "";

  return {
    ...base,
    status: option.reliability,
    message: `${championName} ${tendency} contra ${enemyName}: ${formatPercent(option.winRate)} de vitórias em ${formatGames(row.games)} partidas (${formatSignedPoints(option.advantage)}).${caution}`,
  };
}

/** Explica por que uma opção aparece na lista, citando sempre o tamanho da amostra. */
export function describeOption(
  option: MatchupOption,
  championName: string,
  enemyName: string,
): string {
  const sample =
    option.reliability === "low"
      ? " Amostra baixa: trate como pista."
      : "";
  if (option.winRate >= 50) {
    return `${championName} venceu ${formatPercent(option.winRate)} das ${formatGames(option.games)} partidas contra ${enemyName} (${formatSignedPoints(option.advantage)}).${sample}`;
  }
  return `${championName} venceu ${formatPercent(option.winRate)} das ${formatGames(option.games)} partidas contra ${enemyName} (${formatSignedPoints(option.advantage)}); vale jogar com mais cuidado.${sample}`;
}
