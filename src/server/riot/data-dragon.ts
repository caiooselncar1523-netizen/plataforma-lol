type ChampionData = {
  key: string;
  id: string;
  name: string;
  info?: {
    attack?: number;
    defense?: number;
    magic?: number;
    difficulty?: number;
  };
  tags?: string[];
};

type ChampionListResponse = {
  data: Record<string, ChampionData>;
};

export type ChampionMetadata = {
  championId: number;
  championKey: string;
  name: string;
  englishName: string;
  difficulty: number;
  tags: string[];
  attack: number;
  defense: number;
  magic: number;
};

export type ChampionAbilityDetails = {
  name: string;
  description: string;
  image: string;
  cooldown: number[];
  cost: number[];
  range: number[];
};

export type ChampionDetails = {
  lore: string;
  blurb: string;
  tags: string[];
  partype: string;
  attack: number;
  defense: number;
  magic: number;
  difficulty: number;
  passive: ChampionAbilityDetails;
  spells: ChampionAbilityDetails[];
  allyTips: string[];
  enemyTips: string[];
  stats: {
    hp: number;
    hpPerLevel: number;
    mp: number;
    mpPerLevel: number;
    armor: number;
    armorPerLevel: number;
    spellBlock: number;
    spellBlockPerLevel: number;
    attackDamage: number;
    attackDamagePerLevel: number;
    attackRange: number;
    moveSpeed: number;
  };
};

let cachedCatalog: {
  expiresAt: number;
  value: Promise<Map<number, ChampionMetadata>>;
} | null = null;

const championDetailsCache = new Map<
  string,
  { expiresAt: number; value: Promise<ChampionDetails | null> }
>();

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Data Dragon request failed with HTTP ${response.status}.`);
  }
  return (await response.json()) as T;
}

export function getChampionCatalog(): Promise<Map<number, ChampionMetadata>> {
  if (cachedCatalog && cachedCatalog.expiresAt > Date.now()) {
    return cachedCatalog.value;
  }

  const value = (async () => {
    const versions = await fetchJson<string[]>(
      "https://ddragon.leagueoflegends.com/api/versions.json",
    );
    const version = versions[0];
    if (!version) throw new Error("Data Dragon did not return a game version.");

    const [portuguese, english] = await Promise.all([
      fetchJson<ChampionListResponse>(
        `https://ddragon.leagueoflegends.com/cdn/${version}/data/pt_BR/champion.json`,
      ),
      fetchJson<ChampionListResponse>(
        `https://ddragon.leagueoflegends.com/cdn/${version}/data/en_US/champion.json`,
      ),
    ]);

    const catalog = new Map<number, ChampionMetadata>();
    for (const [championKey, champion] of Object.entries(portuguese.data)) {
      const championId = Number(champion.key);
      const englishChampion = english.data[championKey];
      if (!Number.isInteger(championId) || !englishChampion) continue;

      catalog.set(championId, {
        championId,
        championKey: champion.id,
        name: champion.name,
        englishName: englishChampion.name,
        difficulty: champion.info?.difficulty ?? 0,
        tags: champion.tags ?? [],
        attack: champion.info?.attack ?? 0,
        defense: champion.info?.defense ?? 0,
        magic: champion.info?.magic ?? 0,
      });
    }

    return catalog;
  })();

  cachedCatalog = { expiresAt: Date.now() + 6 * 60 * 60 * 1000, value };
  void value.catch(() => {
    if (cachedCatalog?.value === value) cachedCatalog = null;
  });
  return value;
}

type RawChampionDetailsResponse = {
  data: Record<
    string,
    {
      lore?: string;
      blurb?: string;
      tags?: string[];
      partype?: string;
      info?: { attack?: number; defense?: number; magic?: number; difficulty?: number };
      passive?: { name?: string; description?: string; image?: { full?: string } };
      spells?: Array<{
        name?: string;
        description?: string;
        image?: { full?: string };
        cooldown?: number[];
        cost?: number[];
        range?: number[];
      }>;
      allytips?: string[];
      enemytips?: string[];
      stats?: Partial<{
        hp: number;
        hpperlevel: number;
        mp: number;
        mpperlevel: number;
        armor: number;
        armorperlevel: number;
        spellblock: number;
        spellblockperlevel: number;
        attackdamage: number;
        attackdamageperlevel: number;
        attackrange: number;
        movespeed: number;
      }>;
    }
  >;
};

const stripHtml = (value: string): string =>
  value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+\n/g, "\n")
    .trim();

export async function getChampionDetails(
  championKey: string,
): Promise<ChampionDetails | null> {
  const normalizedKey = championKey.trim();
  const cached = championDetailsCache.get(normalizedKey);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const value = (async () => {
    try {
      const versions = await fetchJson<string[]>(
        "https://ddragon.leagueoflegends.com/api/versions.json",
      );
      const version = versions[0];
      if (!version) return null;
      const response = await fetchJson<RawChampionDetailsResponse>(
        `https://ddragon.leagueoflegends.com/cdn/${version}/data/pt_BR/champion/${encodeURIComponent(normalizedKey)}.json`,
      );
      const raw = response.data[normalizedKey];
      if (!raw) return null;

      const stats = raw.stats ?? {};
      const ability = (
        name: string,
        description: string,
        image: string,
        cooldown: number[] = [],
        cost: number[] = [],
        range: number[] = [],
      ): ChampionAbilityDetails => ({
        name,
        description: stripHtml(description),
        image,
        cooldown,
        cost,
        range,
      });

      return {
        lore: stripHtml(raw.lore ?? ""),
        blurb: stripHtml(raw.blurb ?? ""),
        tags: raw.tags ?? [],
        partype: raw.partype ?? "",
        attack: raw.info?.attack ?? 0,
        defense: raw.info?.defense ?? 0,
        magic: raw.info?.magic ?? 0,
        difficulty: raw.info?.difficulty ?? 0,
        passive: ability(
          raw.passive?.name ?? "Passiva",
          raw.passive?.description ?? "",
          raw.passive?.image?.full ?? "",
        ),
        spells: (raw.spells ?? []).slice(0, 4).map((spell) =>
          ability(
            spell.name ?? "Habilidade",
            spell.description ?? "",
            spell.image?.full ?? "",
            spell.cooldown ?? [],
            spell.cost ?? [],
            spell.range ?? [],
          ),
        ),
        allyTips: (raw.allytips ?? []).map(stripHtml).filter(Boolean),
        enemyTips: (raw.enemytips ?? []).map(stripHtml).filter(Boolean),
        stats: {
          hp: stats.hp ?? 0,
          hpPerLevel: stats.hpperlevel ?? 0,
          mp: stats.mp ?? 0,
          mpPerLevel: stats.mpperlevel ?? 0,
          armor: stats.armor ?? 0,
          armorPerLevel: stats.armorperlevel ?? 0,
          spellBlock: stats.spellblock ?? 0,
          spellBlockPerLevel: stats.spellblockperlevel ?? 0,
          attackDamage: stats.attackdamage ?? 0,
          attackDamagePerLevel: stats.attackdamageperlevel ?? 0,
          attackRange: stats.attackrange ?? 0,
          moveSpeed: stats.movespeed ?? 0,
        },
      };
    } catch (error) {
      console.error(`Failed to load Data Dragon details for ${normalizedKey}.`, error);
      return null;
    }
  })();

  championDetailsCache.set(normalizedKey, {
    expiresAt: Date.now() + 6 * 60 * 60 * 1000,
    value,
  });
  return value;
}
