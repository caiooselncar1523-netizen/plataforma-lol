import type { Metadata } from "next";
import BuildsPage from "@/features/builds/ui/builds-page";

export const metadata: Metadata = {
  title: "Minhas builds | Ahriademia",
  description:
    "Monte e salve builds de itens, runas e feitiços para cada campeão.",
};

export default function BuildsRoute() {
  return <BuildsPage />;
}
