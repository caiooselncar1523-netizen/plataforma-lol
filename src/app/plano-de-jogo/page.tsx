import type { Metadata } from "next";
import GamePlanPage from "@/features/game-plan/ui/game-plan-page";

export const metadata: Metadata = {
  title: "Plano de jogo pré-partida | Ahriademia",
  description:
    "Monte a composição dos dois times e veja pistas de confrontos por rota antes da partida.",
};

export default function GamePlanRoute() {
  return <GamePlanPage />;
}
