import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ChampionDetailPage from "@/features/champions/ui/champion-detail-page";
import { isChampionKey } from "@/features/champions/domain/filters";
import { getChampionCatalog } from "@/server/riot/data-dragon";

type ChampionRouteProps = {
  params: Promise<{ championKey: string }>;
};

export async function generateMetadata({ params }: ChampionRouteProps): Promise<Metadata> {
  const { championKey } = await params;
  let name = championKey;
  try {
    const catalog = await getChampionCatalog();
    name =
      [...catalog.values()].find(
        (entry) => entry.championKey.toLowerCase() === championKey.toLowerCase(),
      )?.name ?? championKey;
  } catch (error) {
    console.error("Could not load champion metadata.", error);
  }
  return {
    title: `${name} — builds, runas e confrontos | Ahriademia`,
    description: `Habilidades, atributos, dicas, win rate, builds, runas, feitiços e confrontos de ${name} no servidor BR.`,
  };
}

export default async function ChampionRoute({ params }: ChampionRouteProps) {
  const { championKey } = await params;
  if (!isChampionKey(championKey)) notFound();
  return <ChampionDetailPage championKey={championKey} />;
}
