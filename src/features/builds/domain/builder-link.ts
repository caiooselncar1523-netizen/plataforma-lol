import type { ChampionRole } from "../../tier-list/domain/champion-entry";
import { maxItems, type SavedBuild } from "./build-model";

const roleSlugs: Record<ChampionRole, string> = {
  TOP: "top",
  JUNGLE: "jungle",
  MID: "mid",
  ADC: "adc",
  SUPPORT: "support",
};

const rolesBySlug = Object.fromEntries(
  Object.entries(roleSlugs).map(([role, slug]) => [slug, role as ChampionRole]),
) as Record<string, ChampionRole>;

/** Dados que uma página do site pode mandar para o montador de builds. */
export type BuilderPrefill = {
  championKey?: string;
  role?: ChampionRole | null;
  itemIds?: number[];
  keystoneId?: number;
  primaryStyleId?: number;
  secondaryStyleId?: number;
  spellIds?: number[];
};

const idList = (value: string | null, limit: number): number[] =>
  (value ?? "")
    .split("-")
    .map(Number)
    .filter((id) => Number.isInteger(id) && id > 0)
    .slice(0, limit);

/** Link para o montador, usado nas páginas de campeões ("Abrir no montador"). */
export function builderHref(prefill: BuilderPrefill): string {
  const params = new URLSearchParams();
  if (prefill.championKey) params.set("campeao", prefill.championKey);
  if (prefill.role) params.set("funcao", roleSlugs[prefill.role]);
  if (prefill.itemIds?.length) params.set("itens", prefill.itemIds.join("-"));
  if (prefill.keystoneId && prefill.primaryStyleId && prefill.secondaryStyleId) {
    params.set(
      "runas",
      [prefill.keystoneId, prefill.primaryStyleId, prefill.secondaryStyleId].join("-"),
    );
  }
  if (prefill.spellIds?.length) params.set("feiticos", prefill.spellIds.join("-"));
  const query = params.toString();
  return `/builds/${query ? `?${query}` : ""}`;
}

/** Lê o pré-preenchimento da URL; devolve null se não houver nada utilizável. */
export function parseBuilderPrefill(params: URLSearchParams): BuilderPrefill | null {
  const championKey = params.get("campeao");
  if (!championKey || !/^[A-Za-z0-9]{2,30}$/.test(championKey)) return null;

  const roleParam = params.get("funcao")?.toLowerCase() ?? "";
  const [keystoneId, primaryStyleId, secondaryStyleId] = idList(params.get("runas"), 3);

  return {
    championKey,
    role: rolesBySlug[roleParam] ?? null,
    itemIds: [...new Set(idList(params.get("itens"), maxItems))],
    ...(keystoneId && primaryStyleId && secondaryStyleId
      ? { keystoneId, primaryStyleId, secondaryStyleId }
      : {}),
    spellIds: [...new Set(idList(params.get("feiticos"), 2))],
  };
}

/**
 * Aplica o pré-preenchimento a uma build. A pedra-chave só é aceita se a
 * árvore primária for conhecida; sem catálogo, as runas são ignoradas.
 */
export function applyPrefill(
  build: SavedBuild,
  prefill: BuilderPrefill,
  isKeystoneOfStyle?: (keystoneId: number, styleId: number) => boolean,
): SavedBuild {
  const next: SavedBuild = {
    ...build,
    championKey: prefill.championKey ?? build.championKey,
    role: prefill.role === undefined ? build.role : prefill.role,
    itemIds: prefill.itemIds?.length ? prefill.itemIds.slice(0, maxItems) : build.itemIds,
    spellIds: prefill.spellIds?.length ? prefill.spellIds.slice(0, 2) : build.spellIds,
  };

  const { keystoneId, primaryStyleId, secondaryStyleId } = prefill;
  if (
    keystoneId &&
    primaryStyleId &&
    secondaryStyleId &&
    primaryStyleId !== secondaryStyleId &&
    isKeystoneOfStyle?.(keystoneId, primaryStyleId)
  ) {
    next.runes = {
      primaryStyleId,
      keystoneId,
      primaryPerkIds: [null, null, null],
      secondaryStyleId,
      secondaryPerkIds: [],
    };
  }
  return next;
}
