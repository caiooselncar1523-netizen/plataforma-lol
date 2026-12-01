"use client";

import { useEffect, useState } from "react";
import {
  roleLabels,
  type ChampionRole,
  type ChampionTier,
} from "@/features/tier-list/domain/champion-entry";
import { SiteFooter, SiteHeader } from "@/features/shared/ui/site-chrome";
import { builderHref } from "@/features/builds/domain/builder-link";
import type {
  BuildInsightsDto,
  CoreBuildDto,
  ItemUsageDto,
  MatchupDto,
  MatchupInsightsDto,
  RoleSummary,
  RunePageDto,
  SpellPairDto,
  UsageDto,
} from "../application/champion-profile";
import { formatGames, formatPercent, formatSignedPoints } from "../domain/format";
import { championIconUrl, championLoadingArtUrl, itemIconUrl, runeIconUrl, spellIconUrl } from "./game-assets";
import {
  GameIcon,
  ReliabilityBadge,
  RoleIcon,
  StatusMessage,
  eloOptions,
  readSearchParams,
  replaceSearchParams,
  roleBySlug,
  roleSlugByRole,
  roleStyle,
} from "./insight-parts";
import { useCatalog, type CatalogIndex } from "./use-catalog";

type ChampionProfileResponse = {
  data: {
    champion: { id: number; key: string; name: string; englishName: string; difficulty: number };
    role: ChampionRole | null;
    availableRoles: RoleSummary[];
    stats: {
      tier: string;
      score: number;
      winRate: number;
      winRateChange: number | null;
      pickRate: number;
      banRate: number;
      kda: number;
      games: number;
      roleRate: number;
    } | null;
    builds: BuildInsightsDto | null;
    matchups: MatchupInsightsDto | null;
    thresholds: { builds: number; matchups: number };
  };
  meta: {
    patch: string | null;
    availablePatches: string[];
    elo: string;
    generatedAt?: string | null;
    message?: string;
  };
};

type LoadStatus = "loading" | "ready" | "error" | "not-found";

const tierColors: Record<string, string> = {
  "S+": "var(--tier-splus)",
  S: "var(--tier-s)",
  A: "var(--tier-a)",
  B: "var(--tier-b)",
  C: "var(--tier-c)",
  D: "var(--tier-d)",
};

function UsageMeta({ usage }: { usage: UsageDto }) {
  return (
    <span className="ins-usage">
      <strong>{formatPercent(usage.winRate)}</strong> vitórias · {formatGames(usage.games)} partidas ·{" "}
      {formatPercent(usage.usageRate)} de uso
      <ReliabilityBadge reliability={usage.reliability} />
    </span>
  );
}

function ItemIcon({ index, itemId, size = 40 }: { index: CatalogIndex | null; itemId: number; size?: number }) {
  const name = index?.itemsById.get(itemId)?.name ?? `Item ${itemId}`;
  return index ? (
    <GameIcon src={itemIconUrl(index.version, itemId)} size={size} title={name} alt={name} />
  ) : (
    <span className="ins-icon" style={{ width: size, height: size }} />
  );
}

function ItemChain({ index, itemIds }: { index: CatalogIndex | null; itemIds: number[] }) {
  return (
    // Conjunto de itens finais, sem ordem: a ordem de compra depende da timeline (T-047/T-042c).
    <ul className="ins-chain" aria-label="Núcleo de itens finais, sem ordem de compra">
      {itemIds.map((itemId, position) => (
        <li key={`${itemId}-${position}`}>
          <ItemIcon index={index} itemId={itemId} />
        </li>
      ))}
    </ul>
  );
}

function RunePageRow({ index, page }: { index: CatalogIndex | null; page: RunePageDto }) {
  const keystone = index?.runesById.get(page.keystoneId);
  const primary = index?.stylesById.get(page.primaryStyleId);
  const secondary = index?.stylesById.get(page.secondaryStyleId);
  return (
    <div className="ins-row-line">
      <div className="ins-rune-set">
        {keystone ? (
          <GameIcon src={runeIconUrl(keystone.icon)} size={44} title={keystone.name} alt={keystone.name} />
        ) : null}
        {primary ? (
          <GameIcon src={runeIconUrl(primary.icon)} size={28} title={primary.name} alt={primary.name} />
        ) : null}
        {secondary ? (
          <GameIcon src={runeIconUrl(secondary.icon)} size={28} title={secondary.name} alt={secondary.name} />
        ) : null}
      </div>
      <div className="ins-row-text">
        <strong>
          {keystone?.name ?? "Pedra-chave"} · {primary?.name ?? "Árvore"} + {secondary?.name ?? "Árvore"}
        </strong>
        <UsageMeta usage={page} />
      </div>
    </div>
  );
}

