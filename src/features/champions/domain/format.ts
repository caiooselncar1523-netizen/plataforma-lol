const decimal = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const integer = new Intl.NumberFormat("pt-BR");

export function formatPercent(value: number): string {
  return `${decimal.format(value)}%`;
}

export function formatSignedPoints(value: number): string {
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${decimal.format(Math.abs(value))} p.p.`;
}

export function formatGames(value: number): string {
  return integer.format(value);
}

export function formatGold(value: number): string {
  return integer.format(Math.round(value));
}
