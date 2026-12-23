import { eloLabels, type EloSlug } from "../../champions/domain/filters";
import { formatGames, formatPercent, formatSignedPoints } from "../../champions/domain/format";
import type { LaneView } from "./lane-view";
import type { FocusOption } from "./focus-options";
import type { TeamProfile } from "./team-profile";

export type GamePlanBrief = {
  hasData: boolean;
  facts: string[];
  allowedNumbers: string[];
};

export function buildGamePlanBrief(input: {
  patch: string | null;
  elo: EloSlug;
  ally: TeamProfile;
  enemy: TeamProfile;
  lanes: LaneView[];
  options: FocusOption[];
  minimumGames: number;
}): GamePlanBrief {
  const allowed = new Set<string>();
  const percent = (value: number) => {
    const text = formatPercent(value);
    allowed.add(text);
    return text;
  };
  const games = (value: number) => {
    const text = formatGames(value);
    allowed.add(text);
    return text;
  };

  const damageText = (profile: TeamProfile) =>
    profile.damageLean === "physical"
      ? "mais físico"
      : profile.damageLean === "magic"
        ? "mais mágico"
        : "misto";

  const facts: string[] = [
    `Patch ${input.patch ?? "mais recente"}; filtro de elo: ${eloLabels[input.elo]}.`,
    `Perfil do seu time: tendência estimada ${damageText(input.ally)} pelas notas do Data Dragon, ${input.ally.hasFrontline ? "com frontline clara" : "sem frontline clara"}, dificuldade média ${input.ally.averageDifficulty.toFixed(1).replace(".", ",")}.`,
    `Perfil do time inimigo: tendência estimada ${damageText(input.enemy)} pelas notas do Data Dragon, ${input.enemy.hasFrontline ? "com frontline clara" : "sem frontline clara"}, dificuldade média ${input.enemy.averageDifficulty.toFixed(1).replace(".", ",")}.`,
  ];
  allowed.add(input.ally.averageDifficulty.toFixed(1).replace(".", ","));
  allowed.add(input.enemy.averageDifficulty.toFixed(1).replace(".", ","));
  if (input.patch) allowed.add(input.patch);

  for (const lane of input.lanes) {
    if (lane.status === "reliable" || lane.status === "low") {
      allowed.add(formatSignedPoints(lane.advantage ?? 0));
      facts.push(
        `${lane.allyName} contra ${lane.enemyName} na rota ${lane.role}: ${percent(lane.winRate ?? 0)} de vitórias em ${games(lane.games)} partidas (${formatSignedPoints(lane.advantage ?? 0)}).`,
      );
    } else if (lane.status === "insufficient") {
      facts.push(`${lane.allyName} contra ${lane.enemyName} na rota ${lane.role}: apenas ${games(lane.games)} partidas, abaixo do mínimo de ${games(input.minimumGames)}.`);
    } else {
      facts.push(`${lane.allyName} contra ${lane.enemyName} na rota ${lane.role}: ainda sem dados suficientes.`);
    }
  }

  if (input.options.length > 0) {
    facts.push("Focos possíveis:");
    for (const option of input.options) {
      facts.push(`- ${option.title}: ${option.reasons.join(" ")}`);
      for (const reason of option.reasons) {
        for (const match of reason.match(/\d[\d.,]*\s?(?:%|p\.p\.|partidas)?/g) ?? []) {
          allowed.add(match.trim());
        }
      }
    }
  }

  return {
    hasData: input.lanes.some(
      (lane) => lane.status === "reliable" || lane.status === "low",
    ),
    facts,
    allowedNumbers: [...allowed],
  };
}

export function fallbackGamePlanText(brief: GamePlanBrief): string {
  if (!brief.hasData) {
    return "**Leitura da composição**\nA composição continua útil como leitura estimada.\n**Rotas e confrontos**\nAinda não há partidas suficientes dos confrontos desta composição para uma leitura confiável.\n**Focos possíveis**\nSão pistas, não ordens: use a composição e volte quando houver mais dados.";
  }
  return "**Leitura da composição**\nA composição foi organizada com base em tags e notas do Data Dragon.\n**Rotas e confrontos**\nOs confrontos observados são apresentados como pistas e não como ordens.\n**Focos possíveis**\nConsidere as opções recebidas e escolha a que combina com o seu jogo.";
}
