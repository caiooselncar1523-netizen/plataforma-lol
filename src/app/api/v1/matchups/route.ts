import { NextRequest } from "next/server";
import type { EloBucket } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { getChampionCatalog } from "@/server/riot/data-dragon";
import { jsonResponse } from "@/server/http/json-response";
import {
  comparePatchesDescending,
  isChampionKey,
  parseChampionFilters,
} from "@/features/champions/domain/filters";
import { getSampleThresholds } from "@/features/champions/domain/reliability";
import { lookupMatchups } from "@/features/matchup/application/matchup-lookup";
import { summarizeDirectMatchup } from "@/features/matchup/domain/matchup-options";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const maximumPoolSize = 20;

// Confrontos contra um inimigo numa função (RF-CP-05).
// ?inimigo=Zed&funcao=mid[&campeao=Ahri][&pool=Ahri,Syndra][&elo=][&patch=]
export async function GET(request: NextRequest): Promise<Response> {
  const params = request.nextUrl.searchParams;
  const parsed = parseChampionFilters(params);
  if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);
  const filters = parsed.value;
  const eloBucket = filters.eloBucket as EloBucket;

  const enemyKey = params.get("inimigo");
  const championKey = params.get("campeao");
  const poolKeys = (params.get("pool") ?? "")
    .split(",")
    .map((key) => key.trim())
    .filter(Boolean);
  if (!enemyKey || !isChampionKey(enemyKey)) {
    return jsonResponse({ error: "A valid enemy champion is required." }, 400);
  }
  if (!filters.role) {
    return jsonResponse({ error: "A role is required." }, 400);
  }
  if (championKey !== null && !isChampionKey(championKey)) {
    return jsonResponse({ error: "Invalid champion." }, 400);
  }
  if (
    poolKeys.length > maximumPoolSize ||
    !poolKeys.every((key) => isChampionKey(key))
  ) {
    return jsonResponse({ error: "Invalid champion pool." }, 400);
  }
  const role = filters.role;

  try {
    const catalog = await getChampionCatalog();
    const byKey = new Map(
      [...catalog.values()].map((entry) => [entry.championKey.toLowerCase(), entry]),
    );
    const enemy = byKey.get(enemyKey.toLowerCase());
    if (!enemy) return jsonResponse({ error: "Enemy champion not found." }, 404);
    const champion = championKey ? byKey.get(championKey.toLowerCase()) : undefined;
    if (championKey && !champion) {
      return jsonResponse({ error: "Champion not found." }, 404);
    }
    const poolIds = poolKeys.flatMap((key) => {
      const entry = byKey.get(key.toLowerCase());
      return entry ? [entry.championId] : [];
    });

    const thresholds = getSampleThresholds();
    const patchRows = await prisma.championMatchupStat.findMany({
      where: {
        platform: "BR1",
        eloBucket,
        role,
        opponentId: enemy.championId,
      },
      select: { patch: true },
      distinct: ["patch"],
    });
    const availablePatches = patchRows
      .map(({ patch }) => patch)
      .sort(comparePatchesDescending);
    const patch = filters.patch ?? availablePatches[0] ?? null;

    const toChampionDto = (id: number) => {
      const entry = catalog.get(id);
      return entry
        ? {
            id: entry.championId,
            key: entry.championKey,
            name: entry.name,
            difficulty: entry.difficulty,
          }
        : null;
    };
    const enemyDto = toChampionDto(enemy.championId);

    if (!patch) {
      return jsonResponse({
        data: {
          enemy: enemyDto,
          role,
          favorable: [],
          challenging: [],
          limited: [],
          pool: [],
          poolWithoutData: poolIds
            .map(toChampionDto)
            .filter((dto) => dto !== null),
          direct: null,
          minimumGames: thresholds.matchups,
        },
        meta: {
          region: "br",
          patch: null,
          availablePatches,
          elo: filters.elo,
          message:
            "Ainda não há confrontos coletados contra este campeão nesta função.",
        },
      });
    }

    const rows = await prisma.championMatchupStat.findMany({
      where: {
        platform: "BR1",
        patch,
        eloBucket,
        role,
        opponentId: enemy.championId,
      },
      select: { championId: true, games: true, wins: true, computedAt: true },
    });

    const lookup = lookupMatchups({
      rows,
      minimumGames: thresholds.matchups,
      poolIds,
    });
    const withChampion = <T extends { championId: number }>(options: T[]) =>
      options.flatMap((option) => {
        const dto = toChampionDto(option.championId);
        return dto ? [{ ...option, champion: dto }] : [];
      });

    const directRow = champion
      ? rows.find((row) => row.championId === champion.championId)
      : undefined;

    return jsonResponse({
      data: {
        enemy: enemyDto,
        role,
        favorable: withChampion(lookup.ranked.favorable),
        challenging: withChampion(lookup.ranked.challenging),
        limited: withChampion(lookup.ranked.limited),
        pool: withChampion(lookup.pool),
        poolWithoutData: lookup.poolWithoutData
          .map(toChampionDto)
          .filter((dto) => dto !== null),
        direct:
          champion && enemyDto
            ? {
                champion: toChampionDto(champion.championId),
                ...summarizeDirectMatchup(
                  directRow,
                  thresholds.matchups,
                  champion.name,
                  enemy.name,
                ),
              }
            : null,
        minimumGames: thresholds.matchups,
      },
      meta: {
        region: "br",
        patch,
        availablePatches,
        elo: filters.elo,
        generatedAt: rows[0]?.computedAt.toISOString() ?? null,
      },
    });
  } catch (error) {
    console.error("Failed to load matchup statistics.", error);
    return jsonResponse(
      { error: "Matchup data is temporarily unavailable." },
      503,
    );
  }
}
