import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import "./insights.css";

export const metadata: Metadata = {
  title: "Ahriademia",
  description: "Sua academia para evoluir no Rift. Tier list, builds e análise da rota brasileira.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
