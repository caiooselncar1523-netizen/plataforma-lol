export type SampleReliability = "insufficient" | "low" | "reliable";

export type SampleThresholds = {
  builds: number;
  matchups: number;
};

function readThreshold(name: string, fallback: number): number {
  const value = Number(process.env[name] ?? fallback);
  return Number.isInteger(value) && value >= 1 ? value : fallback;
}

export function getSampleThresholds(): SampleThresholds {
  return {
    builds: readThreshold("RIOT_MIN_BUILD_GAMES", 20),
    matchups: readThreshold("RIOT_MIN_MATCHUP_GAMES", 15),
  };
}

/**
 * Abaixo do mínimo a amostra é insuficiente e nada é recomendado (CT-16).
 * Até três vezes o mínimo ela é baixa: aparece, mas como pista, não como regra.
 */
export function classifySample(games: number, minimum: number): SampleReliability {
  if (games < minimum) return "insufficient";
  if (games < minimum * 3) return "low";
  return "reliable";
}

export function winRatePercent(wins: number, games: number): number {
  if (games <= 0) return 0;
  return Math.round((wins / games) * 10000) / 100;
}

/**
 * Limite inferior do intervalo de Wilson (em %), usado para ordenar opções sem
 * deixar uma amostra pequena com win rate alto passar na frente de uma amostra grande.
 */
export function wilsonLowerBound(wins: number, games: number, z = 1.96): number {
  if (games <= 0) return 0;
  const proportion = wins / games;
  const z2 = z * z;
  const centre = proportion + z2 / (2 * games);
  const margin =
    z * Math.sqrt((proportion * (1 - proportion) + z2 / (4 * games)) / games);
  const lower = (centre - margin) / (1 + z2 / games);
  return Math.round(Math.max(0, lower) * 10000) / 100;
}