function SpellPairRow({ index, pair }: { index: CatalogIndex | null; pair: SpellPairDto }) {
  const spells = pair.spellIds.map((id) => index?.spellsById.get(id));
  return (
    <div className="ins-row-line">
      <div className="ins-rune-set">
        {spells.map((spell, position) =>
          index && spell ? (
            <GameIcon
              key={pair.spellIds[position]}
              src={spellIconUrl(index.version, spell.image)}
              size={36}
              title={spell.name}
              alt={spell.name}
            />
          ) : (
            <span key={pair.spellIds[position]} className="ins-icon" style={{ width: 36, height: 36 }} />
          ),
        )}
      </div>
      <div className="ins-row-text">
        <strong>{spells.map((spell) => spell?.name ?? "Feitiço").join(" + ")}</strong>
        <UsageMeta usage={pair} />
      </div>
    </div>
  );
}

function CoreRow({
  index,
  core,
  championKey,
  role,
}: {
  index: CatalogIndex | null;
  core: CoreBuildDto;
  championKey: string;
  role: ChampionRole | null;
}) {
  return (
    <div className={`ins-row-line ${core.reliability === "insufficient" ? "is-muted" : ""}`}>
      <ItemChain index={index} itemIds={core.itemIds} />
      <div className="ins-row-text">
        <UsageMeta usage={core} />
        <a className="ins-link" href={builderHref({ championKey, role, itemIds: core.itemIds })}>
          Abrir no montador
        </a>
      </div>
    </div>
  );
}

