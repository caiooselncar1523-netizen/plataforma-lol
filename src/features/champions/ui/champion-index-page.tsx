"use client";

import { useEffect, useMemo, useState } from "react";
import {
  roleLabels,
  type ChampionEntry,
  type ChampionRole,
} from "@/features/tier-list/domain/champion-entry";
import { SiteFooter, SiteHeader } from "@/features/shared/ui/site-chrome";
import { championIconUrl } from "./game-assets";
import {
  GameIcon,
  PageIntro,
  RoleIcon,
  StatusMessage,
  normalizeText,
  roleOrder,
  roleSlugByRole,
  roleStyle,
} from "./insight-parts";
import { useCatalog } from "./use-catalog";

type TierEntryLite = Pick<ChampionEntry, "championId" | "role" | "tier" | "games">;

export default function ChampionIndexPage() {
  const catalog = useCatalog();
  const [search, setSearch] = useState("");
  const [role, setRole] = useState<ChampionRole | "all">("all");
  const [tierEntries, setTierEntries] = useState<TierEntryLite[]>([]);

  // Funções e tiers vêm da tier list oficial; sem dados, a lista continua completa.
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/v1/tier-list?regiao=br&elo=all", { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { data?: TierEntryLite[] } | null) => {
        if (body?.data) setTierEntries(body.data);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const entriesByChampion = useMemo(() => {
    const map = new Map<string, TierEntryLite[]>();
    for (const entry of tierEntries) {
      const key = entry.championId.toLowerCase();
      map.set(key, [...(map.get(key) ?? []), entry]);
    }
    return map;
  }, [tierEntries]);

  const availableRoles = useMemo(
    () => roleOrder.filter((value) => tierEntries.some((entry) => entry.role === value)),
    [tierEntries],
  );

  const champions = useMemo(() => {
    if (!catalog.index) return [];
    const needle = normalizeText(search);
    return catalog.index.catalog.champions.filter((champion) => {
      if (
        needle &&
        !normalizeText(`${champion.name} ${champion.englishName} ${champion.key}`).includes(
          needle,
        )
      ) {
        return false;
      }
      if (role === "all") return true;
      return (entriesByChampion.get(champion.key.toLowerCase()) ?? []).some(
        (entry) => entry.role === role,
      );
    });
  }, [catalog.index, search, role, entriesByChampion]);

  return (
    <main className="ins-page">
      <SiteHeader active="champions" />
      <div className="ins-shell">
        <PageIntro label="CAMPEÕES · BR" title="Perfil dos campeões">
          Estatísticas, builds, runas e confrontos de cada campeão, com o tamanho
          da amostra sempre à vista.
        </PageIntro>

        <section className="ins-toolbar" aria-label="Filtros de campeões">
          <label className="ins-search">
            <span className="ins-field-label">Buscar campeão</span>
            <input
              type="search"
              value={search}
              placeholder="Nome em português ou inglês"
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          {availableRoles.length > 0 ? (
            <div className="ins-tabs" role="group" aria-label="Função">
              <button
                type="button"
                className={role === "all" ? "ins-tab is-active" : "ins-tab"}
                aria-pressed={role === "all"}
                onClick={() => setRole("all")}
              >
                Todas
              </button>
              {availableRoles.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={role === value ? "ins-tab is-active" : "ins-tab"}
                  style={roleStyle(value)}
                  aria-pressed={role === value}
                  onClick={() => setRole(value)}
                >
                  <RoleIcon role={value} />
                  {roleLabels[value]}
                </button>
              ))}
            </div>
          ) : null}
        </section>

        {catalog.status === "loading" ? (
          <StatusMessage>Carregando campeões…</StatusMessage>
        ) : null}
        {catalog.status === "error" ? (
          <StatusMessage tone="error">
            Não foi possível carregar o catálogo de campeões agora. Tente novamente em instantes.
          </StatusMessage>
        ) : null}

        {catalog.index ? (
          <>
            <p className="ins-count" aria-live="polite">
              {champions.length} {champions.length === 1 ? "campeão" : "campeões"}
            </p>
            {champions.length === 0 ? (
              <StatusMessage>Nenhum campeão encontrado com esses filtros.</StatusMessage>
            ) : (
              <ul className="ins-champion-grid">
                {champions.map((champion) => {
                  const entries = entriesByChampion.get(champion.key.toLowerCase()) ?? [];
                  const shown = role === "all" ? entries : entries.filter((e) => e.role === role);
                  const main = [...shown].sort((a, b) => b.games - a.games)[0];
                  const href =
                    role === "all"
                      ? `/campeoes/${champion.key}/`
                      : `/campeoes/${champion.key}/?funcao=${roleSlugByRole[role]}`;
                  return (
                    <li key={champion.key}>
                      <a className="ins-champion-card" href={href}>
                        <GameIcon
                          src={championIconUrl(catalog.index.version, champion.key)}
                          size={56}
                          className="ins-champion-card-icon"
                        />
                        <span className="ins-champion-card-name">{champion.name}</span>
                        <span className="ins-champion-card-meta">
                          {main ? `${roleLabels[main.role]} · Tier ${main.tier}` : "Ver perfil"}
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        ) : null}
        <SiteFooter />
      </div>
    </main>
  );
}
