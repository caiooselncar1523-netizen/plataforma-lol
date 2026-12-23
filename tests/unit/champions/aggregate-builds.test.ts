import assert from "node:assert/strict";
import { test } from "vitest";
import {
  aggregateBuildStats,
  combinations,
  type BuildMatch,
} from "../../../src/features/champions/application/aggregate-builds";
import { classifyItem } from "../../../src/features/champions/domain/item-classification";
import { extractBuildFields } from "../../../src/features/champions/application/extract-build-fields";

const classify = (id: number) =>
  id === 3006 || id === 3020
    ? "BOOTS"
    : [3031, 3036, 3072, 3094].includes(id)
      ? "COMPLETE"
      : "OTHER";

function match(
  matchId: string,
  won: boolean,
  items: number[],
  extra: Partial<BuildMatch["participants"][number]> = {},
): BuildMatch {
  return {
    matchId,
    patch: "16.23",
    eloBucket: "GOLD_PLUS",
    participants: [
      {
        championId: 103,
        role: "MID",
        won,
        items,
        summoner1Id: 14,
        summoner2Id: 4,
        ...extra,
      },
    ],
  };
}

const matches = [
  match("BR1_1", true, [3020, 3031, 3036, 3072, 1038], {
    keystoneId: 8112,
    primaryStyleId: 8100,
    secondaryStyleId: 8300,
  }),
  match("BR1_2", false, [3020, 3031, 3036, 3094], {
    keystoneId: 8112,
    primaryStyleId: 8100,
    secondaryStyleId: 8300,
  }),
  match("BR1_3", true, [3031, 3036, 3072]),
];

const find = (rows: ReturnType<typeof aggregateBuildStats>, kind: string, key: string) =>
  rows.find((row) => row.kind === kind && row.key === key);

test("combinations gera todas as combinações sem repetição", () => {
  assert.deepEqual(combinations([1, 2, 3], 2), [
    [1, 2],
    [1, 3],
    [2, 3],
  ]);
  assert.deepEqual(combinations([1, 2], 3), []);
});

test("agrega itens finais, botas, runas e feitiços com vitórias", () => {
  const rows = aggregateBuildStats(matches, { classify });

  assert.deepEqual(
    { g: find(rows, "ITEM", "3031")?.games, w: find(rows, "ITEM", "3031")?.wins },
    { g: 3, w: 2 },
  );
  assert.equal(find(rows, "ITEM", "3072")?.games, 2);
  assert.equal(find(rows, "ITEM", "3094")?.wins, 0);
  assert.equal(find(rows, "ITEM", "1038"), undefined, "componente não é item principal");

  assert.equal(find(rows, "BOOTS", "3020")?.games, 2);
  assert.equal(find(rows, "BOOTS", "3020")?.wins, 1);

  const runes = find(rows, "RUNES", "8112-8100-8300");
  assert.equal(runes?.games, 2);
  assert.equal(runes?.wins, 1);

  const spells = find(rows, "SPELLS", "4-14");
  assert.equal(spells?.games, 3, "ids dos feitiços são ordenados");
  assert.deepEqual(spells?.payload, { spellIds: [4, 14] });
});

test("agrega a página completa de runas quando todas as seleções foram coletadas", () => {
  const rows = aggregateBuildStats(
    [
      match("BR1_RUNES", true, [], {
        keystoneId: 8112,
        primaryStyleId: 8100,
        secondaryStyleId: 8300,
        primaryPerkIds: [8112, 8126, 8138, 8135],
        secondaryPerkIds: [8304, 8345],
        statPerkIds: [5008, 5008, 5011],
      }),
    ],
    { classify },
  );
  const page = find(
    rows,
    "RUNE_PAGE",
    "8112-8100-8300|8112,8126,8138,8135|8304,8345|5008,5008,5011",
  );
  assert.equal(page?.games, 1);
  assert.deepEqual(page?.payload, {
    keystoneId: 8112,
    primaryStyleId: 8100,
    secondaryStyleId: 8300,
    primaryPerkIds: [8112, 8126, 8138, 8135],
    secondaryPerkIds: [8304, 8345],
    statPerkIds: [5008, 5008, 5011],
  });
});

