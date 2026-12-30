import { describe, expect, test } from "vitest";
import { isArenaVariantItemId } from "../../../src/server/riot/static-catalog";

describe("isArenaVariantItemId", () => {
  const knownIds = new Set([3003, 3039, 3075, 3119, 6657, 6676, 667109, 667112]);

  test("exclui variantes derivadas de itens-base", () => {
    expect(isArenaVariantItemId(323003, knownIds)).toBe(true);
    expect(isArenaVariantItemId(323075, knownIds)).toBe(true);
    expect(isArenaVariantItemId(326657, knownIds)).toBe(true);
    expect(isArenaVariantItemId(663039, knownIds)).toBe(true);
    expect(isArenaVariantItemId(667666, knownIds)).toBe(true);
  });

  test("mantém itens normais com IDs de seis dígitos que não derivam de outro item", () => {
    expect(isArenaVariantItemId(667109, knownIds)).toBe(false);
    expect(isArenaVariantItemId(667112, knownIds)).toBe(false);
    expect(isArenaVariantItemId(6676, knownIds)).toBe(false);
  });
});
