import type { ChampionRole } from "../../tier-list/domain/champion-entry";
import type { ItemClass } from "../domain/item-classification";

export type BuildStatKind =
  | "ITEM"
  | "BOOTS"
  | "CORE_ITEMS"
  | "RUNES"
  | "RUNE_PAGE"
  | "SPELLS";

export type BuildPayload =
  | { itemId: number }
  | { itemIds: number[] }
  | { keystoneId: number; primaryStyleId: number; secondaryStyleId: number }
  | {
      keystoneId: number;
      primaryStyleId: number;
      secondaryStyleId: number;
      primaryPerkIds: number[];
      secondaryPerkIds: number[];
      statPerkIds: number[];
    }
  | { spellIds: [number, number] };

export type BuildParticipant = {
  championId: number;
  role: ChampionRole | null;
  won: boolean;
  items?: readonly number[];
  keystoneId?: number | null;
  primaryStyleId?: number | null;
  secondaryStyleId?: number | null;
  primaryPerkIds?: readonly number[];
  secondaryPerkIds?: readonly number[];
  statPerkIds?: readonly number[];
  summoner1Id?: number | null;
  summoner2Id?: number | null;
};

export type BuildMatch = {
  matchId: string;
  patch: string;
  eloBucket: string;
  participants: readonly BuildParticipant[];
};

export type BuildStatRow = {
  patch: string;
  eloBucket: string;
  championId: number;
  role: ChampionRole;
  kind: BuildStatKind;
  key: string;
  payload: BuildPayload;
  games: number;
  wins: number;
};

export type BuildAggregationOptions = {
  classify: (itemId: number) => ItemClass;
  coreSize?: number;
  minimumCoreGames?: number;
  maxCoresPerChampion?: number;
};

export function combinations(values: readonly number[], size: number): number[][] {
  if (size <= 0 || values.length < size) return [];
  const result: number[][] = [];
  const current: number[] = [];
  const walk = (start: number) => {
    if (current.length === size) {
      result.push([...current]);
      return;
    }
    for (let index = start; index < values.length; index += 1) {
      current.push(values[index]!);
      walk(index + 1);
      current.pop();
    }
  };
  walk(0);
  return result;
}

/**
 * Agrega os itens finais, botas, núcleos de itens, runas e feitiços por
 * campeão e função. Só há o inventário final da partida: a ordem de compra
 * depende da timeline (T-047/T-042c) e não é inferida aqui.
 */
export function aggregateBuildStats(
  inputMatches: readonly BuildMatch[],
  options: BuildAggregationOptions,
): BuildStatRow[] {
  const coreSize = options.coreSize ?? 3;
  const minimumCoreGames = options.minimumCoreGames ?? 2;
  const maxCoresPerChampion = options.maxCoresPerChampion ?? 30;

  const rows = new Map<string, BuildStatRow>();
  const seenMatches = new Set<string>();

  const add = (
    match: BuildMatch,
    participant: BuildParticipant & { role: ChampionRole },
    kind: BuildStatKind,
    key: string,
    payload: BuildPayload,
  ) => {
    const rowKey = [
      match.patch,
      match.eloBucket,
      participant.championId,
      participant.role,
      kind,
      key,
    ].join("|");
    const row = rows.get(rowKey) ?? {
      patch: match.patch,
      eloBucket: match.eloBucket,
      championId: participant.championId,
      role: participant.role,
      kind,
      key,
      payload,
      games: 0,
      wins: 0,
    };
    row.games += 1;
    row.wins += Number(participant.won);
    rows.set(rowKey, row);
  };

  for (const match of inputMatches) {
    const matchKey = `${match.matchId}:${match.eloBucket}`;
    if (seenMatches.has(matchKey)) continue;
    seenMatches.add(matchKey);

    for (const participant of match.participants) {
      if (!participant.role) continue;
      const scoped = { ...participant, role: participant.role };

      const items = [...new Set(participant.items ?? [])].filter((id) => id > 0);
      const boots = items.filter((id) => options.classify(id) === "BOOTS");
      const complete = items
        .filter((id) => options.classify(id) === "COMPLETE")
        .sort((left, right) => left - right);

      for (const itemId of complete) {
        add(match, scoped, "ITEM", String(itemId), { itemId });
      }
      for (const itemId of boots) {
        add(match, scoped, "BOOTS", String(itemId), { itemId });
      }
      for (const itemIds of combinations(complete, coreSize)) {
        add(match, scoped, "CORE_ITEMS", itemIds.join("-"), { itemIds });
      }

      const { keystoneId, primaryStyleId, secondaryStyleId } = participant;
      if (keystoneId && primaryStyleId && secondaryStyleId) {
        add(
          match,
          scoped,
          "RUNES",
          `${keystoneId}-${primaryStyleId}-${secondaryStyleId}`,
          { keystoneId, primaryStyleId, secondaryStyleId },
        );

        const primaryPerkIds = participant.primaryPerkIds ?? [];
        const secondaryPerkIds = participant.secondaryPerkIds ?? [];
        const statPerkIds = participant.statPerkIds ?? [];
        if (
          primaryPerkIds.length === 4 &&
          secondaryPerkIds.length === 2 &&
          statPerkIds.length === 3 &&
          primaryPerkIds[0] === keystoneId
        ) {
          const runePageKey = [
            `${keystoneId}-${primaryStyleId}-${secondaryStyleId}`,
            primaryPerkIds.join(","),
            secondaryPerkIds.join(","),
            statPerkIds.join(","),
          ].join("|");
          add(match, scoped, "RUNE_PAGE", runePageKey, {
            keystoneId,
            primaryStyleId,
            secondaryStyleId,
            primaryPerkIds: [...primaryPerkIds],
            secondaryPerkIds: [...secondaryPerkIds],
            statPerkIds: [...statPerkIds],
          });
        }
      }

      const { summoner1Id, summoner2Id } = participant;
      if (summoner1Id && summoner2Id) {
        const spellIds = [summoner1Id, summoner2Id].sort(
          (left, right) => left - right,
        ) as [number, number];
        add(match, scoped, "SPELLS", spellIds.join("-"), { spellIds });
      }
    }
  }

  // Núcleos de itens crescem combinatoriamente: guarda só os que se repetem e os mais usados.
  const coresByChampion = new Map<string, BuildStatRow[]>();
  const result: BuildStatRow[] = [];
  for (const row of rows.values()) {
    if (row.kind !== "CORE_ITEMS") {
      result.push(row);
      continue;
    }
    if (row.games < minimumCoreGames) continue;
    const scope = `${row.patch}|${row.eloBucket}|${row.championId}|${row.role}`;
    const list = coresByChampion.get(scope) ?? [];
    list.push(row);
    coresByChampion.set(scope, list);
  }
  for (const cores of coresByChampion.values()) {
    cores.sort(
      (left, right) =>
        right.games - left.games ||
        right.wins - left.wins ||
        left.key.localeCompare(right.key),
    );
    result.push(...cores.slice(0, maxCoresPerChampion));
  }

  return result;
}
