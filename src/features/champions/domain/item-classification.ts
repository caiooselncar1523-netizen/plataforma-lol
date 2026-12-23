export type ItemClass = "BOOTS" | "COMPLETE" | "OTHER";

export type ClassifiableItem = {
  tags: readonly string[];
  into: readonly number[];
  goldTotal: number;
  purchasable: boolean;
};

// Itens completos custam bem mais que componentes e itens iniciais.
export const minimumCompleteItemGold = 2000;
const minimumUpgradedBootGold = 700;

/**
 * Classifica um item do Data Dragon para as agregações de build.
 * Botas básicas são excluídas pelo preço; botas concluídas podem ter upgrades
 * disponíveis em `into` e ainda assim devem entrar na amostra.
 */
export function classifyItem(item: ClassifiableItem): ItemClass {
  if (!item.purchasable) return "OTHER";
  if (item.tags.includes("Boots")) {
    return item.goldTotal >= minimumUpgradedBootGold ? "BOOTS" : "OTHER";
  }
  if (item.tags.includes("Consumable") || item.tags.includes("Trinket")) {
    return "OTHER";
  }
  if (item.into.length === 0 && item.goldTotal >= minimumCompleteItemGold) {
    return "COMPLETE";
  }
  return "OTHER";
}
