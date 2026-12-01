import assert from "node:assert/strict";
import { test } from "vitest";
import {
  addItem,
  buildCompleteness,
  decodeSharedBuild,
  emptyBuild,
  encodeBuildForShare,
  moveItem,
  removeItemAt,
  sanitizeBuild,
  selectPrimaryPerk,
  selectSecondaryPerk,
  setPrimaryStyle,
  setSecondaryStyle,
  setSpell,
  totalGold,
  validateForSave,
  type RuneTreeLike,
  type SavedBuild,
} from "../../../src/features/builds/domain/build-model";
import {
  deleteBuild,
  duplicateBuild,
  exportBuildsJson,
  importBuildsJson,
  loadBuilds,
  parseStoredBuilds,
  saveBuilds,
  upsertBuild,
} from "../../../src/features/builds/domain/build-storage";
import {
  loadPool,
  parsePool,
  savePool,
  togglePoolChampion,
} from "../../../src/features/matchup/domain/champion-pool";

const domination: RuneTreeLike = {
  id: 8100,
  slots: [[{ id: 8112 }, { id: 8128 }], [{ id: 8126 }, { id: 8139 }], [{ id: 8136 }], [{ id: 8135 }]],
};
const sorcery: RuneTreeLike = {
  id: 8200,
  slots: [[{ id: 8214 }], [{ id: 8226 }, { id: 8210 }], [{ id: 8234 }, { id: 8233 }], [{ id: 8237 }]],
};

const fresh = (): SavedBuild => ({
  ...emptyBuild("Ahri", "MID", new Date("2026-11-22T12:00:00Z")),
  name: "Ahri burst",
});

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

test("itens: limite de seis, sem duplicados, remoção e reordenação", () => {
  let build = fresh();
  for (const id of [3031, 3036, 3072, 3094, 3006, 3157]) build = addItem(build, id);
  assert.deepEqual(build.itemIds, [3031, 3036, 3072, 3094, 3006, 3157]);
  assert.equal(addItem(build, 3089), build, "sétimo item é ignorado");
  assert.equal(addItem(removeItemAt(build, 0), 3036).itemIds.length, 5, "duplicado ignorado");

  const moved = moveItem(build, 5, 0);
  assert.equal(moved.itemIds[0], 3157);
  assert.equal(moveItem(build, 0, 99), build);
});

test("runas: trocar a árvore primária limpa as escolhas e evita árvore repetida", () => {
  let build = setPrimaryStyle(fresh(), 8100);
  build = selectPrimaryPerk(build, domination, 8112);
  build = selectPrimaryPerk(build, domination, 8126);
  build = selectPrimaryPerk(build, domination, 8139); // troca a runa da mesma linha
  assert.equal(build.runes.keystoneId, 8112);
  assert.deepEqual(build.runes.primaryPerkIds, [8139, null, null]);

  assert.equal(setSecondaryStyle(build, 8100), build, "secundária não repete a primária");
  build = setSecondaryStyle(build, 8200);
  build = setPrimaryStyle(build, 8200);
  assert.equal(build.runes.secondaryStyleId, null, "conflito limpa a secundária");
  assert.equal(build.runes.keystoneId, null);
  assert.deepEqual(build.runes.primaryPerkIds, [null, null, null]);
});

test("runas secundárias: duas no máximo, nunca da mesma linha", () => {
  let build = setSecondaryStyle(setPrimaryStyle(fresh(), 8100), 8200);
  build = selectSecondaryPerk(build, sorcery, 8226);
  build = selectSecondaryPerk(build, sorcery, 8210); // mesma linha: substitui
  assert.deepEqual(build.runes.secondaryPerkIds, [8210]);
  build = selectSecondaryPerk(build, sorcery, 8234);
  assert.deepEqual(build.runes.secondaryPerkIds, [8210, 8234]);
  build = selectSecondaryPerk(build, sorcery, 8237); // terceira linha: a mais antiga sai
  assert.deepEqual(build.runes.secondaryPerkIds, [8234, 8237]);
  build = selectSecondaryPerk(build, sorcery, 8234); // clicar de novo desmarca
  assert.deepEqual(build.runes.secondaryPerkIds, [8237]);
  assert.equal(selectSecondaryPerk(build, sorcery, 8214), build, "pedra-chave não vale como secundária");
});

test("feitiços: repetir o da outra posição troca os dois", () => {
  let build = setSpell(setSpell(fresh(), 0, 4), 1, 14);
  assert.deepEqual(build.spellIds, [4, 14]);
  build = setSpell(build, 1, 4);
  assert.deepEqual(build.spellIds, [14, 4]);
});

test("completude e custo total", () => {
  let build = fresh();
  assert.equal(buildCompleteness(build).complete, false);
  for (const id of [1, 2, 3, 4, 5, 6]) build = addItem(build, id);
  build = setSpell(setSpell(build, 0, 4), 1, 14);
  build = setSecondaryStyle(setPrimaryStyle(build, 8100), 8200);
  build = selectPrimaryPerk(build, domination, 8112);
  build = selectPrimaryPerk(build, domination, 8126);
  build = selectPrimaryPerk(build, domination, 8136);
  build = selectPrimaryPerk(build, domination, 8135);
  build = selectSecondaryPerk(build, sorcery, 8226);
  build = selectSecondaryPerk(build, sorcery, 8234);
  assert.equal(buildCompleteness(build).complete, true);
  assert.equal(totalGold(build, (id) => id * 100), 2100);
  assert.equal(totalGold(build, () => undefined), 0);
});

