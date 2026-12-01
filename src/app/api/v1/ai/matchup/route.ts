import type { EloBucket } from "@prisma/client";
import { prisma } from "@/server/db/client";
import { getChampionCatalog } from "@/server/riot/data-dragon";
import { generateCoachText, getLlmModel, isLlmConfigured } from "@/server/llm/claude-client";
import { createTtlCache, hashKey } from "@/server/ai/guard";
import { coachJson, enforceAiLimits, readJsonBody } from "@/server/ai/coach-http";
import {
  comparePatchesDescending,
  eloLabels,
  isChampionKey,
  parseChampionFilters,
} from "@/features/champions/domain/filters";
import { getSampleThresholds } from "@/features/champions/domain/reliability";
import { lookupMatchups } from "@/features/matchup/application/matchup-lookup";
import {
  summarizeDirectMatchup,
  type MatchupOption,
} from "@/features/matchup/domain/matchup-options";
import { roleLabels } from "@/features/tier-list/domain/champion-entry";
import {
  buildMatchupBrief,
  fallbackMatchupText,
  type BriefOption,
} from "@/features/coach/domain/matchup-brief";
import {
  explainWithFallback,
  type CoachExplanation,
} from "@/features/coach/application/explain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const maximumPoolSize = 20;
type CachedExplanation = CoachExplanation & { facts: string[]; model?: string };
const cache = createTtlCache<CachedExplanation>({ ttlMs: 6 * 60 * 60 * 1000, maxEntries: 300 });

// Explicação em português de um confronto (RF-CP-05 + camada de IA da seção 9).
// Os números vêm sempre do banco: o corpo da requisição só diz *qual* confronto explicar.
export async function POST(request: Request): Promise<Response> {
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const { enemy, role, champion, pool, elo, patch } = body.value;

  if (typeof enemy !== "string" || !isChampionKey(enemy)) {
    return coachJson({ error: "A valid enemy champion is required." }, 400);
  }
  if (typeof role !== "string") return coachJson({ error: "A role is required." }, 400);
  if (champion !== null && champion !== undefined && (typeof champion !== "string" || !isChampionKey(champion))) {
    return coachJson({ error: "Invalid champion." }, 400);
  }
  const poolKeys = pool === undefined || pool === null ? [] : pool;
  if (
    !Array.isArray(poolKeys) ||
    poolKeys.length > maximumPoolSize ||
    !poolKeys.every((key) => typeof key === "string" && isChampionKey(key))
  ) {
    return coachJson({ error: "Invalid champion pool." }, 400);
  }

  const params = new URLSearchParams({
    regiao: "br",
    funcao: role,
    elo: typeof elo === "string" ? elo : "all",
  });
  if (typeof patch === "string") params.set("patch", patch);
  const parsed = parseChampionFilters(params);
  if (!parsed.ok || !parsed.value.role) {
    return coachJson({ error: parsed.ok ? "A role is required." : parsed.error }, 400);
  }
  const filters = parsed.value;
  const matchupRole = filters.role!;
  const eloBucket = filters.eloBucket as EloBucket;

  try {
    const catalog = await getChampionCatalog();
    const byKey = new Map(
      [...catalog.values()].map((entry) => [entry.championKey.toLowerCase(), entry]),
    );
    const enemyEntry = byKey.get(enemy.toLowerCase());
    if (!enemyEntry) return coachJson({ error: "Enemy champion not found." }, 404);
    const championEntry = typeof champion === "string" ? byKey.get(champion.toLowerCase()) : undefined;
    if (typeof champion === "string" && !championEntry) {
      return coachJson({ error: "Champion not found." }, 404);
    }
    const poolIds = (poolKeys as string[]).flatMap((key) => {
      const entry = byKey.get(key.toLowerCase());
      return entry ? [entry.championId] : [];
    });

    const thresholds = getSampleThresholds();
    const patchRows = await prisma.championMatchupStat.findMany({
      where: { platform: "BR1", eloBucket, role: matchupRole, opponentId: enemyEntry.championId },
      select: { patch: true },
      distinct: ["patch"],
    });
    const resolvedPatch =
      filters.patch ??
      patchRows.map(({ patch: value }) => value).sort(comparePatchesDescending)[0] ??
      null;
    const rows = resolvedPatch
      ? await prisma.championMatchupStat.findMany({
          where: {
            platform: "BR1",
            patch: resolvedPatch,
            eloBucket,
            role: matchupRole,
            opponentId: enemyEntry.championId,
          },
          select: { championId: true, games: true, wins: true },
        })
      : [];

    const lookup = lookupMatchups({ rows, minimumGames: thresholds.matchups, poolIds });
    const toBriefOption = (option: MatchupOption): BriefOption[] => {
      const entry = catalog.get(option.championId);
      return entry
        ? [
            {
              name: entry.name,
              games: option.games,
              winRate: option.winRate,
              advantage: option.advantage,
              reliability: option.reliability,
            },
          ]
        : [];
    };
    const directRow = championEntry
      ? rows.find((row) => row.championId === championEntry.championId)
      : undefined;

    const brief = buildMatchupBrief({
      enemyName: enemyEntry.name,
      roleLabel: roleLabels[matchupRole],
      patch: resolvedPatch,
      eloLabel: eloLabels[filters.elo],
      minimumGames: thresholds.matchups,
      championName: championEntry?.name ?? null,
      direct: championEntry
        ? summarizeDirectMatchup(directRow, thresholds.matchups, championEntry.name, enemyEntry.name)
        : null,
      favorable: lookup.ranked.favorable.flatMap(toBriefOption),
      challenging: lookup.ranked.challenging.flatMap(toBriefOption),
      pool: lookup.pool.flatMap(toBriefOption),
      poolWithoutData: lookup.poolWithoutData.flatMap((id) => {
        const entry = catalog.get(id);
        return entry ? [entry.name] : [];
      }),
      limitedCount: lookup.ranked.limited.length,
    });
    const fallbackText = fallbackMatchupText(brief, enemyEntry.name);

    // Sem dados confiáveis não há o que explicar: não gasta IA.
    if (!brief.hasData) {
      return coachJson({
        data: { text: fallbackText, source: "regras", facts: brief.facts },
        meta: { patch: resolvedPatch },
      });
    }

    const cacheKey = hashKey([
      "matchup",
      enemyEntry.championId,
      matchupRole,
      championEntry?.championId ?? null,
      [...new Set(poolIds)].sort((left, right) => left - right),
      eloBucket,
      resolvedPatch,
      getLlmModel(),
    ]);
    const cached = cache.get(cacheKey);
    if (cached) return coachJson({ data: cached, meta: { patch: resolvedPatch, cached: true } });

    const configured = isLlmConfigured();
    if (configured) {
      const limited = enforceAiLimits(request);
      if (limited) return limited;
    }

    const explanation = await explainWithFallback({
      kind: "matchup",
      facts: brief.facts,
      allowedNumbers: brief.allowedNumbers,
      fallbackText,
      generate: configured ? generateCoachText : null,
    });
    const data: CachedExplanation = {
      ...explanation,
      facts: brief.facts,
      ...(explanation.source === "ia" ? { model: getLlmModel() } : {}),
    };
    // Só guarda respostas da IA: um texto reserva não deve impedir uma nova tentativa.
    if (explanation.source === "ia") cache.set(cacheKey, data);
    return coachJson({ data, meta: { patch: resolvedPatch } });
  } catch (error) {
    console.error("Failed to explain the matchup.", error);
    return coachJson({ error: "The explanation is temporarily unavailable." }, 503);
  }
}
