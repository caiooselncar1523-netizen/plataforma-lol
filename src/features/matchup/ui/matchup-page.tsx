"use client";

import { useEffect, useMemo, useState } from "react";
import {
  roleLabels,
  type ChampionRole,
} from "@/features/tier-list/domain/champion-entry";
import { SiteFooter, SiteHeader } from "@/features/shared/ui/site-chrome";
import { championIconUrl } from "@/features/champions/ui/game-assets";
import {
  ChampionPicker,
  GameIcon,
  PageIntro,
  ReliabilityBadge,
  RoleIcon,
  StatusMessage,
  eloOptions,
  readSearchParams,
  replaceSearchParams,
  roleBySlug,
  roleOrder,
  roleSlugByRole,
  roleStyle,
} from "@/features/champions/ui/insight-parts";
import { useCatalog, type CatalogIndex } from "@/features/champions/ui/use-catalog";
import { formatGames, formatPercent, formatSignedPoints } from "@/features/champions/domain/format";
import CoachPanel from "@/features/coach/ui/coach-panel";
import {
  describeOption,
  type DirectMatchup,
  type MatchupOption,
} from "../domain/matchup-options";
import { loadPool, maxPoolSize, savePool, togglePoolChampion } from "../domain/champion-pool";
import GamePlanPage from "@/features/game-plan/ui/game-plan-page";

type ChampionDto = { id: number; key: string; name: string; difficulty: number };
type OptionDto = MatchupOption & { champion: ChampionDto };

type MatchupResponse = {
  data: {
    enemy: ChampionDto | null;
    role: ChampionRole;
    favorable: OptionDto[];
    challenging: OptionDto[];
    limited: OptionDto[];
    pool: OptionDto[];
    poolWithoutData: ChampionDto[];
    direct: (DirectMatchup & { champion: ChampionDto | null }) | null;
    minimumGames: number;
  };
  meta: {
    patch: string | null;
    availablePatches: string[];
    elo: string;
    generatedAt?: string | null;
    message?: string;
  };
};

type LoadStatus = "idle" | "loading" | "ready" | "error";

function OptionRow({
  option,
  enemyName,
  index,
  highlight = false,
}: {
  option: OptionDto;
  enemyName: string;
  index: CatalogIndex | null;
  highlight?: boolean;
}) {
  return (
    <li className={`ins-matchup-row ${highlight ? "is-highlight" : ""} ${option.reliability === "insufficient" ? "is-muted" : ""}`}>
      {index ? (
        <GameIcon src={championIconUrl(index.version, option.champion.key)} size={44} />
      ) : (
        <span className="ins-icon" style={{ width: 44, height: 44 }} />
      )}
      <div className="ins-row-text">
        <div className="ins-row-title">
          <a className="ins-link" href={`/campeoes/${option.champion.key}/`}>
            {option.champion.name}
          </a>
          <strong className={option.advantage >= 0 ? "is-up" : "is-down"}>
            {formatPercent(option.winRate)}
          </strong>
          <span className="ins-muted-text">
            {formatSignedPoints(option.advantage)} · {formatGames(option.games)} partidas
          </span>
          <ReliabilityBadge reliability={option.reliability} />
        </div>
        <p className="ins-explain">{describeOption(option, option.champion.name, enemyName)}</p>
      </div>
    </li>
  );
}

