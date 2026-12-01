export type ItemClass = "BOOTS" | "COMPLETE" | "OTHER";

export type ClassifiableItem = {
  tags: readonly string[];
  into: readonly number[];
  goldTotal: number;
  purchasable: boolean;
};

// Itens completos custam bem mais que componentes e itens iniciais.
export const minimumCompleteItemGold = 2000;

/**
 * Classifica um item do Data Dragon para as agregações de build.
 * Botas só contam quando já estão aprimoradas (sem `into`); consumíveis,
 * lentes e itens iniciais nunca entram como item principal.
 */
export function classifyItem(item: ClassifiableItem): ItemClass {
  if (!item.purchasable) return "OTHER";
  if (item.tags.includes("Boots")) {
    return item.into.length === 0 ? "BOOTS" : "OTHER";
  }
  if (item.tags.includes("Consumable") || item.tags.includes("Trinket")) {
    return "OTHER";
  }
  if (item.into.length === 0 && item.goldTotal >= minimumCompleteItemGold) {
    return "COMPLETE";
  }
  return "OTHER";
}