function BuildsSection({
  builds,
  thresholds,
  index,
  championKey,
  role,
}: {
  builds: BuildInsightsDto | null;
  thresholds: { builds: number };
  index: CatalogIndex | null;
  championKey: string;
  role: ChampionRole | null;
}) {
  if (!builds || builds.sampleGames === 0) {
    return (
      <section className="ins-card" aria-labelledby="builds-title">
        <h2 id="builds-title">Builds, runas e feitiços</h2>
        <StatusMessage>
          Ainda não há partidas coletadas com dados de build para este campeão, função e filtro.
          Assim que a coleta atingir a amostra mínima, as builds aparecem aqui.
        </StatusMessage>
      </section>
    );
  }

  const insufficient = builds.reliability === "insufficient";
  return (
    <section className="ins-card" aria-labelledby="builds-title">
      <div className="ins-card-head">
        <h2 id="builds-title">Builds, runas e feitiços</h2>
        <p className="ins-sample">
          {formatGames(builds.sampleGames)} partidas na amostra <ReliabilityBadge reliability={builds.reliability} />
        </p>
      </div>
      {insufficient ? (
        <StatusMessage tone="warning">
          Amostra insuficiente: o mínimo é {thresholds.builds} partidas. Os dados abaixo são só uma
          referência e não devem ser tratados como recomendação.
        </StatusMessage>
      ) : (
        <p className="ins-hint">
          Estes são padrões observados em partidas reais, não ordens. Vários caminhos podem funcionar;
          escolha o que combina com seu jogo.
        </p>
      )}

      {builds.boots.length > 0 ? (
        <div className="ins-block">
          <h3>Botas mais usadas</h3>
          {builds.boots.map((boots: ItemUsageDto) => (
            <div className={`ins-row-line ${boots.reliability === "insufficient" ? "is-muted" : ""}`} key={boots.itemId}>
              <ItemIcon index={index} itemId={boots.itemId} />
              <div className="ins-row-text">
                <strong>{index?.itemsById.get(boots.itemId)?.name ?? `Item ${boots.itemId}`}</strong>
                <UsageMeta usage={boots} />
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {builds.coresMostUsed.length > 0 ? (
        <div className="ins-block">
          <h3>Núcleos de itens mais usados</h3>
          {builds.coresMostUsed.map((core) => (
            <CoreRow key={core.itemIds.join("-")} index={index} core={core} championKey={championKey} role={role} />
          ))}
        </div>
      ) : null}

      {builds.coresBestPerforming.length > 0 && !insufficient ? (
        <div className="ins-block">
          <h3>Núcleos com maior win rate observado</h3>
          <p className="ins-hint">
            Só entram núcleos com pelo menos {thresholds.builds} partidas. Win rate alto não garante que
            a build causou a vitória.
          </p>
          {builds.coresBestPerforming.map((core) => (
            <CoreRow key={core.itemIds.join("-")} index={index} core={core} championKey={championKey} role={role} />
          ))}
        </div>
      ) : null}

      {builds.items.length > 0 ? (
        <div className="ins-block">
          <h3>Itens mais comprados</h3>
          <ul className="ins-item-grid">
            {builds.items.map((item) => (
              <li key={item.itemId} className={item.reliability === "insufficient" ? "is-muted" : ""}>
                <ItemIcon index={index} itemId={item.itemId} size={36} />
                <span className="ins-item-name">{index?.itemsById.get(item.itemId)?.name ?? `Item ${item.itemId}`}</span>
                <span className="ins-item-meta">
                  {formatPercent(item.usageRate)} · {formatPercent(item.winRate)} WR
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {builds.runes.length > 0 ? (
        <div className="ins-block">
          <h3>Runas mais usadas</h3>
          {builds.runes.map((page) => (
            <div key={`${page.keystoneId}-${page.primaryStyleId}-${page.secondaryStyleId}`}>
              <RunePageRow index={index} page={page} />
              <a
                className="ins-link ins-link-inline"
                href={builderHref({
                  championKey,
                  role,
                  keystoneId: page.keystoneId,
                  primaryStyleId: page.primaryStyleId,
                  secondaryStyleId: page.secondaryStyleId,
                })}
              >
                Abrir no montador
              </a>
            </div>
          ))}
        </div>
      ) : null}

      {builds.spells.length > 0 ? (
        <div className="ins-block">
          <h3>Feitiços de invocador</h3>
          {builds.spells.map((pair) => (
            <SpellPairRow key={pair.spellIds.join("-")} index={index} pair={pair} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

function MatchupList({
  title,
  hint,
  options,
  index,
  championKey,
  role,
}: {
  title: string;
  hint: string;
  options: MatchupDto[];
  index: CatalogIndex | null;
  championKey: string;
  role: ChampionRole | null;
}) {
  if (options.length === 0) return null;
  return (
    <div className="ins-block">
      <h3>{title}</h3>
      <p className="ins-hint">{hint}</p>
      <ul className="ins-matchup-list">
        {options.map((option) => {
          const opponent = index?.championsById.get(option.opponentId);
          return (
            <li key={option.opponentId}>
              {opponent && index ? (
                <GameIcon src={championIconUrl(index.version, opponent.key)} size={36} />
              ) : (
                <span className="ins-icon" style={{ width: 36, height: 36 }} />
              )}
              <div className="ins-row-text">
                <strong>{opponent?.name ?? `Campeão ${option.opponentId}`}</strong>
                <span className="ins-usage">
                  {formatPercent(option.winRate)} ({formatSignedPoints(option.advantage)}) ·{" "}
                  {formatGames(option.games)} partidas
                  <ReliabilityBadge reliability={option.reliability} />
                </span>
              </div>
              {opponent && role ? (
                <a
                  className="ins-link"
                  href={`/matchup/?inimigo=${opponent.key}&funcao=${roleSlugByRole[role]}&campeao=${championKey}`}
                >
                  Ver confronto
                </a>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export default function ChampionDetailPage({ championKey }: { championKey: string }) {
  const catalog = useCatalog();
  const [role, setRole] = useState<ChampionRole | null>(null);
  const [elo, setElo] = useState("all");
  const [patch, setPatch] = useState<string | null>(null);
  const [status, setStatus] = useState<LoadStatus>("loading");
  const [response, setResponse] = useState<ChampionProfileResponse | null>(null);
  const [ready, setReady] = useState(false);

  // Filtros iniciais vêm da URL, para o link compartilhado abrir igual.
  useEffect(() => {
    const params = readSearchParams();
    const roleParam = params.get("funcao")?.toLowerCase();
    if (roleParam && roleBySlug[roleParam]) setRole(roleBySlug[roleParam]!);
    const eloParam = params.get("elo");
    if (eloParam && eloOptions.some(([value]) => value === eloParam)) setElo(eloParam);
    const patchParam = params.get("patch");
    if (patchParam && /^\d{1,3}\.\d{1,3}$/.test(patchParam)) setPatch(patchParam);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setStatus("loading");

    const query = new URLSearchParams({ regiao: "br", elo });
    if (role) query.set("funcao", roleSlugByRole[role]);
    if (patch) query.set("patch", patch);

    const shared = new URLSearchParams();
    if (role) shared.set("funcao", roleSlugByRole[role]);
    if (elo !== "all") shared.set("elo", elo);
    if (patch) shared.set("patch", patch);
    replaceSearchParams(shared);

    fetch(`/api/v1/champions/${encodeURIComponent(championKey)}?${query.toString()}`, {
      signal: controller.signal,
    })
      .then(async (result) => {
        if (result.status === 404) {
          setStatus("not-found");
          return;
        }
        if (!result.ok) throw new Error(`HTTP ${result.status}`);
        setResponse((await result.json()) as ChampionProfileResponse);
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setStatus("error");
      });
    return () => controller.abort();
  }, [championKey, role, elo, patch, ready]);

  const index = catalog.index;
  const fallbackChampion = index?.championsByKey.get(championKey.toLowerCase());
  const profile = response?.data;
  const champion = profile?.champion ?? (fallbackChampion
    ? { id: fallbackChampion.id, key: fallbackChampion.key, name: fallbackChampion.name, englishName: fallbackChampion.englishName, difficulty: fallbackChampion.difficulty }
    : null);
  const activeRole = profile?.role ?? role;
  const meta = response?.meta;
  const stats = profile?.stats ?? null;

  if (status === "not-found") {
    return (
      <main className="ins-page">
        <SiteHeader active="champions" />
        <div className="ins-shell">
          <StatusMessage tone="error">
            Não encontramos esse campeão. <a className="ins-link" href="/campeoes/">Ver todos os campeões</a>
          </StatusMessage>
          <SiteFooter />
        </div>
      </main>
    );
  }

  return (
    <main className="ins-page">
      <SiteHeader active="champions" />
      <div className="ins-shell">
        <nav className="ins-breadcrumb" aria-label="Navegação">
          <a href="/campeoes/">Campeões</a> <span aria-hidden="true">/</span>{" "}
          <span>{champion?.name ?? championKey}</span>
        </nav>

        <header className="ins-hero">
          <div
            className="ins-hero-art"
            style={{ backgroundImage: `url(${championLoadingArtUrl(champion?.key ?? championKey)})` }}
            aria-hidden="true"
          />
          <div className="ins-hero-body">
            {index && champion ? (
              <GameIcon src={championIconUrl(index.version, champion.key)} size={72} className="ins-hero-icon" />
            ) : null}
            <div>
              <p className="ins-label">PERFIL DO CAMPEÃO · BR{meta?.patch ? ` · PATCH ${meta.patch}` : ""}</p>
              <h1>{champion?.name ?? championKey}</h1>
              {champion && champion.englishName !== champion.name ? (
                <p className="ins-lede">{champion.englishName}</p>
              ) : null}
            </div>
            {stats ? (
              <span className="ins-tier-chip" style={{ borderColor: tierColors[stats.tier], color: tierColors[stats.tier] }}>
                Tier {stats.tier as ChampionTier}
              </span>
            ) : null}
          </div>
        </header>

        <section className="ins-toolbar" aria-label="Filtros do campeão">
          {profile && profile.availableRoles.length > 0 ? (
            <div className="ins-tabs" role="group" aria-label="Função">
              {profile.availableRoles.map((summary) => (
                <button
                  key={summary.role}
                  type="button"
                  className={activeRole === summary.role ? "ins-tab is-active" : "ins-tab"}
                  style={roleStyle(summary.role)}
                  aria-pressed={activeRole === summary.role}
                  onClick={() => setRole(summary.role)}
                >
                  <RoleIcon role={summary.role} />
                  {roleLabels[summary.role]}
                  <small>{formatGames(summary.games)}</small>
                </button>
              ))}
            </div>
          ) : null}
          <label className="ins-select">
            <span className="ins-field-label">Elo</span>
            <select value={elo} onChange={(event) => setElo(event.target.value)}>
              {eloOptions.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="ins-select">
            <span className="ins-field-label">Patch</span>
            <select
              value={patch ?? ""}
              onChange={(event) => setPatch(event.target.value || null)}
              disabled={!meta || meta.availablePatches.length === 0}
            >
              <option value="">Mais recente</option>
              {(meta?.availablePatches ?? []).map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        </section>

        {status === "loading" && !response ? <StatusMessage>Carregando estatísticas…</StatusMessage> : null}
        {status === "error" ? (
          <StatusMessage tone="error">
            Não foi possível carregar os dados deste campeão agora. Tente novamente em instantes.
          </StatusMessage>
        ) : null}

        {response ? (
          <div className={status === "loading" ? "ins-stack is-refreshing" : "ins-stack"} aria-busy={status === "loading"}>
            {meta?.message ? <StatusMessage>{meta.message}</StatusMessage> : null}

            {stats ? (
              <section className="ins-card" aria-labelledby="stats-title">
                <h2 id="stats-title">Estatísticas · {activeRole ? roleLabels[activeRole] : "Todas as funções"}</h2>
                <dl className="ins-stats">
                  <div>
                    <dt>Win rate</dt>
                    <dd>
                      {formatPercent(stats.winRate)}
                      {stats.winRateChange !== null ? (
                        <small className={stats.winRateChange >= 0 ? "is-up" : "is-down"}>
                          {formatSignedPoints(stats.winRateChange)} vs. patch anterior
                        </small>
                      ) : null}
                    </dd>
                  </div>
                  <div>
                    <dt>Pick rate</dt>
                    <dd>{formatPercent(stats.pickRate)}</dd>
                  </div>
                  <div>
                    <dt>Ban rate</dt>
                    <dd>{formatPercent(stats.banRate)}</dd>
                  </div>
                  <div>
                    <dt>KDA</dt>
                    <dd>{stats.kda.toFixed(2).replace(".", ",")}</dd>
                  </div>
                  <div>
                    <dt>Partidas</dt>
                    <dd>{formatGames(stats.games)}</dd>
                  </div>
                  <div>
                    <dt>Na função</dt>
                    <dd>{formatPercent(stats.roleRate)}</dd>
                  </div>
                </dl>
              </section>
            ) : (
              <section className="ins-card" aria-labelledby="stats-title">
                <h2 id="stats-title">Estatísticas</h2>
                <StatusMessage>
                  Esta combinação ainda não atingiu a amostra mínima da tier list, então win rate, pick
                  rate e ban rate não são exibidos para não induzir conclusões.
                </StatusMessage>
              </section>
            )}

            <BuildsSection
              builds={profile?.builds ?? null}
              thresholds={profile?.thresholds ?? { builds: 20 }}
              index={index}
              championKey={champion?.key ?? championKey}
              role={activeRole}
            />

            <section className="ins-card" aria-labelledby="matchups-title">
              <div className="ins-card-head">
                <h2 id="matchups-title">Confrontos na função</h2>
                <a
                  className="ins-link"
                  href={`/matchup/?campeao=${champion?.key ?? championKey}${activeRole ? `&funcao=${roleSlugByRole[activeRole]}` : ""}`}
                >
                  Abrir seletor de confrontos
                </a>
              </div>
              {profile?.matchups &&
              (profile.matchups.favorable.length > 0 || profile.matchups.challenging.length > 0) ? (
                <>
                  <MatchupList
                    title="Costuma ir bem contra"
                    hint="Campeões contra os quais este campeão venceu mais partidas na amostra."
                    options={profile.matchups.favorable}
                    index={index}
                    championKey={champion?.key ?? championKey}
                    role={activeRole}
                  />
                  <MatchupList
                    title="Costuma sofrer contra"
                    hint="Confrontos que pedem mais cuidado. Conhecer o confronto ajuda a se preparar."
                    options={profile.matchups.challenging}
                    index={index}
                    championKey={champion?.key ?? championKey}
                    role={activeRole}
                  />
                  {profile.matchups.limitedCount > 0 ? (
                    <p className="ins-hint">
                      Mais {profile.matchups.limitedCount} confrontos têm menos de{" "}
                      {profile.matchups.minimumGames} partidas e ficam de fora para não induzir conclusões.
                    </p>
                  ) : null}
                </>
              ) : (
                <StatusMessage>
                  Ainda não há confrontos com amostra suficiente para este campeão e função.
                </StatusMessage>
              )}
            </section>

            <p className="ins-footnote">
              {meta?.generatedAt
                ? `Dados da amostra BR atualizados em ${new Date(meta.generatedAt).toLocaleString("pt-BR")}. `
                : ""}
              O elo da partida é o do jogador amostrado, uma aproximação.
            </p>
          </div>
        ) : null}
        <SiteFooter />
      </div>
    </main>
  );
}
