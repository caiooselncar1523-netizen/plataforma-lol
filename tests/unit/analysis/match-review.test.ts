import assert from "node:assert/strict";
import { test } from "vitest";
import { explainMatchReview } from "../../../src/features/analysis/application/explain-match-review";
import {
  computeMatchMetrics,
  type PlayerMatchInput,
} from "../../../src/features/analysis/domain/match-metrics";
import {
  compareMetrics,
  reviewMatch,
  type BenchmarkSet,
} from "../../../src/features/analysis/domain/match-review";

const perMinuteFrames = (cs: number, gold: number, xp: number, lastMinute = 30) =>
  Array.from({ length: lastMinute + 1 }, (_, minute) => ({
    minute,
    cs: minute * cs,
    gold: minute * gold,
    xp: minute * xp,
  }));

const baseMatch: PlayerMatchInput = {
  durationSeconds: 30 * 60,
  role: "MID",
  won: true,
  frames: perMinuteFrames(7, 400, 450),
  kills: 8,
  deaths: 3,
  assists: 7,
  teamKills: 25,
  visionScore: 30,
  damageToChampions: 24000,
};

const bench = (average: number, stddev: number, games = 100) => ({ average, stddev, games });
const benchmarks: BenchmarkSet = {
  cs10: bench(60, 10),
  cs15: bench(100, 15),
  gold10: bench(3800, 400),
  gold15: bench(6200, 500),
  xp10: bench(4700, 300),
  xp15: bench(7500, 500),
  csPerMinute: bench(6, 1),
  deathsPerMinute: bench(0.2, 0.05),
  killParticipation: bench(55, 8),
  visionPerMinute: bench(1.5, 0.5),
  damagePerMinute: bench(700, 100),
};

test("calcula as métricas a partir da timeline e dos totais da partida", () => {
  const metrics = computeMatchMetrics(baseMatch);
  assert.equal(metrics.analyzable, true);
  if (!metrics.analyzable) return;
  assert.deepEqual(metrics.values, {
    cs10: 70,
    gold10: 4000,
    xp10: 4500,
    cs15: 105,
    gold15: 6000,
    xp15: 6750,
    csPerMinute: 7,
    deathsPerMinute: 0.1,
    killParticipation: 60,
    visionPerMinute: 1,
    damagePerMinute: 800,
  });
});

test("remake e partida sem timeline não são analisados (CT-07)", () => {
  assert.deepEqual(computeMatchMetrics({ ...baseMatch, durationSeconds: 200 }), {
    analyzable: false,
    reason: "remake",
  });
  assert.deepEqual(computeMatchMetrics({ ...baseMatch, frames: [] }), {
    analyzable: false,
    reason: "no-frames",
  });
});

test("não inventa métricas que a partida não permite calcular", () => {
  const short = computeMatchMetrics({
    ...baseMatch,
    durationSeconds: 12 * 60,
    frames: perMinuteFrames(7, 400, 450, 12),
    teamKills: 0,
  });
  assert.equal(short.analyzable, true);
  if (!short.analyzable) return;
  assert.equal(short.values.cs10, 70);
  assert.equal(short.values.cs15, undefined);
  assert.equal(short.values.gold15, undefined);
  assert.equal(short.values.killParticipation, undefined);
});

test("compara com o benchmark: menos mortes é melhor e amostra pequena não entra (RN-03)", () => {
  const { comparisons, skipped } = compareMetrics(
    { deathsPerMinute: 0.1, cs10: 70, xp10: 4500, gold10: 4000 },
    {
      deathsPerMinute: bench(0.2, 0.05),
      cs10: bench(60, 10, 10),
      xp10: { average: 4700, stddev: 0, games: 100 },
    },
    30,
  );
  assert.deepEqual(
    comparisons.map((entry) => [entry.metric, entry.score, entry.verdict]),
    [["deathsPerMinute", 2, "strong"]],
  );
  assert.deepEqual(
    skipped.map((entry) => [entry.metric, entry.reason]),
    [
      ["cs10", "low-sample"],
      ["gold10", "no-benchmark"],
      ["xp10", "no-benchmark"],
    ],
  );
});

