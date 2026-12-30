import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "Plano de jogo pré-partida | Ahriademia",
  description:
    "Monte a composição dos dois times e veja pistas de confrontos por rota antes da partida.",
};

export default function GamePlanRoute() {
  redirect("/matchup/?aba=plano");
}
