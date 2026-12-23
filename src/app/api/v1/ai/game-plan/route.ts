import type { EloBucket } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { getChampionCatalog } from "@/server/riot/data-dragon";
import { coachJson, enforceAiLimits, readJsonBody } from "@/server/ai/coach-http";
import { createTtlCache, hashKey } from "@/server/ai/guard";
import { generateCoachText, getLlmModel, isLlmConfigured } from "@/server/llm/claude-client";
import {
  comparePatchesDescending,
  parseChampionFilters,
  type EloSlug,
} from "@/features/champions/domain/filters";
import { getSampleThresholds } from "@/features/champions/domain/reliability";
import {
  explainWithFallback,
  type CoachExplanation,
} from "@/features/coach/application/explain";
import { buildGamePlan } from "@/features/game-plan/application/build-game-plan";
import { validateGamePlanRequest } from "@/features/game-plan/domain/validate-request";
import type { ChampionRole } from "@/features/tier-list/domain/champion-entry";
import type { TeamMember } from "@/features/game-plan/domain/team-profile";
import type { MatchupRow } from "@/features/matchup/domain/matchup-options";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type GamePlanResponseData = CoachExplanation & {
  facts: string[];
  model?: string;
  composition: unknown;
  lanes: unknown;
  options: unknown;
};

const cache = createTtlCache<GamePlanResponseData>({
  ttlMs: 6 * 60 * 60 * 1000,
  maxEntries: 300,
});

const roles: ChampionRole[] = ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"];
export async function POST(request: Request): Promise<Response> {
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;

  const validated = validateGamePlanRequest(body.value);
  if (!validated.ok) return coachJson({ error: validated.error }, 400);
  const input = validated.value;

  const elo = input.elo;
  const params = new URLSearchParams({
    regiao: "br",
    elo,
  });
  if (input.patch) params.set("patch", input.patch);
  const parsed = parseChampionFilters(params);
  if (!parsed.ok) return coachJson({ error: parsed.error }, 400);

  const eloBucket = parsed.value.eloBucket as EloBucket;
  const eloSlug = parsed.value.elo as EloSlug;

  try {
    const catalog = await getChampionCatalog();
    const byKey = new Map(
      [...catalog.values()].map((entry) => [entry.championKey.toLowerCase(), entry]),
    );

    const allyMembers = {} as Record<ChampionRole, TeamMember>;
    const enemyMembers = {} as Record<ChampionRole, TeamMember>;
    const lanePairs: Array<{ role: ChampionRole; allyId: number; enemyId: number }> = [];

    for (const role of roles) {
      const allyEntry = byKey.get(input.ally[role].toLowerCase());
      const enemyEntry = byKey.get(input.enemy[role].toLowerCase());
      if (!allyEntry) return coachJson({ error: "An ally champion was not found." }, 404);
      if (!enemyEntry) return coachJson({ error: "An enemy champion was not found." }, 404);

      allyMembers[role] = {
        name: allyEntry.name,
        tags: allyEntry.tags,
        attack: allyEntry.attack,
        defense: allyEntry.defense,
        magic: allyEntry.magic,
        difficulty: allyEntry.difficulty,
      };
      enemyMembers[role] = {
        name: enemyEntry.name,
        tags: enemyEntry.tags,
        attack: enemyEntry.attack,
        defense: enemyEntry.defense,
        magic: enemyEntry.magic,
        difficulty: enemyEntry.difficulty,
      };
      lanePairs.push({ role, allyId: allyEntry.championId, enemyId: enemyEntry.championId });
    }

    const patchRows = await prisma.championMatchupStat.findMany({
      where: {
        platform: "BR1",
        eloBucket,
        OR: lanePairs.map(({ role, allyId, enemyId }) => ({
          role,
          championId: allyId,
          opponentId: enemyId,
        })),
      },
      select: { patch: true },
      distinct: ["patch"],
    });
    const resolvedPatch =
      parsed.value.patch ??
      patchRows.map(({ patch }) => patch).sort(comparePatchesDescending)[0] ??
      null;

    const thresholds = getSampleThresholds();
    const rows = resolvedPatch
      ? await prisma.championMatchupStat.findMany({
          where: {
            platform: "BR1",
            patch: resolvedPatch,
            eloBucket,
            OR: lanePairs.map(({ role, allyId, enemyId }) => ({
              role,
              championId: allyId,
              opponentId: enemyId,
            })),
          },
          select: { role: true, championId: true, opponentId: true, games: true, wins: true },
        })
      : [];

    const laneRows = new Map<ChampionRole, MatchupRow | undefined>(
      roles.map((role) => [role, undefined] as const),
    );
    for (const row of rows) {
      laneRows.set(row.role, { championId: row.championId, games: row.games, wins: row.wins });
    }

    const plan = buildGamePlan({
      playerRole: input.role,
      allyMembers,
      enemyMembers,
      laneRows,
      patch: resolvedPatch,
      elo: eloSlug,
      minimumGames: thresholds.matchups,
    });

    const dataWithoutText: Omit<GamePlanResponseData, "text" | "source" | "fallbackReason"> = {
      facts: plan.brief.facts,
      composition: plan.composition,
      lanes: plan.lanes,
      options: plan.options,
    };

    if (!plan.brief.hasData) {
      return coachJson({
        data: {
          ...dataWithoutText,
          text: plan.fallbackText,
          source: "regras",
        },
        meta: { patch: resolvedPatch },
      });
    }

    const ids = lanePairs.map(({ allyId, enemyId }) => [allyId, enemyId]).flat();
    const cacheKey = hashKey([
      "game-plan",
      input.role,
      ids,
      eloBucket,
      resolvedPatch,
      getLlmModel(),
    ]);
    const cached = cache.get(cacheKey);
    if (cached) {
      return coachJson({
        data: cached,
        meta: { patch: resolvedPatch, cached: true },
      });
    }

    const configured = isLlmConfigured();
    if (configured) {
      const limited = enforceAiLimits(request);
      if (limited) return limited;
    }

    const explanation = await explainWithFallback({
      kind: "game-plan",
      facts: plan.brief.facts,
      allowedNumbers: plan.brief.allowedNumbers,
      fallbackText: plan.fallbackText,
      generate: configured ? generateCoachText : null,
      strictFigures: true,
    });
    const data: GamePlanResponseData = {
      ...dataWithoutText,
      ...explanation,
      ...(explanation.source === "ia" ? { model: getLlmModel() } : {}),
    };
    if (explanation.source === "ia") cache.set(cacheKey, data);

    return coachJson({
      data,
      meta: { patch: resolvedPatch },
    });
  } catch (error) {
    console.error("Failed to build the game plan.", error);
    return coachJson({ error: "The game plan is temporarily unavailable." }, 503);
  }
}
