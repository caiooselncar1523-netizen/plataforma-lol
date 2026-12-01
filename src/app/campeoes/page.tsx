import type { Metadata } from "next";
import ChampionIndexPage from "@/features/champions/ui/champion-index-page";

export const metadata: Metadata = {
  title: "Campeões | Ahriademia",
  description:
    "Estatísticas, builds, runas e confrontos de cada campeão de League of Legends no Brasil.",
};

export default function ChampionsRoute() {
  return <ChampionIndexPage />;
}
