"use client";

import { useEffect, useId, useState } from "react";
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
  DetailedRunePageDto,
  ItemUsageDto,
  MatchupDto,
  MatchupInsightsDto,
  RoleSummary,
  RunePageDto,
  SpellPairDto,
  UsageDto,
} from "../application/champion-profile";
import { formatGames, formatPercent, formatSignedPoints } from "../domain/format";
import type { ChampionDetails } from "@/server/riot/data-dragon";
import { championIconUrl, championSplashUrl, itemIconUrl, runeIconUrl, spellIconUrl } from "./game-assets";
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
    details: ChampionDetails | null;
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

const statPerkDetails: Record<number, { name: string; icon: string }> = {
  5001: { name: "Vida adicional", icon: "StatModsHealthPlusIcon.png" },
  5002: { name: "Armadura", icon: "StatModsArmorIcon.png" },
  5003: { name: "Resistência mágica", icon: "StatModsMagicResIcon.png" },
  5005: { name: "Velocidade de ataque", icon: "StatModsAttackSpeedIcon.png" },
  5007: { name: "Aceleração de habilidade", icon: "StatModsCDRScalingIcon.png" },
  5008: { name: "Força adaptativa", icon: "StatModsAdaptiveForceIcon.png" },
  5010: { name: "Velocidade de movimento", icon: "StatModsMovementSpeedIcon.png" },
  5011: { name: "Vida crescente", icon: "StatModsHealthScalingIcon.png" },
  5013: { name: "Tenacidade e resistência a lentidão", icon: "StatModsTenacityIcon.png" },
};

