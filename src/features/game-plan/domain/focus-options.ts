import type { ChampionRole } from "../../tier-list/domain/champion-entry";
import { formatGames, formatPercent, formatSignedPoints } from "../../champions/domain/format";
import type { LaneView } from "./lane-view";
import type { TeamProfile } from "./team-profile";

export type FocusOption = {
  title: string;
  reasons: string[];
};

const roleLabels: Record<ChampionRole, string> = {
  TOP: "Topo",
  JUNGLE: "Selva",
  MID: "Meio",
  ADC: "ADC",
  SUPPORT: "Suporte",
};

const usableLane = (lane: LaneView) =>
  (lane.status === "reliable" || lane.status === "low") &&
  lane.advantage !== null &&
  lane.winRate !== null &&
  lane.games > 0;

const laneReason = (lane: LaneView): string =>
  `${lane.allyName} venceu ${formatPercent(lane.winRate ?? 0)} em ${formatGames(lane.games)} partidas contra ${lane.enemyName} (${formatSignedPoints(lane.advantage ?? 0)}).`;

export function buildFocusOptions(input: {
  playerRole: ChampionRole;
  lanes: LaneView[];
  ally: TeamProfile;
  enemy: TeamProfile;
}): FocusOption[] {
  const options: FocusOption[] = [];
  const measured = input.lanes.filter(usableLane);

  const best = [...measured]
    .filter((lane) => (lane.advantage ?? 0) > 1)
    .sort((left, right) => (right.advantage ?? 0) - (left.advantage ?? 0))[0];
  if (best) {
    options.push({
      title: `Vale considerar apoiar a rota ${roleLabels[best.role]}`,
      reasons: [laneReason(best)],
    });
  }

  const worst = [...measured]
    .filter((lane) => (lane.advantage ?? 0) < -1)
    .sort((left, right) => (left.advantage ?? 0) - (right.advantage ?? 0))[0];
  if (worst) {
    options.push({
      title: `Vale considerar reduzir o risco na rota ${roleLabels[worst.role]}`,
      reasons: [laneReason(worst)],
    });
  }

  const playerLane = measured.find((lane) => lane.role === input.playerRole);
  if (playerLane) {
    options.push({
      title: "Uma opção é conduzir o seu confronto",
      reasons: [laneReason(playerLane)],
    });
  }

  if (options.length === 0) {
    const compositionReasons: string[] = [];
    if (!input.ally.hasFrontline) {
      compositionReasons.push(
        "Seu time não tem frontline clara segundo as tags e a defesa estimadas do Data Dragon.",
      );
    }
    if (input.enemy.damageLean !== "mixed") {
      const lean = input.enemy.damageLean === "physical" ? "físico" : "mágico";
      compositionReasons.push(
        `O time inimigo tende a causar dano ${lean} pela soma das notas de ataque/magia do Data Dragon, não por dano medido em partidas.`,
      );
    }

    if (compositionReasons.length > 0) {
      return [
        {
          title: "Vale considerar cuidar da formação da composição",
          reasons: compositionReasons,
        },
        {
          title: "Vale considerar avaliar o confronto quando houver mais dados",
          reasons: [
            "Ainda não há partidas suficientes dos confrontos desta composição para duas opções com números.",
          ],
        },
      ];
    }
  }

  if (options.length === 1) {
    options.push({
      title: "Uma opção é acompanhar o seu confronto antes de decidir",
      reasons:
        playerLane === undefined
          ? ["Os dados do confronto pessoal ainda não são suficientes para uma conclusão."]
          : [laneReason(playerLane)],
    });
  }

  return options.length === 1 ? [] : options.slice(0, 3);
}