export default function MatchupPage() {
  const catalog = useCatalog();
  const index = catalog.index;

  const [mode, setMode] = useState<"matchup" | "game-plan">("matchup");
  const [role, setRole] = useState<ChampionRole>("MID");
  const [enemyKey, setEnemyKey] = useState<string | null>(null);
  const [championKey, setChampionKey] = useState<string | null>(null);
  const [elo, setElo] = useState("all");
  const [patch, setPatch] = useState<string | null>(null);
  const [pool, setPool] = useState<string[]>([]);
  const [poolMessage, setPoolMessage] = useState("");
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<LoadStatus>("idle");
  const [response, setResponse] = useState<MatchupResponse | null>(null);

  useEffect(() => {
    const params = readSearchParams();
    if (params.get("aba") === "plano") setMode("game-plan");
    const roleParam = params.get("funcao")?.toLowerCase();
    if (roleParam && roleBySlug[roleParam]) setRole(roleBySlug[roleParam]!);
    const enemy = params.get("inimigo");
    if (enemy && /^[A-Za-z0-9]{2,30}$/.test(enemy)) setEnemyKey(enemy);
    const own = params.get("campeao");
    if (own && /^[A-Za-z0-9]{2,30}$/.test(own)) setChampionKey(own);
    const eloParam = params.get("elo");
    if (eloParam && eloOptions.some(([value]) => value === eloParam)) setElo(eloParam);
    const patchParam = params.get("patch");
    if (patchParam && /^\d{1,3}\.\d{1,3}$/.test(patchParam)) setPatch(patchParam);
    setPool(loadPool());
    setReady(true);
  }, []);

  const poolKey = pool.join(",");

  useEffect(() => {
    if (!ready) return;

    const shared = new URLSearchParams();
    if (mode === "game-plan") shared.set("aba", "plano");
    shared.set("funcao", roleSlugByRole[role]);
    if (enemyKey) shared.set("inimigo", enemyKey);
    if (championKey) shared.set("campeao", championKey);
    if (elo !== "all") shared.set("elo", elo);
    if (patch) shared.set("patch", patch);
    replaceSearchParams(shared);

    if (mode === "game-plan") {
      setStatus("idle");
      return;
    }

    if (!enemyKey) {
      setStatus("idle");
      setResponse(null);
      return;
    }

    const controller = new AbortController();
    setStatus("loading");
    const query = new URLSearchParams({ regiao: "br", inimigo: enemyKey, funcao: roleSlugByRole[role], elo });
    if (championKey) query.set("campeao", championKey);
    if (poolKey) query.set("pool", poolKey);
    if (patch) query.set("patch", patch);

    fetch(`/api/v1/matchups?${query.toString()}`, { signal: controller.signal })
      .then(async (result) => {
        if (!result.ok) throw new Error(`HTTP ${result.status}`);
        setResponse((await result.json()) as MatchupResponse);
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setStatus("error");
      });
    return () => controller.abort();
  }, [ready, mode, role, enemyKey, championKey, elo, patch, poolKey]);

  const changeMode = (nextMode: "matchup" | "game-plan") => {
    setMode(nextMode);
  };

  const updatePool = (next: string[]) => {
    setPool(next);
    setPoolMessage(
      savePool(next)
        ? ""
        : "Seu navegador não permitiu salvar o pool. Ele vale só nesta visita.",
    );
  };

  const addToPool = (key: string) => {
    if (!pool.includes(key) && pool.length >= maxPoolSize) {
      setPoolMessage(`O pool aceita até ${maxPoolSize} campeões.`);
      return;
    }
    if (pool.includes(key)) return;
    updatePool(togglePoolChampion(pool, key));
  };

  const data = response?.data;
  const enemyName = data?.enemy?.name ?? (enemyKey ? index?.championsByKey.get(enemyKey.toLowerCase())?.name : undefined) ?? "o inimigo";
  const hasAnyData = data
    ? data.favorable.length + data.challenging.length + data.limited.length + data.pool.length > 0
    : false;
  const poolNames = useMemo(
    () =>
      pool.map((key) => ({ key, name: index?.championsByKey.get(key.toLowerCase())?.name ?? key })),
    [pool, index],
  );

  return (
    <main className="ins-page">
      <SiteHeader active="matchup" />
      <div className="ins-shell">
        <nav className="ins-section-nav ins-matchup-modes" aria-label="Ferramentas de Matchup">
          <button
            type="button"
            className={mode === "matchup" ? "is-active" : ""}
            aria-pressed={mode === "matchup"}
            onClick={() => changeMode("matchup")}
          >
            Confrontos
          </button>
          <button
            type="button"
            className={mode === "game-plan" ? "is-active" : ""}
            aria-pressed={mode === "game-plan"}
            onClick={() => changeMode("game-plan")}
          >
            Plano de jogo
          </button>
        </nav>

        {mode === "matchup" ? (
          <>
            <PageIntro label="MATCHUP · BR" title="Escolha seu campeão pelo confronto">
              Informe o campeão inimigo e a função. Mostramos quem costuma ir bem ou sofrer contra ele, com
              o número de partidas por trás de cada resultado. São pistas para você decidir, não ordens.
            </PageIntro>

        <section className="ins-card ins-controls" aria-label="Seleção do confronto">
          <div className="ins-tabs" role="group" aria-label="Função">
            {roleOrder.map((value) => (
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
          <div className="ins-control-grid">
            <ChampionPicker
              label="Campeão inimigo"
              index={index}
              value={enemyKey}
              onChange={setEnemyKey}
              placeholder="Quem você vai enfrentar?"
            />
            <ChampionPicker
              label="Meu campeão (opcional)"
              index={index}
              value={championKey}
              onChange={setChampionKey}
              placeholder="Ver um confronto direto"
            />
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
                disabled={!response || response.meta.availablePatches.length === 0}
              >
                <option value="">Mais recente</option>
                {(response?.meta.availablePatches ?? []).map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>

        <section className="ins-card" aria-labelledby="pool-title">
          <div className="ins-card-head">
            <h2 id="pool-title">Meu pool de campeões</h2>
            <p className="ins-hint">Fica salvo neste navegador e destaca seus campeões nos resultados.</p>
          </div>
          <div className="ins-pool">
            {poolNames.length === 0 ? (
              <p className="ins-muted-text">Adicione os campeões que você domina ou quer treinar.</p>
            ) : (
              <ul className="ins-chip-list">
                {poolNames.map(({ key, name }) => (
                  <li key={key} className="ins-chip">
                    {index ? <GameIcon src={championIconUrl(index.version, key)} size={22} /> : null}
                    <span>{name}</span>
                    <button
                      type="button"
                      aria-label={`Remover ${name} do pool`}
                      onClick={() => updatePool(togglePoolChampion(pool, key))}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="ins-pool-add">
              <ChampionPicker
                label="Adicionar ao pool"
                index={index}
                value={null}
                onChange={(key) => key && addToPool(key)}
                placeholder="Buscar campeão"
              />
            </div>
          </div>
          {poolMessage ? <StatusMessage tone="warning">{poolMessage}</StatusMessage> : null}
        </section>

        {catalog.status === "error" ? (
          <StatusMessage tone="error">
            Não foi possível carregar o catálogo de campeões agora. Atualize a página em instantes.
          </StatusMessage>
        ) : null}

        {!enemyKey ? (
          <StatusMessage>Escolha o campeão inimigo para ver os confrontos.</StatusMessage>
        ) : null}
        {status === "loading" && !response ? <StatusMessage>Buscando confrontos…</StatusMessage> : null}
        {status === "error" ? (
          <StatusMessage tone="error">
            Não foi possível carregar os confrontos agora. Tente novamente em instantes.
          </StatusMessage>
        ) : null}

        {enemyKey && data ? (
          <div className={status === "loading" ? "ins-stack is-refreshing" : "ins-stack"} aria-busy={status === "loading"}>
            <h2 className="ins-section-title">
              {roleLabels[data.role]} contra {enemyName}
              {response?.meta.patch ? <small> · patch {response.meta.patch}</small> : null}
            </h2>
            {response?.meta.message ? <StatusMessage>{response.meta.message}</StatusMessage> : null}

            {data.direct ? (
              <section className="ins-card" aria-labelledby="direct-title">
                <h3 id="direct-title">
                  {data.direct.champion?.name ?? "Seu campeão"} contra {enemyName}
                </h3>
                <p className="ins-explain">{data.direct.message}</p>
                {data.direct.winRate !== null && data.direct.status !== "insufficient" ? (
                  <p className="ins-usage">
                    <strong>{formatPercent(data.direct.winRate)}</strong> de vitórias ·{" "}
                    {formatGames(data.direct.games)} partidas
                  </p>
                ) : null}
              </section>
            ) : null}

            {data.pool.length > 0 || data.poolWithoutData.length > 0 ? (
              <section className="ins-card" aria-labelledby="pool-results-title">
                <h3 id="pool-results-title">Do seu pool contra {enemyName}</h3>
                {data.pool.length > 0 ? (
                  <ul className="ins-matchup-rows">
                    {data.pool.map((option) => (
                      <OptionRow key={option.championId} option={option} enemyName={enemyName} index={index} highlight />
                    ))}
                  </ul>
                ) : null}
                {data.poolWithoutData.length > 0 ? (
                  <p className="ins-hint">
                    Sem partidas registradas contra {enemyName}:{" "}
                    {data.poolWithoutData.map((champion) => champion.name).join(", ")}.
                  </p>
                ) : null}
              </section>
            ) : null}

            {data.favorable.length > 0 ? (
              <section className="ins-card" aria-labelledby="favorable-title">
                <h3 id="favorable-title">Costumam ir bem contra {enemyName}</h3>
                <p className="ins-hint">
                  Ordenados pela confiança do resultado, não só pelo win rate: amostra grande pesa mais que
                  poucos jogos com muitas vitórias. Compare mais de uma opção.
                </p>
                <ul className="ins-matchup-rows">
                  {data.favorable.map((option) => (
                    <OptionRow key={option.championId} option={option} enemyName={enemyName} index={index} />
                  ))}
                </ul>
              </section>
            ) : null}

            {data.challenging.length > 0 ? (
              <section className="ins-card" aria-labelledby="challenging-title">
                <h3 id="challenging-title">Costumam sofrer contra {enemyName}</h3>
                <p className="ins-hint">
                  Não significa que não dá para jogar: conhecer o confronto ajuda a se preparar e a decidir
                  quando evitar.
                </p>
                <ul className="ins-matchup-rows">
                  {data.challenging.map((option) => (
                    <OptionRow key={option.championId} option={option} enemyName={enemyName} index={index} />
                  ))}
                </ul>
              </section>
            ) : null}

            {data.limited.length > 0 ? (
              <details className="ins-card ins-details">
                <summary>Poucos dados ({data.limited.length})</summary>
                <p className="ins-hint">
                  Menos de {data.minimumGames} partidas: aparecem só para consulta e não entram como
                  recomendação.
                </p>
                <ul className="ins-matchup-rows">
                  {data.limited.map((option) => (
                    <OptionRow key={option.championId} option={option} enemyName={enemyName} index={index} />
                  ))}
                </ul>
              </details>
            ) : null}

            {!hasAnyData && !data.direct ? (
              <StatusMessage>
                Ainda não há partidas coletadas suficientes de confrontos contra {enemyName} nesta função.
                Tente outro elo ou patch, ou volte depois das próximas coletas.
              </StatusMessage>
            ) : null}

            {hasAnyData ? (
              <CoachPanel
                title="Explicação da IA"
                description={`A IA lê os números acima e explica o confronto contra ${enemyName} em linguagem simples, com dicas de como se preparar.`}
                endpoint="/api/v1/ai/matchup"
                buttonLabel="Explicar este confronto"
                body={{
                  enemy: enemyKey,
                  role: roleSlugByRole[role],
                  champion: championKey,
                  pool,
                  elo,
                  patch: response?.meta.patch ?? null,
                }}
                resetKey={`${enemyKey}|${role}|${championKey}|${elo}|${response?.meta.patch ?? ""}|${poolKey}`}
              />
            ) : null}
          </div>
        ) : null}
          </>
        ) : (
          <>
            <PageIntro label="PLANO DE JOGO · PRÉ-PARTIDA" title="Monte a leitura antes da partida">
              Informe as cinco rotas dos dois times. O plano combina composição estimada e confrontos
              coletados; são pistas para decidir, não ordens de tempo real.
            </PageIntro>
            <GamePlanPage embedded />
          </>
        )}
        <SiteFooter />
      </div>
    </main>
  );
}
