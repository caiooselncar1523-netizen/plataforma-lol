import {
  explainWithFallback,
  type CoachExplanation,
  type TextGenerator,
} from "../../../../../auxiliar/src/features/coach/application/explain";
import type { MatchReview } from "../domain/match-review";

/**
 * Texto da análise de partida. Sem benchmark suficiente ou sem timeline não há o que
 * explicar, então não gasta IA (RNF-15). Com a análise pronta, o texto só é aceito se
 * todos os números vierem dos fatos calculados; senão o site usa o texto reserva.
 */
export async function explainMatchReview(
  review: MatchReview,
  generate: TextGenerator | null,
): Promise<CoachExplanation> {
  if (review.status !== "ready") {
    return { text: review.fallbackText, source: "regras" };
  }
  return explainWithFallback({
    kind: "match-review",
    facts: review.facts,
    allowedNumbers: review.allowedNumbers,
    fallbackText: review.fallbackText,
    generate,
    strictFigures: true,
  });
}
