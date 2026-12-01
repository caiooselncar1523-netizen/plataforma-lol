import type { EloBucket } from "@prisma/client";
import { prisma } from "@/server/db/client";
import type { ChampionRole } from "../../tier-list/domain/champion-entry";
import { comparePatchesDescending } from "../domain/filters";
import {
  buildInsightsFromRows,
  choosePatch,
  chooseRole,
  deriveRoleSummaries,
  type BuildInsightsDto,
} from "./champion-profile";

export type LoadedBuildInsights = {
  patch: string | null;
  role: ChampionRole | null;
  insights: BuildInsightsDto | null;
};

/** Builds agregadas de um campeão para o patch e a função pedidos (ou os mais recentes/jogados). */
export async function loadBuildInsights(input: {
  championId: number;
  eloBucket: EloBucket;
  patch: string | null;
  role: ChampionRole | null;
  minimumGames: number;
}): Promise<LoadedBuildInsights> {
  const { championId, eloBucket, minimumGames } = input;
  const patchRows = await prisma.championBuildStat.findMany({
    where: { platform: "BR1", eloBucket, championId },
    select: { patch: true },
    distinct: ["patch"],
  });
  const patch = choosePatch(
    input.patch,
    patchRows.map(({ patch: value }) => value).sort(comparePatchesDescending),
  );
  if (!patch) return { patch: null, role: input.role, insights: null };

  const rows = await prisma.championBuildStat.findMany({
    where: { platform: "BR1", eloBucket, championId, patch },
  });
  const role = chooseRole(input.role, deriveRoleSummaries([], rows));
  if (!role) return { patch, role: null, insights: null };

  return {
    patch,
    role,
    insights: buildInsightsFromRows(
      rows.filter((row) => row.role === role),
      minimumGames,
    ),
  };
}
