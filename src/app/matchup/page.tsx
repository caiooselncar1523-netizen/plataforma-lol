import type { Metadata } from "next";
import MatchupPage from "@/features/matchup/ui/matchup-page";

export const metadata: Metadata = {
  title: "Matchup | Ahriademia",
  description:
    "Escolha o campeão inimigo e veja quais campeões costumam ir bem ou sofrer contra ele, com a amostra de partidas.",
};

export default function MatchupRoute() {
  return <MatchupPage />;
}