test("só guarda núcleos de itens que se repetem", () => {
  const rows = aggregateBuildStats(matches, { classify });
  const cores = rows.filter((row) => row.kind === "CORE_ITEMS");
  assert.equal(cores.length, 1);
  assert.equal(cores[0]?.key, "3031-3036-3072");
  assert.equal(cores[0]?.games, 2);
  assert.equal(cores[0]?.wins, 2);

  const all = aggregateBuildStats(matches, { classify, minimumCoreGames: 1 });
  assert.equal(all.filter((row) => row.kind === "CORE_ITEMS").length, 2);

  const capped = aggregateBuildStats(matches, {
    classify,
    minimumCoreGames: 1,
    maxCoresPerChampion: 1,
  });
  assert.equal(capped.filter((row) => row.kind === "CORE_ITEMS").length, 1);
});

test("ignora partidas duplicadas e participantes sem função", () => {
  const duplicated = aggregateBuildStats([...matches, matches[0]!], { classify });
  assert.equal(find(duplicated, "ITEM", "3031")?.games, 3);

  const noRole = aggregateBuildStats(
    [match("BR1_9", true, [3031], { role: null })],
    { classify },
  );
  assert.equal(noRole.length, 0);
});

test("classifyItem separa botas, itens completos e componentes", () => {
  const base = { tags: [], into: [], goldTotal: 3000, purchasable: true };
  assert.equal(classifyItem({ ...base, tags: ["Boots"], goldTotal: 1100 }), "BOOTS");
  assert.equal(
    classifyItem({ ...base, tags: ["Boots"], into: [3007], goldTotal: 1100 }),
    "BOOTS",
    "botas concluídas continuam elegíveis mesmo que tenham um upgrade",
  );
  assert.equal(
    classifyItem({ ...base, tags: ["Boots"], into: [3006], goldTotal: 300 }),
    "OTHER",
  );
  assert.equal(classifyItem(base), "COMPLETE");
  assert.equal(classifyItem({ ...base, into: [3031] }), "OTHER");
  assert.equal(classifyItem({ ...base, goldTotal: 450 }), "OTHER");
  assert.equal(classifyItem({ ...base, tags: ["Consumable"] }), "OTHER");
  assert.equal(classifyItem({ ...base, purchasable: false }), "OTHER");
});

test("extractBuildFields lê itens, runas e feitiços da Match-v5", () => {
  const fields = extractBuildFields({
    teamId: 200,
    item0: 3031,
    item1: 0,
    item2: 3036,
    item3: 3006,
    item4: 0,
    item5: 0,
    summoner1Id: 4,
    summoner2Id: 14,
    perks: {
      statPerks: { offense: 5008, flex: 5008, defense: 5011 },
      styles: [
        {
          description: "subStyle",
          style: 8300,
          selections: [{ perk: 8304 }, { perk: 8345 }],
        },
        {
          description: "primaryStyle",
          style: 8100,
          selections: [
            { perk: 8112 },
            { perk: 8126 },
            { perk: 8138 },
            { perk: 8135 },
          ],
        },
      ],
    },
  });
  assert.deepEqual(fields, {
    teamId: 200,
    items: [3031, 3036, 3006],
    keystoneId: 8112,
    primaryStyleId: 8100,
    secondaryStyleId: 8300,
    primaryPerkIds: [8112, 8126, 8138, 8135],
    secondaryPerkIds: [8304, 8345],
    statPerkIds: [5008, 5008, 5011],
    summoner1Id: 4,
    summoner2Id: 14,
  });

  const empty = extractBuildFields({});
  assert.equal(empty.teamId, 0);
  assert.deepEqual(empty.items, []);
  assert.equal(empty.keystoneId, null);
  assert.deepEqual(empty.primaryPerkIds, []);
  assert.deepEqual(empty.secondaryPerkIds, []);
  assert.deepEqual(empty.statPerkIds, []);
});
