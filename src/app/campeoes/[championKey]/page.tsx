import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ChampionDetailPage from "@/features/champions/ui/champion-detail-page";
import { isChampionKey } from "@/features/champions/domain/filters";

type ChampionRouteProps = {
  params: Promise<{ championKey: string }>;
};

export async function generateMetadata({ params }: ChampionRouteProps): Promise<Metadata> {
  const { championKey } = await params;
  return {
    title: `${championKey} — builds, runas e confrontos | Ahriademia`,
    description: `Win rate, builds, runas, feitiços e confrontos de ${championKey} no servidor BR, com o tamanho da amostra.`,
  };
}

export default async function ChampionRoute({ params }: ChampionRouteProps) {
  const { championKey } = await params;
  if (!isChampionKey(championKey)) notFound();
  return <ChampionDetailPage championKey={championKey} />;
}
