import "dotenv/config";
import { prisma } from "../src/server/db/client";
import { recomputeTierListStats } from "../src/features/tier-list/application/recompute-tier-list";
import type { ChampionInsightsOptions } from "../src/features/champions/application/recompute-champion-insights";
import { getItemClassifier } from "../src/server/riot/static-catalog";

async function main(): Promise<void> {
  const matches = await prisma.matchRecord.findMany({
    where: { platform: "BR1", queueId: 420 },
    select: { patch: true },
    distinct: ["patch"],
  });
  const minimumGames = Number(process.env.RIOT_MIN_CHAMPION_GAMES ?? 50);
  if (!Number.isInteger(minimumGames) || minimumGames < 1) {
    throw new Error("RIOT_MIN_CHAMPION_GAMES must be a positive integer.");
  }
  // Builds e confrontos (T-042a/T-043) são recalculados junto com a tier list.
  // Se o catálogo do Data Dragon estiver fora do ar, só a tier list é recalculada.
  let insights: ChampionInsightsOptions | undefined;
  try {
    insights = { classify: await getItemClassifier() };
  } catch (error) {
    console.error(
      "Item catalog unavailable; build and matchup statistics were not recomputed.",
      error instanceof Error ? error.message : error,
    );
  }
  const statsComputed = await recomputeTierListStats(
    matches.map(({ patch }) => patch),
    minimumGames,
    undefined,
    insights,
  );
  console.info("Tier-list aggregation completed.", {
    patchesProcessed: matches.length,
    statsComputed,
  });
}

main()
  .catch((error: unknown) => {
    console.error(
      "Tier-list aggregation failed.",
      error instanceof Error ? error.message : "Unknown aggregation error.",
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
