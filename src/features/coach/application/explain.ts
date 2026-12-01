import { buildCoachPrompt, type CoachKind, type CoachPrompt } from "../domain/prompt";
import { checkCoachText } from "../domain/validate-output";

export type CoachSource = "ia" | "regras";

export type CoachExplanation = {
  text: string;
  source: CoachSource;
  /** Por que o texto reserva foi usado (só quando source = "regras"). */
  fallbackReason?: "not-configured" | "provider-error" | "empty" | "too-long" | "unsupported-numbers";
};

export type TextGenerator = (prompt: CoachPrompt) => Promise<string>;

/**
 * Pede o texto à IA e só o aceita se passar na checagem (sem números inventados).
 * Em qualquer falha devolve o texto reserva: os fatos calculados continuam
 * aparecendo e o site nunca fica sem resposta por causa do provedor de IA.
 */
export async function explainWithFallback(input: {
  kind: CoachKind;
  facts: readonly string[];
  allowedNumbers: readonly string[];
  fallbackText: string;
  generate: TextGenerator | null;
  /** Exige que todo número do texto venha dos fatos (use quando os fatos têm muitas métricas). */
  strictFigures?: boolean;
}): Promise<CoachExplanation> {
  const { kind, facts, allowedNumbers, fallbackText, generate, strictFigures } = input;
  if (!generate) {
    return { text: fallbackText, source: "regras", fallbackReason: "not-configured" };
  }

  let raw: string;
  try {
    raw = await generate(buildCoachPrompt(kind, facts));
  } catch {
    return { text: fallbackText, source: "regras", fallbackReason: "provider-error" };
  }

  const checked = checkCoachText(raw, allowedNumbers, { strictFigures });
  if (!checked.ok) {
    return { text: fallbackText, source: "regras", fallbackReason: checked.reason };
  }
  return { text: checked.text, source: "ia" };
}
