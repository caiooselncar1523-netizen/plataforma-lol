const percentPattern = /\d+(?:[.,]\d+)?\s?%/g;
const gamesPattern = /\d[\d.]*\s+partidas/gi;

export const maxCoachTextLength = 1800;

function parsePercent(token: string): number {
  return Number(token.replace(/\s|%/g, "").replace(",", "."));
}

function parseGames(token: string): number {
  return Number(token.replace(/\s+partidas/i, "").replace(/\./g, ""));
}

/**
 * Procura percentuais e contagens de partidas que não vieram dos fatos calculados.
 * É a proteção contra um texto que "inventa" números: se algo não bate, o texto
 * gerado é descartado e o site usa o texto reserva.
 */
export function findUnsupportedNumbers(
  text: string,
  allowedNumbers: readonly string[],
): string[] {
  const allowedPercents = allowedNumbers
    .filter((token) => token.endsWith("%"))
    .map(parsePercent);
  const allowedGames = new Set(
    allowedNumbers
      .filter((token) => /^\d[\d.]*$/.test(token))
      .map((token) => Number(token.replace(/\./g, ""))),
  );

  const unsupported: string[] = [];
  for (const token of text.match(percentPattern) ?? []) {
    const value = parsePercent(token);
    // "52%" aceita o valor 52,0% (e vice-versa); decimais pedem a casa decimal certa.
    const tolerance = /[.,]/.test(token) ? 0.051 : 0.5;
    if (!allowedPercents.some((allowed) => Math.abs(allowed - value) <= tolerance)) {
      unsupported.push(token.trim());
    }
  }
  for (const token of text.match(gamesPattern) ?? []) {
    if (!allowedGames.has(parseGames(token))) unsupported.push(token.trim());
  }
  return unsupported;
}

/** Números inteiros pequenos aparecem em textos naturais ("aos 10 minutos", "3 blocos"). */
const freeIntegerLimit = 20;
const figurePattern = /\d[\d.]*(?:,\d+)?/g;

function parseFigure(token: string): number {
  return Number(token.replace(/\./g, "").replace(",", "."));
}

/**
 * Checagem rígida: além de percentuais e contagens de partidas, qualquer número do texto
 * (CS, ouro, notas, taxas por minuto) precisa vir dos fatos. Só inteiros pequenos, de uso
 * natural na frase, passam livres. Serve aos textos com muitas métricas, como a análise de partida.
 */
export function findUnsupportedFigures(
  text: string,
  allowedNumbers: readonly string[],
): string[] {
  const allowed = allowedNumbers
    .filter((token) => !token.endsWith("%"))
    .map(parseFigure)
    .filter(Number.isFinite);
  // Percentuais e "N partidas" já são conferidos por findUnsupportedNumbers.
  const rest = text.replace(percentPattern, " ").replace(gamesPattern, " ");

  const unsupported: string[] = [];
  for (const match of rest.match(figurePattern) ?? []) {
    // O ponto final da frase não faz parte do número ("4.200." termina a frase).
    const token = match.replace(/\.+$/, "");
    const value = parseFigure(token);
    if (!Number.isFinite(value)) continue;
    if (Number.isInteger(value) && value <= freeIntegerLimit) continue;
    const tolerance = /,/.test(token) ? 0.0051 : 0;
    if (!allowed.some((candidate) => Math.abs(candidate - value) <= tolerance)) {
      unsupported.push(token);
    }
  }
  return unsupported;
}

export type CoachTextCheck =
  | { ok: true; text: string }
  | { ok: false; reason: "empty" | "too-long" | "unsupported-numbers" };

export function checkCoachText(
  rawText: string,
  allowedNumbers: readonly string[],
  options: { strictFigures?: boolean } = {},
): CoachTextCheck {
  const text = rawText.trim();
  if (text.length === 0) return { ok: false, reason: "empty" };
  if (text.length > maxCoachTextLength) return { ok: false, reason: "too-long" };
  if (
    findUnsupportedNumbers(text, allowedNumbers).length > 0 ||
    (options.strictFigures === true && findUnsupportedFigures(text, allowedNumbers).length > 0)
  ) {
    return { ok: false, reason: "unsupported-numbers" };
  }
  return { ok: true, text };
}