test("validateForSave exige nome e campeão", () => {
  assert.deepEqual(validateForSave(fresh()), []);
  assert.equal(validateForSave({ ...fresh(), name: "  " }).length, 1);
  assert.equal(validateForSave({ ...fresh(), championKey: "" }).length, 1);
});

test("sanitizeBuild descarta lixo, limita tamanhos e remove duplicados", () => {
  assert.equal(sanitizeBuild(null), null);
  assert.equal(sanitizeBuild({ championKey: "../x" }), null);

  const build = sanitizeBuild({
    championKey: "Ahri",
    name: "x".repeat(200),
    role: "HACKER",
    itemIds: [1, 1, 2, -3, "4", 5, 6, 7, 8, 9],
    spellIds: [4, 4, 14, 7],
    notes: "n".repeat(5000),
    runes: { primaryStyleId: 8100, keystoneId: "x", primaryPerkIds: [1, 2, 3, 4], secondaryPerkIds: [5, 5, 6, 7] },
  });
  assert.ok(build);
  assert.equal(build.name.length, 60);
  assert.equal(build.role, null);
  assert.deepEqual(build.itemIds, [1, 2, 5, 6, 7, 8]);
  assert.deepEqual(build.spellIds, [4, 14]);
  assert.equal(build.notes.length, 600);
  assert.equal(build.runes.keystoneId, null);
  assert.deepEqual(build.runes.primaryPerkIds, [1, 2, 3]);
  assert.deepEqual(build.runes.secondaryPerkIds, [5, 6]);
});

test("link de compartilhamento faz ida e volta, com acentos, e rejeita lixo", () => {
  const build = { ...fresh(), name: "Explosão rápida ✨", itemIds: [3031, 3036], notes: "Priorize mobilidade." };
  const encoded = encodeBuildForShare(build);
  assert.match(encoded, /^[A-Za-z0-9_-]+$/);

  const decoded = decodeSharedBuild(encoded);
  assert.ok(decoded);
  assert.equal(decoded.name, "Explosão rápida ✨");
  assert.deepEqual(decoded.itemIds, [3031, 3036]);
  assert.notEqual(decoded.id, build.id, "build compartilhada ganha id novo");

  assert.equal(decodeSharedBuild("%%%não-é-base64"), null);
  assert.equal(decodeSharedBuild(""), null);
  assert.equal(decodeSharedBuild("a".repeat(5000)), null);
});

test("armazenamento: salvar, recarregar, atualizar, duplicar e excluir", () => {
  const storage = memoryStorage();
  assert.deepEqual(loadBuilds(storage), []);

  const first = fresh();
  const saved = upsertBuild([], first, new Date("2026-11-23T00:00:00Z"));
  assert.equal(saved.builds[0]?.updatedAt, "2026-11-23T00:00:00.000Z");
  assert.ok(saveBuilds(saved.builds, storage));
  assert.equal(loadBuilds(storage).length, 1);

  const edited = upsertBuild(saved.builds, { ...first, name: "Ahri v2" }).builds;
  assert.equal(edited.length, 1);
  assert.equal(edited[0]?.name, "Ahri v2");

  const copy = duplicateBuild(first);
  assert.notEqual(copy.id, first.id);
  assert.match(copy.name, /\(cópia\)$/);

  assert.deepEqual(deleteBuild(edited, first.id), []);
});

test("armazenamento tolera JSON corrompido e navegador bloqueado", () => {
  assert.deepEqual(parseStoredBuilds("{ não é json"), []);
  assert.deepEqual(parseStoredBuilds('{"a":1}'), []);
  assert.deepEqual(parseStoredBuilds(null), []);

  const blocked = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("quota");
    },
  };
  assert.deepEqual(loadBuilds(blocked), []);
  assert.equal(saveBuilds([fresh()], blocked), false);
});

test("limite de 50 builds salvas", () => {
  let builds: SavedBuild[] = [];
  for (let index = 0; index < 50; index += 1) {
    builds = upsertBuild(builds, { ...fresh(), id: `id-${index}` }).builds;
  }
  const overflow = upsertBuild(builds, { ...fresh(), id: "extra" });
  assert.equal(overflow.limitReached, true);
  assert.equal(overflow.builds.length, 50);
  assert.equal(upsertBuild(builds, { ...builds[10]!, name: "editada" }).limitReached, false);
});

test("exportar e importar não sobrescreve nem aceita entradas inválidas", () => {
  const original = fresh();
  const json = exportBuildsJson([original]);
  const result = importBuildsJson(json, [original]);
  assert.equal(result.imported, 1);
  assert.equal(result.builds.length, 2);
  assert.notEqual(result.builds[0]?.id, original.id);

  const bad = importBuildsJson('[{"championKey":"Ahri"},{"x":1}]', []);
  assert.equal(bad.imported, 0, "sem nome ou sem campeão válido");
  assert.equal(bad.skipped, 2);
  assert.equal(importBuildsJson("não é json", []).imported, 0);
});

test("pool de campeões: alternar, limitar e tolerar dados inválidos", () => {
  assert.deepEqual(togglePoolChampion(["Ahri"], "Zed"), ["Ahri", "Zed"]);
  assert.deepEqual(togglePoolChampion(["Ahri", "Zed"], "Ahri"), ["Zed"]);
  const full = Array.from({ length: 20 }, (_, index) => `Champ${index}`);
  assert.equal(togglePoolChampion(full, "Extra").length, 20);

  assert.deepEqual(parsePool('["Ahri","Ahri","../x",3]'), ["Ahri"]);
  assert.deepEqual(parsePool("lixo"), []);

  const storage = memoryStorage();
  assert.ok(savePool(["Ahri"], storage));
  assert.deepEqual(loadPool(storage), ["Ahri"]);
});
