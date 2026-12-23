import type { Metadata } from "next";
import { notFound } from "next/navigation";
import TierListPage from "@/features/tier-list/ui/tier-list-page";
import type { ChampionRole } from "@/features/tier-list/domain/champion-entry";

const roleRoutes: Record<string, { role: ChampionRole; label: string }> = {
  top: { role: "TOP", label: "Topo" },
  jungle: { role: "JUNGLE", label: "Selva" },
  mid: { role: "MID", label: "Meio" },
  adc: { role: "ADC", label: "ADC" },
  support: { role: "SUPPORT", label: "Suporte" },
};

type RoleRouteProps = {
  params: Promise<{ role: string }>;
};

export async function generateMetadata({
  params,
}: RoleRouteProps): Promise<Metadata> {
  const { role } = await params;
  const route = roleRoutes[role.toLowerCase()];
  if (!route) return { title: "Tier List — Ahriademia" };
  return {
    title: `Tier List ${route.label} — Ahriademia`,
    description: `Tier list de campeões da rota ${route.label} no servidor BR, com win rate, KDA, partidas e pontuação por patch e elo.`,
  };
}

export default async function TierListRoleRoute({ params }: RoleRouteProps) {
  const { role } = await params;
  const route = roleRoutes[role.toLowerCase()];
  if (!route) notFound();
  return <TierListPage initialRole={route.role} />;
}
