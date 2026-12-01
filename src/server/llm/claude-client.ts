import type { CoachPrompt } from "@/features/coach/domain/prompt";

/** Provedor de texto da análise (seção 21): usado só no servidor, a chave nunca chega ao navegador. */
const endpoint = "https://api.anthropic.com/v1/messages";
const apiVersion = "2023-06-01";
// Modelo mais econômico por padrão (risco de custo, seção 11); ajustável por ambiente.
const defaultModel = "claude-haiku-5-5";
const requestTimeoutMs = 20_000;
const maxOutputTokens = 600;

export class LlmUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmUnavailableError";
  }
}

export function isLlmConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

export function getLlmModel(): string {
  return process.env.ANTHROPIC_MODEL?.trim() || defaultModel;
}

type MessagesResponse = {
  content?: Array<{ type: string; text?: string }>;
};

/** Gera o texto do treinador. Lança LlmUnavailableError em qualquer falha do provedor. */
export async function generateCoachText(
  prompt: CoachPrompt,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) throw new LlmUnavailableError("ANTHROPIC_API_KEY is not configured.");

  let response: Response;
  try {
    response = await fetchImpl(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": apiVersion,
      },
      body: JSON.stringify({
        model: getLlmModel(),
        max_tokens: maxOutputTokens,
        temperature: 0.4,
        system: prompt.system,
        messages: [{ role: "user", content: prompt.user }],
      }),
      signal: AbortSignal.timeout(requestTimeoutMs),
      cache: "no-store",
    });
  } catch {
    throw new LlmUnavailableError("The language model request failed or timed out.");
  }

  if (!response.ok) {
    // Registra só o status: a resposta pode conter detalhes que não devem ir para o log.
    throw new LlmUnavailableError(`The language model returned HTTP ${response.status}.`);
  }

  const body = (await response.json()) as MessagesResponse;
  const text = (body.content ?? [])
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("\n")
    .trim();
  if (!text) throw new LlmUnavailableError("The language model returned no text.");
  return text;
}
