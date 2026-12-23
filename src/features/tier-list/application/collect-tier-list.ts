import { prisma } from "@/server/db/client";
import { RiotApiClient } from "@/server/riot/client";
import { getItemClassifier } from "@/server/riot/static-catalog";
import {
  extractBuildFields,
  type RiotBuildParticipant,
} from "../../champions/application/extract-build-fields";
import type { ChampionInsightsOptions } from "../../champions/application/recompute-champion-insights";
import type { ChampionRole } from "../domain/champion-entry";
import { chooseRankedPlayers } from "./choose-ranked-players";
import { recomputeTierListStats } from "./recompute-tier-list";

type LeagueEntry = {
  puuid: string;
  tier?: string;
};

type LeagueResponse = {
  entries?: LeagueEntry[];
};

type MatchList = {
  info: {
    gameDuration: number;
    gameVersion: string;
    gameStartTimestamp: number;
    queueId: number;
    participants: Array<{
      puuid: string;
      championId: number;
      championName: string;
      teamPosition?: string;
      individualPosition?: string;
      win: boolean;
      kills: number;
      deaths: number;
      assists: number;
      teamId: number;
    } & RiotBuildParticipant>;
    teams: Array<{
      teamId: number;
      bans: Array<{ championId: number }>;
    }>;
  };
};

const queue = "RANKED_SOLO_5x5";
const divisions = ["I", "II", "III", "IV"];
const rankedTiers = [
  "IRON",
  "BRONZE",
  "SILVER",
  "GOLD",
  "PLATINUM",
  "EMERALD",
  "DIAMOND",
] as const;
const bucketOrder = [
  "IRON",
  "BRONZE",
  "SILVER",
  "GOLD",
  "PLATINUM",
  "EMERALD",
  "DIAMOND",
  "MASTER_PLUS",
] as const;
type EloBucket = "ALL" | (typeof bucketOrder)[number];

const regionPlatform = "https://br1.api.riotgames.com";
const regionRouting = "https://americas.api.riotgames.com";

function readPositiveInteger(name: string, fallback: number, maximum: number): number {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < 1) return fallback;
  return Math.min(value, maximum);
}

function eloBucketForTier(tier: string): EloBucket {
  return tier === "IRON" ||
    tier === "BRONZE" ||
    tier === "SILVER" ||
    tier === "GOLD" ||
    tier === "PLATINUM" ||
    tier === "EMERALD" ||
    tier === "DIAMOND"
    ? tier
    : "MASTER_PLUS";
}

function normalizeRole(...positions: Array<string | undefined>): ChampionRole | null {
  for (const position of positions) {
    switch (position) {
      case "TOP":
        return "TOP";
      case "JUNGLE":
        return "JUNGLE";
      case "MIDDLE":
        return "MID";
      case "BOTTOM":
        return "ADC";
      case "UTILITY":
        return "SUPPORT";
    }
  }
  return null;
}

function patchFromVersion(version: string): string | null {
  const match = /^(\d+)\.(\d+)\./.exec(version);
  return match ? `${match[1]}.${match[2]}` : null;
}

