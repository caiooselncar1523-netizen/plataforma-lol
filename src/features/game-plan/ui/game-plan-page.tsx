"use client";

import { useEffect, useState } from "react";
import { roleLabels, type ChampionRole } from "@/features/tier-list/domain/champion-entry";
import { SiteFooter, SiteHeader } from "@/features/shared/ui/site-chrome";
import {
  ChampionPicker,
  PageIntro,
  RoleIcon,
  StatusMessage,
  eloOptions,
  roleBySlug,
  roleOrder,
  roleSlugByRole,
  roleStyle,
} from "@/features/champions/ui/insight-parts";
import { useCatalog } from "@/features/champions/ui/use-catalog";
import { formatPercent, formatSignedPoints } from "@/features/champions/domain/format";

type TeamProfileDto = {
  size: number;
  damageLean: "physical" | "magic" | "mixed";
  hasFrontline: boolean;
  tagCounts: Record<string, number>;
  averageDifficulty: number;
};

type LaneDto = {
  role: ChampionRole;
  allyName: string;
  enemyName: string;
  status: "no-data" | "insufficient" | "low" | "reliable";
  games: number;
  winRate: number | null;
  advantage: number | null;
  message: string;
};

type GamePlanData = {
  text: string;
  source: "ia" | "regras";
  model?: string;
  facts: string[];
  composition: { ally: TeamProfileDto; enemy: TeamProfileDto };
  lanes: LaneDto[];
  options: Array<{ title: string; reasons: string[] }>;
};

type GamePlanResponse = {
  data: GamePlanData;
  meta: { patch: string | null; cached?: boolean };
};

const roleList: ChampionRole[] = ["TOP", "JUNGLE", "MID", "ADC", "SUPPORT"];

const damageLeanLabel: Record<TeamProfileDto["damageLean"], string> = {
  physical: "Mais físico",
  magic: "Mais mágico",
  mixed: "Misto",
};

function teamWithoutKey(): Record<ChampionRole, string | null> {
  return { TOP: null, JUNGLE: null, MID: null, ADC: null, SUPPORT: null };
}

