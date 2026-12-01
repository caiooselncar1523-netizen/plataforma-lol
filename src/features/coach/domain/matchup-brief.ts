import { formatGames, formatPercent, formatSignedPoints } from "../../champions/domain/format";
import type { SampleReliability } from "../../champions/domain/reliability";
import type { DirectMatchup } from "../../matchup/domain/matchup-options";

export type BriefOption = {
  name: string;
  games: number;
  winRate: number;
  advantage: number;
  reliability: SampleReliability;
};

export type MatchupBriefInput = {
  enemyName: string;
  roleLabel: string;
  patch: string | null;
  eloLabel: string;
  minimumGames: number;
  championName: string | null;
  direct: DirectMatchup | null;
  favorable: BriefOption[];
  challenging: BriefOption[];
  pool: BriefOption[];
  poolWithoutData: string[];
  limitedCount: number;
};

export type MatchupBrief = {
  hasData: boolean;
  /** Fatos calculados, em português, que servem de base ao texto da IA e de texto reserva. */
  facts: string[];
  /** Números (já formatados) que um texto gerado pode citar. */
  allowedNumbers: string[];
};

const listLimit = 5;

/** Reúne os confrontos já calculados em fatos curtos e verificáveis. */
export function buildMatchupBrief(input: MatchupBriefInput): MatchupBrief {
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

  const describe = (option: BriefOption): string => {
    const caution =
      option.reliability === "low" ? " (amostra baixa: use como pista)" : "";
    return `${option.name}: ${percent(option.winRate)} de vitórias em ${games(option.games)} partidas, ${formatSignedPoints(option.advantage)} em relação ao equilíbrio${caution}`;
  };

  const facts: string[] = [
    `Confronto na função ${input.roleLabel} contra ${input.enemyName}${input.patch ? `, patch ${input.patch}` : ""}, filtro de elo: ${input.eloLabel}.`,
  ];

  if (input.direct && input.championName) {
    if (input.direct.status === "no-data" || input.direct.status === "insufficient") {
      facts.push(input.direct.message);
      if (input.direct.games > 0) games(input.direct.games);
    } else {
      facts.push(
        `Confronto direto, ${input.championName} contra ${input.enemyName}: ${percent(input.direct.winRate ?? 0)} de vitórias em ${games(input.direct.games)} partidas${input.direct.status === "low" ? " (amostra baixa: use como pista)" : ""}.`,
      );
    }
  }

  const hasPool = input.pool.length > 0;
  if (hasPool) {
    facts.push(`Campeões do pool do jogador contra ${input.enemyName}:`);
    for (const option of input.pool) facts.push(`- ${describe(option)}`);
  }
  if (input.poolWithoutData.length > 0) {
    facts.push(
      `Sem partidas registradas contra ${input.enemyName}: ${input.poolWithoutData.join(", ")}.`,
    );
  }

  if (input.favorable.length > 0) {
    facts.push(`Costumam ir bem contra ${input.enemyName}:`);
    for (const option of input.favorable.slice(0, listLimit)) facts.push(`- ${describe(option)}`);
  }
  if (input.challenging.length > 0) {
    facts.push(`Costumam sofrer contra ${input.enemyName}:`);
    for (const option of input.challenging.slice(0, listLimit)) facts.push(`- ${describe(option)}`);
  }
  if (input.limitedCount > 0) {
    facts.push(
      `Outros ${input.limitedCount} campeões têm menos de ${games(input.minimumGames)} partidas e ficam de fora para não induzir conclusões.`,
    );
  }

  const hasData =
    hasPool ||
    input.favorable.length > 0 ||
    input.challenging.length > 0 ||
    (input.direct !== null &&
      input.direct.status !== "no-data" &&
      input.direct.status !== "insufficient");

  return { hasData, facts, allowedNumbers: [...allowed] };
}

/** Texto reserva, sem IA, quando o provedor não responde ou o texto gerado não passa na checagem. */
export function fallbackMatchupText(brief: MatchupBrief, enemyName: string): string {
  if (!brief.hasData) {
    return `Ainda não há partidas suficientes de confrontos contra ${enemyName} para uma leitura confiável. Volte depois das próximas coletas ou tente outro elo ou patch.`;
  }
  return [
    `Estes são os números observados contra ${enemyName}. São pistas, não ordens: compare mais de uma opção e escolha a que combina com o seu jogo.`,
    "Quando a amostra é baixa, trate o resultado como uma dica a testar, e não como regra.",
  ].join(" ");
}
