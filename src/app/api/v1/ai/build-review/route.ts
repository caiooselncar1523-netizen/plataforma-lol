import type { EloBucket } from "@prisma/client";
import { getStaticCatalog } from "@/server/riot/static-catalog";
import { generateCoachText, getLlmModel, isLlmConfigured } from "@/server/llm/claude-client";
import { createTtlCache, hashKey } from "@/server/ai/guard";
import {
  coachJson,
  enforceAiLimits,
  idArray,
  optionalId,
  readJsonBody,
} from "@/server/ai/coach-http";
import { isChampionKey, parseChampionFilters } from "@/features/champions/domain/filters";
import { getSampleThresholds } from "@/features/champions/domain/reliability";
import { loadBuildInsights } from "@/features/champions/application/load-build-insights";
import { maxItems } from "@/features/builds/domain/build-model";
import { reviewBuild, type NameLookup } from "@/features/coach/domain/build-review";
import { explainWithFallback, type CoachExplanation } from "@/features/coach/application/explain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type CachedReview = CoachExplanation & { facts: string[]; alternatives: unknown[]; model?: string };
const cache = createTtlCache<CachedReview>({ ttlMs: 6 * 60 * 60 * 1000, maxEntries: 300 });

const reviewFallback =
  "Estes são os pontos em que a sua build se parece ou se afasta dos padrões observados. Use como referência para testar variações, sem tratar nada como regra.";

// Compara uma build montada pelo jogador com os padrões do campeão (RF-AN-07 aplicado ao montador).
// As anotações do jogador não são enviadas à IA: só ids de itens, runas e feitiços.
export async function POST(request: Request): Promise<Response> {
  const body = await readJsonBody(request);
  if (!body.ok) return body.response;
  const { champion, role, elo, patch } = body.value;

  if (typeof champion !== "string" || !isChampionKey(champion)) {
    return coachJson({ error: "A valid champion is required." }, 400);
  }
  const itemIds = idArray(body.value.itemIds, maxItems);
  const spellIds = idArray(body.value.spellIds, 2);
  const keystoneId = optionalId(body.value.keystoneId);
  const primaryStyleId = optionalId(body.value.primaryStyleId);
  const secondaryStyleId = optionalId(body.value.secondaryStyleId);
  if (
    !itemIds ||
    !spellIds ||
    keystoneId === undefined ||
    primaryStyleId === undefined ||
    secondaryStyleId === undefined
  ) {
    return coachJson({ error: "Invalid build." }, 400);
  }

  const params = new URLSearchParams({ regiao: "br", elo: typeof elo === "string" ? elo : "all" });
  if (typeof role === "string") params.set("funcao", role);
  if (typeof patch === "string") params.set("patch", patch);
  const parsed = parseChampionFilters(params);
  if (!parsed.ok) return coachJson({ error: parsed.error }, 400);
  const filters = parsed.value;

  try {
    const catalog = await getStaticCatalog();
    const championEntry = catalog.champions.find(
      (entry) => entry.key.toLowerCase() === champion.toLowerCase(),
    );
    if (!championEntry) return coachJson({ error: "Champion not found." }, 404);

    const items = new Map(catalog.items.map((item) => [item.id, item.name]));
    const runes = new Map<number, string>();
    for (const style of catalog.runeStyles) {
      for (const slot of style.slots) for (const rune of slot) runes.set(rune.id, rune.name);
    }
    const styles = new Map(catalog.runeStyles.map((style) => [style.id, style.name]));
    const spells = new Map(catalog.spells.map((spell) => [spell.id, spell.name]));
    const names: NameLookup = {
      item: (id) => items.get(id) ?? `item ${id}`,
      rune: (id) => runes.get(id) ?? `runa ${id}`,
      style: (id) => styles.get(id) ?? `árvore ${id}`,
      spell: (id) => spells.get(id) ?? `feitiço ${id}`,
    };

    const thresholds = getSampleThresholds();
    const loaded = await loadBuildInsights({
      championId: championEntry.id,
      eloBucket: filters.eloBucket as EloBucket,
      patch: filters.patch,
      role: filters.role,
      minimumGames: thresholds.builds,
    });

    const review = reviewBuild({
      build: { itemIds, keystoneId, primaryStyleId, secondaryStyleId, spellIds },
      insights: loaded.insights,
      names,
      minimumGames: thresholds.builds,
    });
    const meta = { patch: loaded.patch, role: loaded.role };
    const factTexts = review.facts.map((fact) => fact.text);
    const alternatives = review.alternatives;

    // Sem amostra confiável não há comparação a explicar: não gasta IA.
    if (review.status !== "ready") {
      return coachJson({
        data: { text: factTexts[0] ?? reviewFallback, source: "regras", facts: factTexts, alternatives },
        meta,
      });
    }

    const promptFacts = [
      `Campeão: ${championEntry.name}.`,
      ...factTexts.map((text) => `- ${text}`),
      ...(alternatives.length > 0
        ? [
            "Alternativas populares de núcleo de itens:",
            ...alternatives.map(
              (alternative) =>
                `- ${alternative.itemNames.join(", ")}`,
            ),
          ]
        : []),
    ];

    const cacheKey = hashKey([
      "build-review",
      championEntry.id,
      loaded.role,
      loaded.patch,
      filters.eloBucket,
      itemIds,
      keystoneId,
      primaryStyleId,
      secondaryStyleId,
      [...spellIds].sort((left, right) => left - right),
      getLlmModel(),
    ]);
    const cached = cache.get(cacheKey);
    if (cached) return coachJson({ data: cached, meta: { ...meta, cached: true } });

    const configured = isLlmConfigured();
    if (configured) {
      const limited = enforceAiLimits(request);
      if (limited) return limited;
    }

    const explanation = await explainWithFallback({
      kind: "build-review",
      facts: promptFacts,
      allowedNumbers: review.allowedNumbers,
      fallbackText: reviewFallback,
      generate: configured ? generateCoachText : null,
    });
    const data: CachedReview = {
      ...explanation,
      facts: factTexts,
      alternatives,
      ...(explanation.source === "ia" ? { model: getLlmModel() } : {}),
    };
    if (explanation.source === "ia") cache.set(cacheKey, data);
    return coachJson({ data, meta });
  } catch (error) {
    console.error("Failed to review the build.", error);
    return coachJson({ error: "The review is temporarily unavailable." }, 503);
  }
}
