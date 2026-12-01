import type { ChampionRole } from "../../tier-list/domain/champion-entry";

/** Partidas abaixo disso (remakes e rendições imediatas) não são analisadas (CT-07). */
export const minimumAnalyzableSeconds = 300;

/** Estado do jogador em um minuto da timeline (T-047). */
export type FramePoint = {
  minute: number;
  /** Minions + monstros da selva abatidos até o minuto. */
  cs: number;
  gold: number;
  xp: number;
};

/** Dados já normalizados da partida: o motor não conhece o formato bruto da Riot. */
export type PlayerMatchInput = {
  durationSeconds: number;
  role: ChampionRole;
  won: boolean;
  /** Um ponto por minuto inteiro da timeline, do jogador analisado. */
  frames: FramePoint[];
  kills: number;
  deaths: number;
  assists: number;
  teamKills: number;
  visionScore: number;
  damageToChampions: number;
};

export type MetricId =
  | "cs10"
  | "cs15"
  | "gold10"
  | "gold15"
  | "xp10"
  | "xp15"
  | "csPerMinute"
  | "deathsPerMinute"
  | "killParticipation"
  | "visionPerMinute"
  | "damagePerMinute";

export type MetricValues = Partial<Record<MetricId, number>>;

export type MatchMetrics =
  | { analyzable: true; values: MetricValues }
  | { analyzable: false; reason: "remake" | "no-frames" };

const round = (value: number, digits = 2): number => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const isUsable = (value: number): boolean => Number.isFinite(value) && value >= 0;

/**
 * Calcula as métricas da partida (RF-AN-01). Uma métrica que a partida não permite
 * calcular (ex.: o jogo acabou antes dos 15 minutos) simplesmente não aparece:
 * nada é estimado nem preenchido.
 */
export function computeMatchMetrics(match: PlayerMatchInput): MatchMetrics {
  if (!Number.isFinite(match.durationSeconds) || match.durationSeconds < minimumAnalyzableSeconds) {
    return { analyzable: false, reason: "remake" };
  }
  const frames = match.frames.filter(
    (frame) =>
      Number.isFinite(frame.minute) && isUsable(frame.cs) && isUsable(frame.gold) && isUsable(frame.xp),
  );
  if (frames.length === 0) return { analyzable: false, reason: "no-frames" };

  const minutes = match.durationSeconds / 60;
  const values: MetricValues = {};

  const frameAt = (minute: number): FramePoint | undefined =>
    match.durationSeconds >= minute * 60
      ? frames.find((frame) => frame.minute === minute)
      : undefined;

  const at10 = frameAt(10);
  if (at10) {
    values.cs10 = round(at10.cs);
    values.gold10 = round(at10.gold);
    values.xp10 = round(at10.xp);
  }
  const at15 = frameAt(15);
  if (at15) {
    values.cs15 = round(at15.cs);
    values.gold15 = round(at15.gold);
    values.xp15 = round(at15.xp);
  }

  const last = frames.reduce((latest, frame) => (frame.minute > latest.minute ? frame : latest));
  if (last.minute >= 5) values.csPerMinute = round(last.cs / last.minute);

  if (isUsable(match.deaths)) values.deathsPerMinute = round(match.deaths / minutes);
  if (match.teamKills > 0 && isUsable(match.kills) && isUsable(match.assists)) {
    values.killParticipation = round(((match.kills + match.assists) / match.teamKills) * 100, 1);
  }
  if (isUsable(match.visionScore)) values.visionPerMinute = round(match.visionScore / minutes);
  if (isUsable(match.damageToChampions)) {
    values.damagePerMinute = round(match.damageToChampions / minutes, 1);
  }
  return { analyzable: true, values };
}
