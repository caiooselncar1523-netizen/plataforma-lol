import assert from "node:assert/strict";
import { test } from "vitest";
import {
  checkCoachText,
  findUnsupportedFigures,
  findUnsupportedNumbers,
  maxCoachTextLength,
} from "../../../src/features/coach/domain/validate-output";

test("aceita percentuais e partidas que vieram dos fatos, com a tolerância de arredondamento", () => {
  const allowed = ["52,3%", "1.250"];
  assert.deepEqual(findUnsupportedNumbers("Venceu 52,3% em 1.250 partidas.", allowed), []);
  assert.deepEqual(findUnsupportedNumbers("Cerca de 52% das partidas.", allowed), []);
});

test("recusa percentuais e contagens inventados", () => {
  const allowed = ["52,3%", "120"];
  assert.deepEqual(findUnsupportedNumbers("Venceu 60% das vezes.", allowed), ["60%"]);
  assert.deepEqual(findUnsupportedNumbers("Veja 52,9% aqui.", allowed), ["52,9%"]);
  assert.deepEqual(findUnsupportedNumbers("Em 300 partidas.", allowed), ["300 partidas"]);
  assert.deepEqual(findUnsupportedNumbers("Em 120 partidas.", allowed), []);
});

test("a checagem rígida exige que CS, ouro e taxas venham dos fatos", () => {
  const allowed = ["70", "4.000", "0,1", "60,0%"];
  assert.deepEqual(findUnsupportedFigures("CS aos 10 minutos: 70.", allowed), []);
  assert.deepEqual(findUnsupportedFigures("Ouro de 4.000 aos 10 minutos.", allowed), []);
  assert.deepEqual(findUnsupportedFigures("Cerca de 0,1 mortes por minuto.", allowed), []);
  assert.deepEqual(findUnsupportedFigures("Fez 73 de CS.", allowed), ["73"]);
  assert.deepEqual(findUnsupportedFigures("Ouro de 4.200.", allowed), ["4.200"]);
  assert.deepEqual(findUnsupportedFigures("Foram 0,2 mortes por minuto.", allowed), ["0,2"]);
});

test("a checagem rígida deixa passar inteiros pequenos de uso natural e ignora percentuais", () => {
  const allowed = ["60,0%"];
  assert.deepEqual(findUnsupportedFigures("Aos 10 minutos, dois focos em 3 blocos.", allowed), []);
  // O percentual é conferido por findUnsupportedNumbers, não aqui.
  assert.deepEqual(findUnsupportedFigures("Participou de 60,0% dos abates em 120 partidas.", allowed), []);
});

test("checkCoachText: vazio, longo demais e números inventados", () => {
  assert.deepEqual(checkCoachText("   ", []), { ok: false, reason: "empty" });
  assert.deepEqual(checkCoachText("a".repeat(maxCoachTextLength + 1), []), {
    ok: false,
    reason: "too-long",
  });
  assert.deepEqual(checkCoachText("Venceu 80% dos jogos.", ["52,3%"]), {
    ok: false,
    reason: "unsupported-numbers",
  });
  assert.deepEqual(checkCoachText("  Texto bom.  ", []), { ok: true, text: "Texto bom." });
});

test("só aplica a checagem rígida quando pedida, sem mudar o comportamento dos outros textos", () => {
  const text = "Fez 73 de CS aos 10 minutos.";
  assert.deepEqual(checkCoachText(text, ["70"]), { ok: true, text });
  assert.deepEqual(checkCoachText(text, ["70"], { strictFigures: true }), {
    ok: false,
    reason: "unsupported-numbers",
  });
  assert.deepEqual(checkCoachText("Fez 70 de CS.", ["70"], { strictFigures: true }), {
    ok: true,
    text: "Fez 70 de CS.",
  });
});
