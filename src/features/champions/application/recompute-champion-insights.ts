import type { EloBucket } from "@prisma/client";
import { prisma } from "@/server/db/client";
import type { AggregationMatch } from "../../tier-list/application/aggregate-champion-stats";
import type { ItemClass } from "../domain/item-classification";
import { aggregateBuildStats, type BuildStatRow } from "./aggregate-builds";
import { aggregateMatchupStats, type MatchupStatRow } from "./aggregate-matchups";

export type ChampionInsightsRepository = {
  replaceInsights(
    patch: string,
    eloBucket: EloBucket,
    builds: readonly BuildStatRow[],
    matchups: readonly MatchupStatRow[],
  ): Promise<void>;
};

export type ChampionInsightsOptions = {
  classify: (itemId: number) => ItemClass;
  repository?: ChampionInsightsRepository;
};

const chunkSize = 1000;

function chunk<T>(values: readonly T[]): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < values.length; index += chunkSize) {
    chunks.push(values.slice(index, index + chunkSize));
  }
  return chunks;
}

export const prismaInsightsRepository: ChampionInsightsRepository = {
  async replaceInsights(patch, eloBucket, builds, matchups) {
    await prisma.$transaction(
      async (transaction) => {
        await transaction.championBuildStat.deleteMany({
          where: { platform: "BR1", patch, eloBucket },
        });
        await transaction.championMatchupStat.deleteMany({
          where: { platform: "BR1", patch, eloBucket },
        });
        const computedAt = new Date();
        for (const rows of chunk(builds)) {
          await transaction.championBuildStat.createMany({
            data: rows.map((row) => ({
              platform: "BR1",
              patch,
              eloBucket,
              championId: row.championId,
              role: row.role,
              kind: row.kind,
              key: row.key,
              payload: row.payload,
              games: row.games,
              wins: row.wins,
              computedAt,
            })),
          });
        }
        for (const rows of chunk(matchups)) {
          await transaction.championMatchupStat.createMany({
            data: rows.map((row) => ({
              platform: "BR1",
              patch,
              eloBucket,
              championId: row.championId,
              role: row.role,
              opponentId: row.opponentId,
              games: row.games,
              wins: row.wins,
              computedAt,
            })),
          });
        }
      },
      { timeout: 60_000 },
    );
  },
};

/** Recalcula builds e confrontos de um coorte (patch + faixa de elo). */
export async function recomputeCohortInsights(
  patch: string,
  eloBucket: EloBucket,
  matches: readonly AggregationMatch[],
  options: ChampionInsightsOptions,
): Promise<{ builds: number; matchups: number }> {
  const builds = aggregateBuildStats(matches, { classify: options.classify });
  const matchups = aggregateMatchupStats(matches);
  await (options.repository ?? prismaInsightsRepository).replaceInsights(
    patch,
    eloBucket,
    builds,
    matchups,
  );
  return { builds: builds.length, matchups: matchups.length };
}
