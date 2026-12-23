import { NextRequest } from "next/server";
import type { EloBucket } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { getChampionCatalog, getChampionDetails } from "@/server/riot/data-dragon";
import { jsonResponse } from "@/server/http/json-response";
import {
  buildInsightsFromRows,
  chooseRole,
  choosePatch,
  deriveRoleSummaries,
  matchupInsightsFromRows,
} from "@/features/champions/application/champion-profile";
import {
  comparePatchesDescending,
  isChampionKey,
  parseChampionFilters,
} from "@/features/champions/domain/filters";
import { getSampleThresholds } from "@/features/champions/domain/reliability";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ championKey: string }> };

const responseCache = new Map<string, { expiresAt: number; body: unknown }>();
const cacheDurationMs = 5 * 60 * 1000;

// Perfil de um campeão: estatísticas, builds, runas, feitiços e confrontos (RF-CP-01 a RF-CP-03).
export async function GET(
  request: NextRequest,
  context: RouteContext,
): Promise<Response> {
  const { championKey } = await context.params;
  if (!isChampionKey(championKey)) {
    return jsonResponse({ error: "Invalid champion." }, 400);
  }
  const parsed = parseChampionFilters(request.nextUrl.searchParams);
  if (!parsed.ok) return jsonResponse({ error: parsed.error }, 400);
  const filters = parsed.value;
  const eloBucket = filters.eloBucket as EloBucket;

  try {
    const catalog = await getChampionCatalog();
    const champion = [...catalog.values()].find(
      (entry) => entry.championKey.toLowerCase() === championKey.toLowerCase(),
    );
    if (!champion) return jsonResponse({ error: "Champion not found." }, 404);

    const cacheKey = [
      champion.championId,
      filters.patch ?? "latest",
      filters.elo,
      filters.role ?? "auto",
    ].join(":");
    const cached = responseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return jsonResponse(cached.body);

    const thresholds = getSampleThresholds();
    const [statRows, buildPatchRows] = await Promise.all([
      prisma.championStat.findMany({
        where: { platform: "BR1", eloBucket, championId: champion.championId },
      }),
      prisma.championBuildStat.findMany({
        where: { platform: "BR1", eloBucket, championId: champion.championId },
        select: { patch: true },
        distinct: ["patch"],
      }),
    ]);

    const availablePatches = [
      ...new Set([
        ...statRows.map(({ patch }) => patch),
        ...buildPatchRows.map(({ patch }) => patch),
      ]),
    ].sort(comparePatchesDescending);
    const patch = choosePatch(filters.patch, availablePatches);

    const championMeta = {
      id: champion.championId,
      key: champion.championKey,
      name: champion.name,
      englishName: champion.englishName,
      difficulty: champion.difficulty,
    };
    const details = await getChampionDetails(champion.championKey);
    const emptyBody = {
      data: {
        champion: championMeta,
        details,
        role: filters.role,
        availableRoles: [],
        stats: null,
        builds: null,
        matchups: null,
        thresholds,
      },
      meta: {
        region: "br",
        patch,
        availablePatches,
        elo: filters.elo,
        message:
          "Ainda não há partidas coletadas suficientes deste campeão neste filtro.",
      },
    };
    if (!patch) return jsonResponse(emptyBody);

    const [buildRows, matchupRows] = await Promise.all([
      prisma.championBuildStat.findMany({
        where: {
          platform: "BR1",
          patch,
          eloBucket,
          championId: champion.championId,
        },
      }),
      prisma.championMatchupStat.findMany({
        where: {
          platform: "BR1",
          patch,
          eloBucket,
          championId: champion.championId,
        },
      }),
    ]);

    const statsInPatch = statRows.filter((row) => row.patch === patch);
    const availableRoles = deriveRoleSummaries(statsInPatch, buildRows);
    const role = chooseRole(filters.role, availableRoles);

    const currentStat = statsInPatch.find((row) => row.role === role);
    const previousPatch = availablePatches[availablePatches.indexOf(patch) + 1];
    const previousStat = previousPatch
      ? statRows.find((row) => row.patch === previousPatch && row.role === role)
      : undefined;

    const body = {
      data: {
        champion: championMeta,
        details,
        role,
        availableRoles,
        stats: currentStat
          ? {
              tier: currentStat.tier,
              score: currentStat.score,
              winRate: currentStat.winRate,
              winRateChange: previousStat
                ? Math.round((currentStat.winRate - previousStat.winRate) * 100) / 100
                : null,
              pickRate: currentStat.pickRate,
              banRate: currentStat.banRate,
              kda: currentStat.kda,
              games: currentStat.games,
              roleRate: currentStat.roleRate,
            }
          : null,
        builds: role
          ? buildInsightsFromRows(
              buildRows.filter((row) => row.role === role),
              thresholds.builds,
            )
          : null,
        matchups: role
          ? matchupInsightsFromRows(
              matchupRows.filter((row) => row.role === role),
              thresholds.matchups,
            )
          : null,
        thresholds,
      },
      meta: {
        region: "br",
        patch,
        availablePatches,
        elo: filters.elo,
        generatedAt: currentStat?.computedAt.toISOString() ?? null,
      },
    };

    responseCache.set(cacheKey, {
      expiresAt: Date.now() + cacheDurationMs,
      body,
    });
    if (responseCache.size > 200) {
      const oldestKey = responseCache.keys().next().value;
      if (oldestKey) responseCache.delete(oldestKey);
    }
    return jsonResponse(body);
  } catch (error) {
    console.error("Failed to load champion statistics.", error);
    return jsonResponse(
      { error: "Champion data is temporarily unavailable." },
      503,
    );
  }
}
