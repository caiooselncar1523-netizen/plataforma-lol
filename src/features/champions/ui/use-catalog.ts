"use client";

import { useEffect, useState } from "react";
import type {
  CatalogChampion,
  CatalogItem,
  CatalogRune,
  CatalogRuneStyle,
  CatalogSpell,
  StaticCatalog,
} from "@/server/riot/static-catalog";

export type CatalogIndex = {
  catalog: StaticCatalog;
  version: string;
  championsByKey: Map<string, CatalogChampion>;
  championsById: Map<number, CatalogChampion>;
  itemsById: Map<number, CatalogItem>;
  runesById: Map<number, CatalogRune>;
  stylesById: Map<number, CatalogRuneStyle>;
  spellsById: Map<number, CatalogSpell>;
};

export type CatalogState =
  | { status: "loading"; index: null }
  | { status: "ready"; index: CatalogIndex }
  | { status: "error"; index: null };

export function indexCatalog(catalog: StaticCatalog): CatalogIndex {
  const runesById = new Map<number, CatalogRune>();
  for (const style of catalog.runeStyles) {
    for (const slot of style.slots) {
      for (const rune of slot) runesById.set(rune.id, rune);
    }
  }
  return {
    catalog,
    version: catalog.version,
    championsByKey: new Map(
      catalog.champions.map((champion) => [champion.key.toLowerCase(), champion]),
    ),
    championsById: new Map(catalog.champions.map((champion) => [champion.id, champion])),
    itemsById: new Map(catalog.items.map((item) => [item.id, item])),
    runesById,
    stylesById: new Map(catalog.runeStyles.map((style) => [style.id, style])),
    spellsById: new Map(catalog.spells.map((spell) => [spell.id, spell])),
  };
}

let pending: Promise<CatalogIndex> | null = null;

function loadCatalogIndex(): Promise<CatalogIndex> {
  if (pending) return pending;
  const request = fetch("/api/v1/catalog")
    .then(async (response) => {
      if (!response.ok) throw new Error(`Catalog request failed (${response.status}).`);
      const body = (await response.json()) as { data: StaticCatalog };
      return indexCatalog(body.data);
    })
    .catch((error: unknown) => {
      // Permite tentar de novo na próxima montagem em vez de guardar a falha.
      pending = null;
      throw error;
    });
  pending = request;
  return request;
}

/** Catálogo do Data Dragon (campeões, itens, runas, feitiços), carregado uma única vez. */
export function useCatalog(): CatalogState {
  const [state, setState] = useState<CatalogState>({ status: "loading", index: null });

  useEffect(() => {
    let active = true;
    loadCatalogIndex()
      .then((index) => {
        if (active) setState({ status: "ready", index });
      })
      .catch(() => {
        if (active) setState({ status: "error", index: null });
      });
    return () => {
      active = false;
    };
  }, []);

  return state;
}
