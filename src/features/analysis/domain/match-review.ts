import { formatGames, formatGold, formatPercent } from "../../../../../auxiliar/src/features/champions/domain/format";
import { roleLabels } from "../../tier-list/domain/champion-entry";
import {
  computeMatchMetrics,
  type MatchMetrics,
  type MetricId,
  type MetricValues,
  type PlayerMatchInput,
} from "./match-metrics";

/** Referência de um campeão, função, patch e elo (tabela ChampionBenchmark, T-049). */
export type Benchmark = { average: number; stddev: number; games: number };
export type BenchmarkSet = Partial<Record<MetricId, Benchmark>>;

/** Amostra mínima de um benchmark para entrar na comparação (RN-03). */
export const defaultMinimumBenchmarkGames = 30;

/**
 * Hipóteses iniciais, explícitas e testadas, como a fórmula da tier list (seção 23.3):
 * a partir de 0,75 desvio-padrão para cima ou para baixo a métrica vira destaque.
 * Revisar com dados reais antes de publicar.
 */
export const strongThreshold = 0.75;
export const weakThreshold = -0.75;
/** Cada desvio-padrão vale 25 pontos; a média do elo vale 50. */
const pointsPerDeviation = 25;
const highlightLimit = 3;

type MetricSpec = {
  label: string;
  better: "higher" | "lower";
  format: (value: number) => string;
};

const oneDecimal = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const twoDecimals = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const metricSpecs: Record<MetricId, MetricSpec> = {
  cs10: { label: "CS aos 10 minutos", better: "higher", format: (v) => formatGames(Math.round(v)) },
  cs15: { label: "CS aos 15 minutos", better: "higher", format: (v) => formatGames(Math.round(v)) },
  gold10: { label: "Ouro aos 10 minutos", better: "higher", format: formatGold },
  gold15: { label: "Ouro aos 15 minutos", better: "higher", format: formatGold },
  xp10: { label: "Experiência aos 10 minutos", better: "higher", format: formatGold },
  xp15: { label: "Experiência aos 15 minutos", better: "higher", format: formatGold },
  csPerMinute: { label: "CS por minuto", better: "higher", format: (v) => oneDecimal.format(v) },
  deathsPerMinute: {
    label: "Mortes por minuto",
    better: "lower",
    format: (v) => twoDecimals.format(v),
  },
  killParticipation: { label: "Participação em abates", better: "higher", format: formatPercent },
  visionPerMinute: { label: "Visão por minuto", better: "higher", format: (v) => oneDecimal.format(v) },
  damagePerMinute: { label: "Dano por minuto", better: "higher", format: formatGold },
};

export type CategoryId = "inicio" | "farm" | "combate" | "visao";

export const categoryDefinitions: ReadonlyArray<{
  id: CategoryId;
  label: string;
  metrics: readonly MetricId[];
}> = [
  { id: "inicio", label: "Início de jogo", metrics: ["cs10", "gold10", "xp10", "gold15", "xp15"] },
  { id: "farm", label: "Farm", metrics: ["csPerMinute", "cs15"] },
  {
    id: "combate",
    label: "Combate",
    metrics: ["killParticipation", "damagePerMinute", "deathsPerMinute"],
  },
  { id: "visao", label: "Visão", metrics: ["visionPerMinute"] },
];

export type MetricComparison = {
  metric: MetricId;
  label: string;
  value: number;
  average: number;
  /** Desvios-padrão em relação à média; positivo sempre significa "melhor que a média". */
  score: number;
  verdict: "strong" | "even" | "weak";
  benchmarkGames: number;
};

export type SkippedMetric = { metric: MetricId; label: string; reason: "no-benchmark" | "low-sample" };

export type CategoryGrade = {
  id: CategoryId;
  label: string;
  /** 0 a 100; 50 é a média de partidas parecidas. Nulo se nenhuma métrica da categoria pôde ser comparada. */
  grade: number | null;
};

export type MatchReview =
  | {
      status: "not-analyzable" | "insufficient-benchmarks";
      message: string;
      fallbackText: string;
    }
  | {
      status: "ready";
      overall: number;
      categories: CategoryGrade[];
      strengths: MetricComparison[];
      opportunities: MetricComparison[];
      skipped: SkippedMetric[];
      /** Fatos calculados, em português, que servem de base ao texto da IA. */
      facts: string[];
      /** Números (já formatados) que um texto gerado pode citar. */
      allowedNumbers: string[];
      fallbackText: string;
    };

const clampGrade = (value: number): number => Math.round(Math.min(100, Math.max(0, value)));

/** Compara cada métrica com o benchmark; o sinal do escore já considera "menos é melhor". */
export function compareMetrics(
  values: MetricValues,
  benchmarks: BenchmarkSet,
  minimumGames: number,
): { comparisons: MetricComparison[]; skipped: SkippedMetric[] } {
  const comparisons: MetricComparison[] = [];
  const skipped: SkippedMetric[] = [];

  for (const metric of Object.keys(metricSpecs) as MetricId[]) {
    const value = values[metric];
    if (value === undefined) continue;
    const spec = metricSpecs[metric];
    const benchmark = benchmarks[metric];
    if (!benchmark || !Number.isFinite(benchmark.stddev) || benchmark.stddev <= 0) {
      skipped.push({ metric, label: spec.label, reason: "no-benchmark" });
      continue;
    }
    if (benchmark.games < minimumGames) {
      skipped.push({ metric, label: spec.label, reason: "low-sample" });
      continue;
    }
    const deviations = (value - benchmark.average) / benchmark.stddev;
    const score = Math.round((spec.better === "lower" ? -deviations : deviations) * 100) / 100;
    comparisons.push({
      metric,
      label: spec.label,
      value,
      average: benchmark.average,
      score,
      verdict: score >= strongThreshold ? "strong" : score <= weakThreshold ? "weak" : "even",
      benchmarkGames: benchmark.games,
    });
  }
  return { comparisons, skipped };
}