function RuneSelectionIcons({
  index,
  runeIds,
}: {
  index: CatalogIndex | null;
  runeIds: number[];
}) {
  return (
    <ul className="ins-rune-page-picks">
      {runeIds.map((runeId) => {
        const rune = index?.runesById.get(runeId);
        return (
          <li key={runeId}>
            {rune ? (
              <GameIcon src={runeIconUrl(rune.icon)} size={40} title={rune.name} alt={rune.name} />
            ) : (
              <span className="ins-icon" title={`Runa ${runeId}`} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function RunePageDetails({
  index,
  page,
}: {
  index: CatalogIndex | null;
  page: DetailedRunePageDto;
}) {
  const primary = index?.stylesById.get(page.primaryStyleId);
  const secondary = index?.stylesById.get(page.secondaryStyleId);

  return (
    <div className="ins-rune-page">
      <section className="ins-rune-page-tree" aria-label="Runas primárias">
        <h5>
          {primary ? (
            <GameIcon src={runeIconUrl(primary.icon)} size={28} title={primary.name} alt="" />
          ) : null}
          Primária · {primary?.name ?? "Árvore"}
        </h5>
        <RuneSelectionIcons index={index} runeIds={page.primaryPerkIds} />
      </section>
      <section className="ins-rune-page-tree" aria-label="Runas secundárias">
        <h5>
          {secondary ? (
            <GameIcon src={runeIconUrl(secondary.icon)} size={28} title={secondary.name} alt="" />
          ) : null}
          Secundária · {secondary?.name ?? "Árvore"}
        </h5>
        <RuneSelectionIcons index={index} runeIds={page.secondaryPerkIds} />
      </section>
      <section className="ins-rune-page-tree" aria-label="Fragmentos de atributos">
        <h5>Fragmentos de atributos</h5>
        <ul className="ins-rune-shards">
          {page.statPerkIds.map((perkId) => {
            const perk = statPerkDetails[perkId];
            return (
              <li key={perkId} title={perk?.name ?? `Fragmento ${perkId}`}>
                {perk ? (
                  <GameIcon
                    src={runeIconUrl(`perk-images/StatMods/${perk.icon}`)}
                    size={34}
                    title={perk.name}
                    alt={perk.name}
                  />
                ) : (
                  <span className="ins-rune-shard-unknown">{perkId}</span>
                )}
                <span>{perk?.name ?? `Fragmento ${perkId}`}</span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function RunePageRow({
  index,
  page,
  runePages,
}: {
  index: CatalogIndex | null;
  page: RunePageDto;
  runePages: DetailedRunePageDto[];
}) {
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  const matchingPages = runePages
    .filter(
      (candidate) =>
        candidate.keystoneId === page.keystoneId &&
        candidate.primaryStyleId === page.primaryStyleId &&
        candidate.secondaryStyleId === page.secondaryStyleId,
    )
    .slice(0, 3);
  const keystone = index?.runesById.get(page.keystoneId);
  const primary = index?.stylesById.get(page.primaryStyleId);
  const secondary = index?.stylesById.get(page.secondaryStyleId);
  return (
    <div className="ins-rune-row">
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
          <button
            type="button"
            className="ins-expand-button"
            aria-expanded={expanded}
            aria-controls={panelId}
            onClick={() => setExpanded((current) => !current)}
          >
            {expanded ? "Ocultar página de runas" : "Ver página de runas"}
          </button>
        </div>
      </div>
      <div
        id={panelId}
        className={`ins-expand-panel ${expanded ? "is-expanded" : ""}`}
        aria-hidden={!expanded}
        inert={!expanded}
      >
        <div className="ins-expand-panel-inner">
          <div className="ins-expand-panel-content">
            {matchingPages.length > 0 ? (
              <>
                <p className="ins-hint">
                  Páginas completas observadas para esta combinação, ordenadas por frequência.
                </p>
                {matchingPages.map((fullPage) => (
                  <div
                    className="ins-rune-page-option"
                    key={[
                      fullPage.primaryPerkIds.join("-"),
                      fullPage.secondaryPerkIds.join("-"),
                      fullPage.statPerkIds.join("-"),
                    ].join("_")}
                  >
                    <UsageMeta usage={fullPage} />
                    <RunePageDetails index={index} page={fullPage} />
                  </div>
                ))}
              </>
            ) : (
              <p className="ins-muted-text">
                Esta amostra ainda não possui as escolhas individuais de runas menores e fragmentos.
                Elas aparecem após o backfill consultar novas partidas do banco.
              </p>
            )}
          </div>
        </div>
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

function CoreItemOptionGroup({
  title,
  options,
  index,
  championKey,
  role,
  coreItemIds,
}: {
  title: string;
  options: ItemUsageDto[];
  index: CatalogIndex | null;
  championKey: string;
  role: ChampionRole | null;
  coreItemIds: number[];
}) {
  if (options.length === 0) return null;

  return (
    <div className="ins-core-option-group">
      <h5>{title}</h5>
      <ul className="ins-core-option-grid">
        {options.map((item) => {
          const name = index?.itemsById.get(item.itemId)?.name ?? `Item ${item.itemId}`;
          return (
            <li key={item.itemId}>
              <a
                className="ins-core-option"
                href={builderHref({
                  championKey,
                  role,
                  itemIds: [...coreItemIds, item.itemId],
                })}
                aria-label={`Adicionar ${name} ao montador`}
              >
                <ItemIcon index={index} itemId={item.itemId} size={38} />
                <span className="ins-core-option-copy">
                  <strong>{name}</strong>
                  <span>
                    {formatPercent(item.usageRate)} de uso · {formatPercent(item.winRate)} vitórias
                  </span>
                  <ReliabilityBadge reliability={item.reliability} />
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function CoreRow({
  index,
  core,
  championKey,
  role,
  items,
  boots,
}: {
  index: CatalogIndex | null;
  core: CoreBuildDto;
  championKey: string;
  role: ChampionRole | null;
  items: ItemUsageDto[];
  boots: ItemUsageDto[];
}) {
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  const coreItemIds = new Set(core.itemIds);
  const itemOptions = items.filter((item) => !coreItemIds.has(item.itemId)).slice(0, 5);
  const bootOptions = boots.slice(0, 3);

  return (
    <article className={`ins-core-build ${core.reliability === "insufficient" ? "is-muted" : ""}`}>
      <div className="ins-row-line">
        <ItemChain index={index} itemIds={core.itemIds} />
        <div className="ins-row-text">
          <UsageMeta usage={core} />
          <div className="ins-core-actions">
            <a className="ins-link" href={builderHref({ championKey, role, itemIds: core.itemIds })}>
              Abrir no montador
            </a>
            <button
              type="button"
              className="ins-expand-button"
              aria-expanded={expanded}
              aria-controls={panelId}
              onClick={() => setExpanded((current) => !current)}
            >
              {expanded ? "Ocultar opções" : "Ver opções para completar"}
            </button>
          </div>
        </div>
      </div>
      <div
        id={panelId}
        className={`ins-expand-panel ${expanded ? "is-expanded" : ""}`}
        aria-hidden={!expanded}
        inert={!expanded}
      >
        <div className="ins-expand-panel-inner">
          <div className="ins-expand-panel-content">
            <h4>Opções observadas na amostra</h4>
            <p className="ins-hint">
              Estas opções são populares para este campeão e função, mas os dados não confirmam que
              foram usadas junto com este núcleo nem indicam ordem de compra.
            </p>
            <CoreItemOptionGroup
              title="Outros itens finais"
              options={itemOptions}
              index={index}
              championKey={championKey}
              role={role}
              coreItemIds={core.itemIds}
            />
            <CoreItemOptionGroup
              title="Botas mais usadas"
              options={bootOptions}
              index={index}
              championKey={championKey}
              role={role}
              coreItemIds={core.itemIds}
            />
            {bootOptions.length === 0 ? (
              <p className="ins-muted-text">
                Nenhuma bota foi identificada nesta amostra para os filtros selecionados.
              </p>
            ) : null}
            {itemOptions.length === 0 && bootOptions.length === 0 ? (
              <p className="ins-muted-text">Ainda não há outras opções de itens nesta amostra.</p>
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
}

function ChampionAboutSection({
  details,
  championName,
  index,
}: {
  details: ChampionDetails | null;
  championName: string;
  index: CatalogIndex | null;
}) {
  if (!details) {
    return (
      <section className="ins-card" id="sobre" aria-labelledby="about-title">
        <h2 id="about-title">Sobre o campeão</h2>
        <StatusMessage>
          Os dados oficiais de habilidades e atributos de {championName} não estão disponíveis agora.
        </StatusMessage>
      </section>
    );
  }

  const abilityList = [
    { slot: "P", ability: details.passive },
    ...details.spells.map((ability, index) => ({
      slot: ["Q", "W", "E", "R"][index] ?? "?",
      ability,
    })),
  ];
  const formatStat = (value: number, perLevel: number) =>
    perLevel
      ? `${value.toFixed(0)} (+${perLevel.toFixed(1)} por nível)`
      : value.toFixed(0);

  return (
    <section className="ins-card" id="sobre" aria-labelledby="about-title">
      <div className="ins-card-head">
        <h2 id="about-title">Sobre o campeão</h2>
        {details.tags.length > 0 ? (
          <span className="ins-sample">{details.tags.join(" · ")}</span>
        ) : null}
      </div>
      {details.blurb ? <p className="ins-lede">{details.blurb}</p> : null}

      <div className="ins-block">
        <h3>Habilidades</h3>
        <div className="ins-abilities">
          {abilityList.map(({ slot, ability }) => (
            <article className="ins-ability" key={`${slot}-${ability.name}`}>
              {index && ability.image ? (
                <GameIcon
                  src={slot === "P"
                    ? `https://ddragon.leagueoflegends.com/cdn/${index.version}/img/passive/${encodeURIComponent(ability.image)}`
                    : spellIconUrl(index.version, ability.image)}
                  size={48}
                  title={ability.name}
                  alt={ability.name}
                />
              ) : (
                <span className="ins-icon" style={{ width: 48, height: 48 }} />
              )}
              <div className="ins-ability-copy">
                <strong><span>{slot}</span> {ability.name}</strong>
                {ability.description ? <p>{ability.description}</p> : null}
                {ability.cooldown.length > 0 || ability.cost.length > 0 || ability.range.length > 0 ? (
                  <dl className="ins-ability-meta">
                    {ability.cooldown.length > 0 ? (
                      <div><dt>Recarga</dt><dd>{ability.cooldown.join(" / ")} s</dd></div>
                    ) : null}
                    {ability.cost.length > 0 ? (
                      <div><dt>Custo</dt><dd>{ability.cost.join(" / ")}</dd></div>
                    ) : null}
                    {ability.range.length > 0 ? (
                      <div><dt>Alcance</dt><dd>{ability.range.join(" / ")}</dd></div>
                    ) : null}
                  </dl>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      </div>

      <div className="ins-block">
        <h3>Atributos base</h3>
        <dl className="ins-base-stats">
          <div><dt>Vida</dt><dd>{formatStat(details.stats.hp, details.stats.hpPerLevel)}</dd></div>
          <div><dt>Mana / recurso</dt><dd>{formatStat(details.stats.mp, details.stats.mpPerLevel)} · {details.partype}</dd></div>
          <div><dt>Armadura</dt><dd>{formatStat(details.stats.armor, details.stats.armorPerLevel)}</dd></div>
          <div><dt>Resistência mágica</dt><dd>{formatStat(details.stats.spellBlock, details.stats.spellBlockPerLevel)}</dd></div>
          <div><dt>Dano de ataque</dt><dd>{formatStat(details.stats.attackDamage, details.stats.attackDamagePerLevel)}</dd></div>
          <div><dt>Alcance</dt><dd>{details.stats.attackRange} · {details.stats.moveSpeed} deslocamento</dd></div>
        </dl>
      </div>

      {(details.allyTips.length > 0 || details.enemyTips.length > 0) ? (
        <div className="ins-block">
          <h3>Dicas oficiais</h3>
          <div className="ins-tips-grid">
            {details.allyTips.length > 0 ? (
              <div>
                <h4>Jogando com {championName}</h4>
                <ul>{details.allyTips.map((tip) => <li key={tip}>{tip}</li>)}</ul>
              </div>
            ) : null}
            {details.enemyTips.length > 0 ? (
              <div>
                <h4>Jogando contra {championName}</h4>
                <ul>{details.enemyTips.map((tip) => <li key={tip}>{tip}</li>)}</ul>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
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

      <div className="ins-block">
        <h3>Botas mais usadas</h3>
        {builds.boots.length > 0 ? (
          builds.boots.map((boots: ItemUsageDto) => (
            <div className={`ins-row-line ${boots.reliability === "insufficient" ? "is-muted" : ""}`} key={boots.itemId}>
              <ItemIcon index={index} itemId={boots.itemId} />
              <div className="ins-row-text">
                <strong>{index?.itemsById.get(boots.itemId)?.name ?? `Item ${boots.itemId}`}</strong>
                <UsageMeta usage={boots} />
              </div>
            </div>
          ))
        ) : (
          <p className="ins-muted-text">
            Nenhuma bota foi identificada nesta amostra para os filtros selecionados.
          </p>
        )}
      </div>

      {builds.coresMostUsed.length > 0 ? (
        <div className="ins-block">
          <h3>Núcleos de itens mais usados</h3>
          {builds.coresMostUsed.map((core) => (
            <CoreRow
              key={core.itemIds.join("-")}
              index={index}
              core={core}
              championKey={championKey}
              role={role}
              items={builds.items}
              boots={builds.boots}
            />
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
            <CoreRow
              key={core.itemIds.join("-")}
              index={index}
              core={core}
              championKey={championKey}
              role={role}
              items={builds.items}
              boots={builds.boots}
            />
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
              <RunePageRow index={index} page={page} runePages={builds.runePages} />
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
  const championDetails = profile?.details ?? null;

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
            style={{ backgroundImage: `url(${championSplashUrl(champion?.key ?? championKey)})` }}
            aria-hidden="true"
          />
          <div className="ins-hero-fade" aria-hidden="true" />
          <div className="ins-hero-body">
            <div className="ins-hero-copy">
              <p className="ins-label">PERFIL DO CAMPEÃO · BR{meta?.patch ? ` · PATCH ${meta.patch}` : ""}</p>
              <h1>{champion?.name ?? championKey}</h1>
              {champion && champion.englishName !== champion.name ? (
                <p className="ins-lede">{champion.englishName}</p>
              ) : null}
              {champion ? (
                <p className="ins-difficulty">
                  Dificuldade <strong>{champion.difficulty}/10</strong>
                </p>
              ) : null}
            </div>
            {stats ? (
              <div className="ins-hero-metrics" aria-label="Resumo da tier list">
                <span className="ins-tier-chip" style={{ borderColor: tierColors[stats.tier], color: tierColors[stats.tier] }}>
                  Tier {stats.tier as ChampionTier}
                </span>
                <span className="ins-score-chip">
                  <strong>{stats.score.toFixed(1).replace(".", ",")}</strong>
                  <small>pontuação</small>
                </span>
              </div>
            ) : null}
          </div>
        </header>

        <nav className="ins-section-nav" aria-label="Seções da página do campeão">
          <a href="#sobre">Sobre</a>
          <a href="#builds-title">Builds e runas</a>
          <a href="#matchups-title">Confrontos</a>
        </nav>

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

            <ChampionAboutSection
              details={championDetails}
              championName={champion?.name ?? championKey}
              index={index}
            />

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
