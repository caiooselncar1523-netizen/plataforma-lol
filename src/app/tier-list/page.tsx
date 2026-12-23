import TierListPage from "@/features/tier-list/ui/tier-list-page";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Tier List de campeões — Ahriademia",
  description:
    "Tier list de League of Legends para o servidor BR, com pontuação, win rate, partidas e filtros por função e elo.",
};

export default function TierListRoute() {
  return <TierListPage />;
}