export function gradeCategories(comparisons: readonly MetricComparison[]): CategoryGrade[] {
  return categoryDefinitions.map((category) => {
    const scores = comparisons
      .filter((comparison) => category.metrics.includes(comparison.metric))
      .map((comparison) => comparison.score);
    if (scores.length === 0) return { id: category.id, label: category.label, grade: null };
    const mean = scores.reduce((sum, score) => sum + score, 0) / scores.length;
    return {
      id: category.id,
      label: category.label,
      grade: clampGrade(50 + mean * pointsPerDeviation),
    };
  });
}

const joinLabels = (labels: string[]): string => {
  if (labels.length <= 1) return labels[0] ?? "";
  return `${labels.slice(0, -1).join(", ")} e ${labels[labels.length - 1]}`;
};

function notAnalyzableMessage(reason: Extract<MatchMetrics, { analyzable: false }>["reason"]): string {
  return reason === "remake"
    ? "Partidas muito curtas, como remakes, não podem ser analisadas."
    : "Os dados da linha do tempo desta partida ainda não foram coletados, então não dá para analisá-la.";
}

/**
 * Análise pós-jogo (RF-AN-01 a RF-AN-03 e RF-AN-09): métricas, comparação com o benchmark,
 * pontos fortes, oportunidades e notas. Tudo é determinístico e sem LLM; o texto da IA só
 * explica os fatos devolvidos aqui. O tom é construtivo (RN-06): fala de oportunidades,
 * nunca de culpa, e não avalia objetivos nem o contexto das mortes nesta versão.
 */
export function reviewMatch(input: {
  match: PlayerMatchInput;
  championName: string;
  benchmarks: BenchmarkSet;
  minimumBenchmarkGames?: number;
}): MatchReview {
  const { match, championName, benchmarks } = input;
  const minimumGames = input.minimumBenchmarkGames ?? defaultMinimumBenchmarkGames;

  const metrics = computeMatchMetrics(match);
  if (!metrics.analyzable) {
    const message = notAnalyzableMessage(metrics.reason);
    return { status: "not-analyzable", message, fallbackText: message };
  }

  const { comparisons, skipped } = compareMetrics(metrics.values, benchmarks, minimumGames);
  if (comparisons.length === 0) {
    const message = `Ainda não há partidas suficientes de ${championName} na função ${roleLabels[match.role]} para comparar com a média do elo. Volte depois das próximas coletas.`;
    return { status: "insufficient-benchmarks", message, fallbackText: message };
  }

  const categories = gradeCategories(comparisons);
  const grades = categories.flatMap((category) => (category.grade === null ? [] : [category.grade]));
  const overall = clampGrade(grades.reduce((sum, grade) => sum + grade, 0) / grades.length);

  const strengths = comparisons
    .filter((comparison) => comparison.verdict === "strong")
    .sort((left, right) => right.score - left.score)
    .slice(0, highlightLimit);
  const opportunities = comparisons
    .filter((comparison) => comparison.verdict === "weak")
    .sort((left, right) => left.score - right.score)
    .slice(0, highlightLimit);

  const allowed = new Set<string>(["50", "100"]);
  const note = (text: string): string => {
    allowed.add(text);
    return text;
  };
  const minutes = note(formatGames(Math.round(match.durationSeconds / 60)));
  const referenceGames = note(formatGames(Math.min(...comparisons.map((entry) => entry.benchmarkGames))));
  const describe = (comparison: MetricComparison): string => {
    const spec = metricSpecs[comparison.metric];
    return `${comparison.label}: ${note(spec.format(comparison.value))} contra média de ${note(spec.format(comparison.average))}`;
  };

  const facts: string[] = [
    `Partida de ${championName} na função ${roleLabels[match.role]}: ${match.won ? "vitória" : "derrota"} em ${minutes} minutos.`,
    `Referência: média de partidas do mesmo campeão e função, com no mínimo ${referenceGames} partidas por métrica. A nota 50 de 100 equivale à média.`,
    `Nota geral: ${note(String(overall))} de 100.`,
    ...categories.flatMap((category) =>
      category.grade === null
        ? []
        : [`${category.label}: nota ${note(String(category.grade))} de 100.`],
    ),
    ...strengths.map((comparison) => `Ponto forte, ${describe(comparison)}.`),
    ...opportunities.map((comparison) => `Oportunidade de evolução, ${describe(comparison)}.`),
  ];
  if (skipped.length > 0) {
    facts.push(
      `Sem referência suficiente para: ${joinLabels(skipped.map((entry) => entry.label))}.`,
    );
  }
  facts.push("Esta análise ainda não avalia objetivos nem o contexto das mortes.");

  const fallbackParts = [
    `Nota geral ${overall} de 100 (50 é a média de partidas parecidas).`,
    strengths.length > 0
      ? `O que foi bem: ${joinLabels(strengths.map((entry) => entry.label.toLowerCase()))}.`
      : "Nenhuma métrica se destacou muito acima da média nesta partida.",
    opportunities.length > 0
      ? `Onde evoluir: ${joinLabels(opportunities.map((entry) => entry.label.toLowerCase()))}. Escolha um desses pontos para observar nas próximas partidas.`
      : "Nenhuma métrica ficou muito abaixo da média, então vale seguir no mesmo ritmo.",
  ];

  return {
    status: "ready",
    overall,
    categories,
    strengths,
    opportunities,
    skipped,
    facts,
    allowedNumbers: [...allowed],
    fallbackText: fallbackParts.join(" "),
  };
}