async function waitForDatabase(attempts = 5, delayMs = 10_000): Promise<void> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return;
    } catch (error) {
      lastError = error;
      if (attempt < attempts) {
        console.warn(
          `Database unavailable before tier-list collection (attempt ${attempt}/${attempts}). Retrying in ${delayMs / 1000}s.`,
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }
  throw lastError instanceof Error
    ? new Error(`Database unavailable after ${attempts} attempts: ${lastError.message}`)
    : new Error(`Database unavailable after ${attempts} attempts.`);
}

async function loadRankedPlayers(
  riot: RiotApiClient,
): Promise<Map<EloBucket, string[]>> {
  const players = new Map<EloBucket, string[]>(
    bucketOrder.map((bucket) => [bucket, []]),
  );
  const addEntries = (bucket: EloBucket, entries: LeagueEntry[] | undefined) => {
    if (!entries) return;
    const current = players.get(bucket)!;
    for (const entry of entries) {
      if (entry.puuid && !current.includes(entry.puuid)) current.push(entry.puuid);
    }
  };

  for (const tier of rankedTiers) {
    for (const division of divisions) {
      const entries = await riot.get<LeagueEntry[]>(
        `${regionPlatform}/lol/league/v4/entries/${queue}/${tier}/${division}?page=1`,
      );
      addEntries(eloBucketForTier(tier), entries);
    }
  }

  for (const tier of ["master", "grandmaster", "challenger"] as const) {
    const response = await riot.get<LeagueResponse>(
      `${regionPlatform}/lol/league/v4/${tier}leagues/by-queue/${queue}`,
    );
    addEntries("MASTER_PLUS", response.entries);
  }

  return players;
}

export async function collectTierList(): Promise<{
  playersSampled: number;
  matchesStored: number;
  matchesBackfilled: number;
  statsComputed: number;
}> {
  await waitForDatabase();
  const riot = new RiotApiClient();
  const maxPlayers = readPositiveInteger("RIOT_COLLECTION_MAX_PLAYERS", 40, 80);
  const matchesPerPlayer = readPositiveInteger(
    "RIOT_COLLECTION_MATCHES_PER_PLAYER",
    10,
    10,
  );
  const minimumGames = readPositiveInteger("RIOT_MIN_CHAMPION_GAMES", 50, 1000);
  const playersByBucket = await loadRankedPlayers(riot);
  const candidatePuuids = [
    ...new Set([...playersByBucket.values()].flat()),
  ];
  if (candidatePuuids.length === 0) {
    throw new Error("Riot did not return ranked player PUUIDs for BR1.");
  }
  const savedPlayerSamples = await prisma.rankedPlayerSample.findMany({
    where: { platform: "BR1", puuid: { in: candidatePuuids } },
    select: { puuid: true, lastSampledAt: true },
  });
  const lastSampledAtByPuuid = new Map(
    savedPlayerSamples.map(({ puuid, lastSampledAt }) => [
      puuid,
      lastSampledAt,
    ]),
  );
  const selectedPlayers = chooseRankedPlayers(
    playersByBucket,
    bucketOrder,
    maxPlayers,
    lastSampledAtByPuuid,
  );
  if (selectedPlayers.length === 0) {
    throw new Error("Riot did not return ranked player PUUIDs for BR1.");
  }

  const matchSamples = new Map<string, Set<EloBucket>>();
  for (const player of selectedPlayers) {
    const ids = await riot.get<string[]>(
      `${regionRouting}/lol/match/v5/matches/by-puuid/${encodeURIComponent(player.puuid)}/ids?start=0&count=${matchesPerPlayer}&queue=420`,
    );
    for (const matchId of ids) {
      const samples = matchSamples.get(matchId) ?? new Set<EloBucket>();
      samples.add(player.eloBucket);
      samples.add("ALL");
      matchSamples.set(matchId, samples);
    }
  }

  const matchIds = [...matchSamples.keys()];
  const existingMatches = await prisma.matchRecord.findMany({
    where: { matchId: { in: matchIds } },
    select: { matchId: true, patch: true },
  });
  const existingMatchIds = new Set(
    existingMatches.map(({ matchId }) => matchId),
  );
  const changedPatches = new Set<string>();
  const existingMatchSamples = existingMatches.flatMap(({ matchId, patch }) => {
    changedPatches.add(patch);
    const samples = matchSamples.get(matchId);
    return samples
      ? [...samples].map((eloBucket) => ({ matchId, eloBucket }))
      : [];
  });
  if (existingMatchSamples.length > 0) {
    await prisma.matchSample.createMany({
      data: existingMatchSamples,
      skipDuplicates: true,
    });
  }

  let matchesStored = 0;
  for (const matchId of matchIds) {
    if (existingMatchIds.has(matchId)) continue;
    const match = await riot.get<MatchList>(
      `${regionRouting}/lol/match/v5/matches/${encodeURIComponent(matchId)}`,
    );
    if (match.info.queueId !== 420) continue;
    const patch = patchFromVersion(match.info.gameVersion);
    if (!patch || match.info.participants.length !== 10) continue;
    changedPatches.add(patch);

    const participants = match.info.participants
      .filter((participant) => participant.puuid && participant.championId > 0)
      .map((participant) => ({
        puuid: participant.puuid,
        championId: participant.championId,
        championKey: participant.championName,
        role: normalizeRole(
          participant.teamPosition,
          participant.individualPosition,
        ),
        won: participant.win,
        kills: participant.kills,
        deaths: participant.deaths,
        assists: participant.assists,
        ...extractBuildFields(participant),
      }));
    const storedParticipants = participants.flatMap((participant) =>
      participant.role
        ? [{ ...participant, role: participant.role, matchId }]
        : [],
    );
    const bans = match.info.teams.flatMap((team) =>
      team.bans
        .filter((ban) => ban.championId > 0)
        .map((ban) => ({ teamId: team.teamId, championId: ban.championId })),
    );
    const samples = matchSamples.get(matchId);
    if (!samples) continue;

    await prisma.$transaction(async (transaction) => {
      await transaction.matchRecord.upsert({
        where: { matchId },
        update: {},
        create: {
          matchId,
          platform: "BR1",
          queueId: match.info.queueId,
          gameVersion: match.info.gameVersion,
          patch,
          startedAt: new Date(match.info.gameStartTimestamp),
          durationSeconds: match.info.gameDuration,
        },
      });
      await transaction.matchParticipant.createMany({
        data: storedParticipants,
        skipDuplicates: true,
      });
      await transaction.matchBan.createMany({
        data: bans.map((ban) => ({ matchId, ...ban })),
        skipDuplicates: true,
      });
      await transaction.matchSample.createMany({
        data: [...samples].map((eloBucket) => ({ matchId, eloBucket })),
        skipDuplicates: true,
      });
    });
    matchesStored += 1;
  }

  // Partidas coletadas antes dos dados de build (teamId 0) são reaproveitadas
  // aqui, com um limite por execução para respeitar a taxa da Riot.
  const backfillLimit = readPositiveInteger("RIOT_BACKFILL_MAX_MATCHES", 150, 1000);
  const legacyMatches = await prisma.matchParticipant.findMany({
    where: {
      matchId: { in: [...existingMatchIds] },
      OR: [
        { teamId: 0 },
        { primaryPerkIds: { isEmpty: true } },
        { secondaryPerkIds: { isEmpty: true } },
        { statPerkIds: { isEmpty: true } },
      ],
    },
    distinct: ["matchId"],
    select: { matchId: true },
    take: backfillLimit,
  });
  let matchesBackfilled = 0;
  for (const { matchId } of legacyMatches) {
    const match = await riot.get<MatchList>(
      `${regionRouting}/lol/match/v5/matches/${encodeURIComponent(matchId)}`,
    );
    await prisma.$transaction(
      match.info.participants
        .filter((participant) => participant.puuid)
        .map((participant) =>
          prisma.matchParticipant.updateMany({
            where: { matchId, puuid: participant.puuid },
            data: extractBuildFields(participant),
          }),
        ),
    );
    matchesBackfilled += 1;
  }

  let insights: ChampionInsightsOptions | undefined;
  try {
    insights = { classify: await getItemClassifier() };
  } catch (error) {
    console.error(
      "Item catalog unavailable; build and matchup statistics were not recomputed.",
      error,
    );
  }
  const statsComputed = await recomputeTierListStats(
    [...changedPatches],
    minimumGames,
    undefined,
    insights,
  );
  const sampledAt = new Date();
  await prisma.$transaction(
    selectedPlayers.map(({ puuid, eloBucket }) =>
      prisma.rankedPlayerSample.upsert({
        where: { puuid },
        create: { puuid, platform: "BR1", eloBucket, lastSampledAt: sampledAt },
        update: { eloBucket, lastSampledAt: sampledAt },
      }),
    ),
  );

  return {
    playersSampled: selectedPlayers.length,
    matchesStored,
    matchesBackfilled,
    statsComputed,
  };
}
