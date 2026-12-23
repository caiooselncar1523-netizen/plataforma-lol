export type TeamMember = {
  name: string;
  tags: string[];
  attack: number;
  defense: number;
  magic: number;
  difficulty: number;
};

export type DamageLean = "physical" | "magic" | "mixed";

export type TeamProfile = {
  size: number;
  damageLean: DamageLean;
  hasFrontline: boolean;
  tagCounts: Record<string, number>;
  averageDifficulty: number;
};

// Uma diferença de pelo menos 3 pontos indica uma tendência clara nas notas 0-10
// do Data Dragon. Uma diferença menor é tratada como composição mista.
export const damageLeanDifferenceThreshold = 3;
// Fighter com defesa 6 ou Tank é uma fronte clara conservadora.
export const frontlineFighterDefenseThreshold = 6;

export function buildTeamProfile(members: readonly TeamMember[]): TeamProfile {
  const tagCounts: Record<string, number> = {};
  let attack = 0;
  let defense = 0;
  let magic = 0;
  let difficulty = 0;

  for (const member of members) {
    attack += member.attack;
    magic += member.magic;
    defense += member.defense;
    difficulty += member.difficulty;
    for (const tag of member.tags) {
      tagCounts[tag] = (tagCounts[tag] ?? 0) + 1;
    }
  }

  const difference = attack - magic;
  const damageLean: DamageLean =
    difference >= damageLeanDifferenceThreshold
      ? "physical"
      : difference <= -damageLeanDifferenceThreshold
        ? "magic"
        : "mixed";

  const hasFrontline = members.some(
    (member) =>
      member.tags.includes("Tank") ||
      (member.tags.includes("Fighter") &&
        member.defense >= frontlineFighterDefenseThreshold),
  );

  return {
    size: members.length,
    damageLean,
    hasFrontline,
    tagCounts,
    averageDifficulty:
      members.length > 0
        ? Math.round((difficulty / members.length) * 10) / 10
        : 0,
  };
}