export default function GamePlanPage({ embedded = false }: { embedded?: boolean }) {
  const catalog = useCatalog();
  const [playerRole, setPlayerRole] = useState<ChampionRole>("JUNGLE");
  const [ally, setAlly] = useState(teamWithoutKey);
  const [enemy, setEnemy] = useState(teamWithoutKey);
  const [elo, setElo] = useState("all");
  const [patch, setPatch] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [result, setResult] = useState<GamePlanResponse | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roleParam = params.get("funcao")?.toLowerCase();
    if (roleParam && roleBySlug[roleParam]) setPlayerRole(roleBySlug[roleParam]!);
    const eloParam = params.get("elo");
    if (eloParam && eloOptions.some(([value]) => value === eloParam)) setElo(eloParam);
  }, []);

  const allyKeys = roleList.map((role) => ally[role]).filter((key): key is string => Boolean(key));
  const enemyKeys = roleList.map((role) => enemy[role]).filter((key): key is string => Boolean(key));
  const allKeys = [...allyKeys, ...enemyKeys];
  const duplicates = new Set(allKeys).size !== allKeys.length;
  const readyToGenerate =
    allyKeys.length === 5 &&
    enemyKeys.length === 5 &&
    !duplicates;

  const setTeamChampion = (
    team: "ally" | "enemy",
    role: ChampionRole,
    key: string | null,
  ) => {
    if (team === "ally") {
      setAlly((current) => ({ ...current, [role]: key }));
    } else {
      setEnemy((current) => ({ ...current, [role]: key }));
    }
  };

  const generate = async () => {
    if (!readyToGenerate) return;
    setStatus("loading");
    setErrorMessage("");
    setResult(null);
    const body = {
      role: roleSlugByRole[playerRole],
      ally: Object.fromEntries(
        roleList.map((role) => [roleSlugByRole[role], ally[role]!]),
      ),
      enemy: Object.fromEntries(
        roleList.map((role) => [roleSlugByRole[role], enemy[role]!]),
      ),
      elo,
      patch: patch || null,
    };
    try {
      const response = await fetch("/api/v1/ai/game-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (response.status === 429) {
        setStatus("error");
        setErrorMessage("Você fez muitos pedidos à IA em pouco tempo. Aguarde alguns minutos e tente de novo.");
        return;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setResult((await response.json()) as GamePlanResponse);
      setStatus("ready");
    } catch {
      setStatus("error");
      setErrorMessage("Não foi possível gerar o plano agora. Tente novamente em instantes.");
    }
  };

  const laneStatusLabel: Record<LaneDto["status"], string> = {
    "no-data": "Sem dados",
    insufficient: "Insuficiente",
    low: "Amostra baixa",
    reliable: "Confiável",
  };

  const content = (
    <>
      {!embedded ? (
        <PageIntro label="PLANO DE JOGO · PRÉ-PARTIDA" title="Monte a leitura antes da partida">
          Informe as cinco rotas dos dois times. O plano combina composição estimada e confrontos
          coletados; são pistas para decidir, não ordens de tempo real.
        </PageIntro>
      ) : null}

        <section className="ins-card ins-controls" aria-label="Configuração do plano">
          <div className="ins-tabs" role="group" aria-label="Minha função">
            {roleOrder.map((role) => (
              <button
                key={role}
                type="button"
                className={playerRole === role ? "ins-tab is-active" : "ins-tab"}
                style={roleStyle(role)}
                aria-pressed={playerRole === role}
                onClick={() => setPlayerRole(role)}
              >
                <RoleIcon role={role} />
                {roleLabels[role]}
              </button>
            ))}
          </div>
          <div className="ins-control-grid">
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
              <input
                value={patch}
                onChange={(event) => setPatch(event.target.value)}
                placeholder="Mais recente"
                inputMode="decimal"
              />
            </label>
          </div>
        </section>

        <section className="ins-card" aria-label="Times da partida">
          <div className="ins-game-plan-teams">
            {(["ally", "enemy"] as const).map((team) => (
              <div className="ins-game-plan-team" key={team}>
                <h2>{team === "ally" ? "Seu time" : "Time inimigo"}</h2>
                <div className="ins-game-plan-role-grid">
                  {roleList.map((role) => (
                    <div className="ins-game-plan-role" key={role}>
                      <span className="ins-field-label">
                        {roleLabels[role]}
                        {team === "ally" && playerRole === role ? " · você" : ""}
                      </span>
                      <ChampionPicker
                        label={`${team === "ally" ? "Seu" : "Inimigo"} ${roleLabels[role]}`}
                        index={catalog.index}
                        value={team === "ally" ? ally[role] : enemy[role]}
                        onChange={(key) => setTeamChampion(team, role, key)}
                        placeholder="Escolher campeão"
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {duplicates ? (
            <StatusMessage tone="warning">
              Os dois times não podem usar o mesmo campeão repetido.
            </StatusMessage>
          ) : null}
          <button
            type="button"
            className="ins-button ins-button-primary ins-game-plan-submit"
            onClick={() => void generate()}
            disabled={!readyToGenerate || status === "loading"}
          >
            {status === "loading" ? "Gerando plano…" : "Gerar plano de jogo"}
          </button>
        </section>

        {status === "error" ? <StatusMessage tone="error">{errorMessage}</StatusMessage> : null}

        {result ? (
          <div className="ins-stack" aria-live="polite">
            <section className="ins-card" aria-labelledby="composition-title">
              <h2 id="composition-title">Leitura da composição</h2>
              <div className="ins-game-plan-composition">
                {([
                  ["Seu time", result.data.composition.ally],
                  ["Time inimigo", result.data.composition.enemy],
                ] as const).map(([title, profile]) => (
                  <article key={title} className="ins-game-plan-profile">
                    <h3>{title}</h3>
                    <dl>
                      <div><dt>Dano estimado</dt><dd>{damageLeanLabel[profile.damageLean]}</dd></div>
                      <div><dt>Frontline</dt><dd>{profile.hasFrontline ? "Clara" : "Sem frontline clara"}</dd></div>
                      <div><dt>Dificuldade média</dt><dd>{profile.averageDifficulty.toFixed(1).replace(".", ",")}/10</dd></div>
                    </dl>
                    <p className="ins-hint">
                      A tendência de dano é uma estimativa das notas do Data Dragon, não dano medido em partidas.
                    </p>
                  </article>
                ))}
              </div>
            </section>

            <section className="ins-card" aria-labelledby="lanes-title">
              <h2 id="lanes-title">Rotas e confrontos</h2>
              <div className="ins-game-plan-lanes">
                {result.data.lanes.map((lane) => (
                  <article className="ins-game-plan-lane" key={lane.role}>
                    <div>
                      <strong>{roleLabels[lane.role]}</strong>
                      <span>{lane.allyName} × {lane.enemyName}</span>
                    </div>
                    <span className={`ins-badge ins-badge-${lane.status === "reliable" ? "reliable" : lane.status === "low" ? "low" : "insufficient"}`}>
                      {laneStatusLabel[lane.status]}
                    </span>
                    {lane.winRate !== null && lane.advantage !== null ? (
                      <strong className={lane.advantage >= 0 ? "is-up" : "is-down"}>
                        {formatPercent(lane.winRate)} · {formatSignedPoints(lane.advantage)}
                      </strong>
                    ) : null}
                    <p>{lane.message}</p>
                  </article>
                ))}
              </div>
            </section>

            {result.data.options.length > 0 ? (
              <section className="ins-card" aria-labelledby="options-title">
                <h2 id="options-title">Focos possíveis</h2>
                <div className="ins-game-plan-options">
                  {result.data.options.map((option) => (
                    <article key={option.title}>
                      <h3>{option.title}</h3>
                      <ul>
                        {option.reasons.map((reason) => <li key={reason}>{reason}</li>)}
                      </ul>
                    </article>
                  ))}
                </div>
              </section>
            ) : null}

            <section className="ins-card ins-coach" aria-label="Plano gerado pelo treinador">
              <div className="ins-card-head">
                <h2>Plano do treinador</h2>
                {result.data.source === "ia" ? (
                  <span className="ins-badge ins-badge-reliable">IA · {result.data.model ?? "modelo"}</span>
                ) : (
                  <span className="ins-badge ins-badge-insufficient">Base determinística</span>
                )}
              </div>
              {result.data.text.split(/\n{2,}|\n/).map((line, index) => (
                <p key={index}>{line}</p>
              ))}
              {result.data.facts.length > 0 ? (
                <details className="ins-details">
                  <summary>Dados usados no plano</summary>
                  <ul className="ins-facts">
                    {result.data.facts.map((fact) => <li key={fact}>{fact}</li>)}
                  </ul>
                </details>
              ) : null}
            </section>
          </div>
        ) : null}

        <footer className="ins-game-plan-footer">
          Plano para ler antes da partida. Não é conselho em tempo real, e as sugestões são pistas,
          não ordens.
        </footer>
    </>
  );

  if (embedded) return content;

  return (
    <main className="ins-page">
      <SiteHeader active="matchup" />
      <div className="ins-shell">{content}<SiteFooter /></div>
    </main>
  );
}
