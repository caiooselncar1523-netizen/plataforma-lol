import assert from "node:assert/strict";
import { test } from "vitest";
import {
  classifySample,
  winRatePercent,
  wilsonLowerBound,
} from "../../../src/features/champions/domain/reliability";
import {
  comparePatchesDescending,
  isChampionKey,
  parseChampionFilters,
} from "../../../src/features/champions/domain/filters";
import { formatPercent, formatSignedPoints } from "../../../src/features/champions/domain/format";

test("classifySample sinaliza amostra insuficiente, baixa e confiável", () => {
  assert.equal(classifySample(19, 20), "insufficient");
  assert.equal(classifySample(20, 20), "low");
  assert.equal(classifySample(59, 20), "low");
  assert.equal(classifySample(60, 20), "reliable");
});

test("winRatePercent arredonda e trata zero partidas", () => {
  assert.equal(winRatePercent(1, 3), 33.33);
  assert.equal(winRatePercent(0, 0), 0);
});

test("wilsonLowerBound não deixa amostra pequena superar amostra grande com a mesma taxa", () => {
  assert.equal(wilsonLowerBound(0, 0), 0);
  const small = wilsonLowerBound(8, 10);
  const large = wilsonLowerBound(80, 100);
  assert.ok(small > 45 && small < 55, `esperado ~49, recebido ${small}`);
  assert.ok(large > small);
  assert.ok(large < 80);
});

test("parseChampionFilters aplica padrões e valida entradas", () => {
  const defaults = parseChampionFilters(new URLSearchParams());
  assert.ok(defaults.ok);
  if (defaults.ok) {
    assert.equal(defaults.value.role, null);
    assert.equal(defaults.value.elo, "all");
    assert.equal(defaults.value.eloBucket, "ALL");
    assert.equal(defaults.value.patch, null);
  }

  const filtered = parseChampionFilters(
    new URLSearchParams("funcao=mid&elo=diamond&patch=16.23"),
  );
  assert.ok(filtered.ok);
  if (filtered.ok) {
    assert.equal(filtered.value.role, "MID");
    assert.equal(filtered.value.eloBucket, "DIAMOND_PLUS");
    assert.equal(filtered.value.patch, "16.23");
  }

  const iron = parseChampionFilters(new URLSearchParams("elo=iron"));
  assert.ok(iron.ok);
  if (iron.ok) assert.equal(iron.value.eloBucket, "ALL");

  for (const query of [
    "regiao=na",
    "funcao=carry",
    "elo=challenger",
    "patch=not-a-patch",
  ]) {
    const result = parseChampionFilters(new URLSearchParams(query));
    assert.equal(result.ok, false, query);
  }
});

test("comparePatchesDescending ordena numericamente, não por texto", () => {
  const patches = ["16.9", "15.24", "16.23"].sort(comparePatchesDescending);
  assert.deepEqual(patches, ["16.23", "16.9", "15.24"]);
});

test("isChampionKey aceita chaves do Data Dragon e rejeita lixo", () => {
  assert.ok(isChampionKey("MissFortune"));
  assert.ok(isChampionKey("Ahri"));
  assert.equal(isChampionKey("../etc/passwd"), false);
  assert.equal(isChampionKey("A"), false);
});

test("formatação pt-BR usa vírgula decimal e sinal explícito", () => {
  assert.equal(formatPercent(56.3), "56,3%");
  assert.equal(formatSignedPoints(6.3), "+6,3 p.p.");
  assert.equal(formatSignedPoints(-2), "−2,0 p.p.");
});