test("gera pontos fortes, oportunidades e notas por categoria", () => {
  const review = reviewMatch({ match: baseMatch, championName: "Ahri", benchmarks });
  assert.equal(review.status, "ready");
  if (review.status !== "ready") return;

  assert.equal(review.strengths[0]?.metric, "deathsPerMinute");
  assert.equal(review.strengths.length, 3);
  assert.ok(review.strengths.every((entry) => entry.verdict === "strong"));
  assert.deepEqual(
    review.opportunities.map((entry) => entry.metric),
    ["xp15", "visionPerMinute"],
  );

  const grades = Object.fromEntries(review.categories.map((entry) => [entry.id, entry.grade]));
  assert.deepEqual(grades, { inicio: 45, farm: 67, combate: 80, visao: 25 });
  assert.equal(review.overall, 54);
  assert.deepEqual(review.skipped, []);
});

test("os fatos citam só números calculados e dizem o que a análise não cobre", () => {
  const review = reviewMatch({ match: baseMatch, championName: "Ahri", benchmarks });
  assert.equal(review.status, "ready");
  if (review.status !== "ready") return;

  assert.ok(review.facts.includes("Partida de Ahri na função Meio: vitória em 30 minutos."));
  assert.ok(review.facts.includes("Nota geral: 54 de 100."));
  assert.ok(review.facts.includes("Farm: nota 67 de 100."));
  assert.ok(review.facts.some((fact) => fact.startsWith("Oportunidade de evolução, Visão por minuto: 1,0 contra média de 1,5")));
  assert.ok(review.facts.some((fact) => fact.includes("não avalia objetivos nem o contexto das mortes")));
  for (const expected of ["54", "1,0", "1,5", "30", "100", "50"]) {
    assert.ok(review.allowedNumbers.includes(expected), `falta ${expected} em allowedNumbers`);
  }
});

test("o tom é construtivo: sem culpa nem rótulos (RN-06, RF-MD-07)", () => {
  const review = reviewMatch({ match: baseMatch, championName: "Ahri", benchmarks });
  assert.equal(review.status, "ready");
  if (review.status !== "ready") return;
  const text = [...review.facts, review.fallbackText].join(" ");
  assert.doesNotMatch(text, /culpa|erro|pior|ruim|péssim|horrível|tóxic/i);
  assert.match(review.fallbackText, /Nota geral 54 de 100/);
  assert.match(review.fallbackText, /Onde evoluir: experiência aos 15 minutos e visão por minuto/);
});

test("sem benchmark suficiente não há nota nem conclusão forçada (CT-08)", () => {
  const review = reviewMatch({
    match: baseMatch,
    championName: "Ahri",
    benchmarks: { cs10: bench(60, 10, 5) },
  });
  assert.equal(review.status, "insufficient-benchmarks");
  if (review.status !== "insufficient-benchmarks") {
    assert.fail("A benchmark result should be insufficient when no metric has data.");
  }
  assert.match(review.message, /Ahri na função Meio/);
  assert.equal("overall" in review, false);
});

test("o texto da IA só é aceito se os números vierem dos fatos", async () => {
  const review = reviewMatch({ match: baseMatch, championName: "Ahri", benchmarks });
  let prompts = 0;
  const valid = await explainMatchReview(review, async (prompt) => {
    prompts += 1;
    assert.match(prompt.system, /Onde evoluir/);
    assert.match(prompt.user, /Nota geral: 54 de 100/);
    return "**Resumo**\nNota geral de 54 de 100 em 30 minutos.\n**O que foi bem**\nCS aos 10 minutos: 70 contra média de 60.";
  });
  assert.equal(valid.source, "ia");
  assert.equal(prompts, 1);

  const invented = await explainMatchReview(review, async () => "**Resumo**\nVocê fez 73 de CS aos 10 minutos.");
  assert.equal(invented.source, "regras");
  assert.equal(invented.fallbackReason, "unsupported-numbers");
  assert.equal(invented.text, review.status === "ready" ? review.fallbackText : "");
});

test("não gasta IA quando a análise não está pronta", async () => {
  const review = reviewMatch({ match: { ...baseMatch, durationSeconds: 100 }, championName: "Ahri", benchmarks });
  assert.equal(review.status, "not-analyzable");
  let called = false;
  const result = await explainMatchReview(review, async () => {
    called = true;
    return "texto";
  });
  assert.equal(called, false);
  assert.equal(result.source, "regras");
  assert.match(result.text, /remakes/);
});
