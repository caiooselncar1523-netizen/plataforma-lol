export type RiotBuildParticipant = {
  item0?: number;
  item1?: number;
  item2?: number;
  item3?: number;
  item4?: number;
  item5?: number;
  summoner1Id?: number;
  summoner2Id?: number;
  teamId?: number;
  perks?: {
    styles?: Array<{
      description?: string;
      style?: number;
      selections?: Array<{ perk?: number }>;
    }>;
    statPerks?: {
      defense?: number;
      flex?: number;
      offense?: number;
    };
  };
};

export type ExtractedBuildFields = {
  teamId: number;
  items: number[];
  keystoneId: number | null;
  primaryStyleId: number | null;
  secondaryStyleId: number | null;
  primaryPerkIds: number[];
  secondaryPerkIds: number[];
  statPerkIds: number[];
  summoner1Id: number | null;
  summoner2Id: number | null;
};

const positiveOrNull = (value: number | undefined): number | null =>
  typeof value === "number" && value > 0 ? value : null;

/**
 * Extrai de um participante da Match-v5 os campos usados nas builds.
 * O slot 6 (item de visão) fica de fora e slots vazios (0) são descartados.
 */
export function extractBuildFields(
  participant: RiotBuildParticipant,
): ExtractedBuildFields {
  const items = [
    participant.item0,
    participant.item1,
    participant.item2,
    participant.item3,
    participant.item4,
    participant.item5,
  ].filter((id): id is number => typeof id === "number" && id > 0);

  const styles = participant.perks?.styles ?? [];
  const primary =
    styles.find((style) => style.description === "primaryStyle") ?? styles[0];
  const secondary =
    styles.find((style) => style.description === "subStyle") ?? styles[1];
  const primaryPerkIds = (primary?.selections ?? [])
    .map((selection) => positiveOrNull(selection.perk))
    .filter((id): id is number => id !== null);
  const secondaryPerkIds = (secondary?.selections ?? [])
    .map((selection) => positiveOrNull(selection.perk))
    .filter((id): id is number => id !== null);
  const statPerkIds = [
    participant.perks?.statPerks?.offense,
    participant.perks?.statPerks?.flex,
    participant.perks?.statPerks?.defense,
  ]
    .map(positiveOrNull)
    .filter((id): id is number => id !== null);

  return {
    teamId: participant.teamId ?? 0,
    items,
    keystoneId: primaryPerkIds[0] ?? null,
    primaryStyleId: positiveOrNull(primary?.style),
    secondaryStyleId: positiveOrNull(secondary?.style),
    primaryPerkIds,
    secondaryPerkIds,
    statPerkIds,
    summoner1Id: positiveOrNull(participant.summoner1Id),
    summoner2Id: positiveOrNull(participant.summoner2Id),
  };
}
