import { clientKeyFromHeaders, dailyLimiter, visitorLimiter } from "./guard";

const maxBodyBytes = 4096;

export function coachJson(body: unknown, status = 200, extraHeaders: HeadersInit = {}): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", ...extraHeaders },
  });
}

/** Lê o corpo JSON com limite de tamanho; devolve a resposta de erro pronta se falhar. */
export async function readJsonBody(
  request: Request,
): Promise<{ ok: true; value: Record<string, unknown> } | { ok: false; response: Response }> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > maxBodyBytes) {
    return { ok: false, response: coachJson({ error: "Request body is too large." }, 413) };
  }
  let text: string;
  try {
    text = await request.text();
  } catch {
    return { ok: false, response: coachJson({ error: "Invalid request body." }, 400) };
  }
  if (text.length > maxBodyBytes) {
    return { ok: false, response: coachJson({ error: "Request body is too large." }, 413) };
  }
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      return { ok: false, response: coachJson({ error: "Invalid request body." }, 400) };
    }
    return { ok: true, value: value as Record<string, unknown> };
  } catch {
    return { ok: false, response: coachJson({ error: "Invalid JSON." }, 400) };
  }
}

/** Aplica os limites por visitante e diário. Devolve a resposta 429 pronta se estourar. */
export function enforceAiLimits(request: Request): Response | null {
  const visitor = visitorLimiter.check(clientKeyFromHeaders(request.headers));
  if (!visitor.allowed) {
    return coachJson(
      { error: "Too many AI requests. Try again later.", retryAfterSeconds: visitor.retryAfterSeconds },
      429,
      { "Retry-After": String(visitor.retryAfterSeconds) },
    );
  }
  const daily = dailyLimiter.check("global");
  if (!daily.allowed) {
    return coachJson(
      { error: "The daily AI limit was reached. Try again tomorrow.", retryAfterSeconds: daily.retryAfterSeconds },
      429,
      { "Retry-After": String(daily.retryAfterSeconds) },
    );
  }
  return null;
}

export const isInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0;

export function optionalId(value: unknown): number | null | undefined {
  if (value === null || value === undefined) return null;
  return isInteger(value) ? value : undefined;
}

export function idArray(value: unknown, maxLength: number): number[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > maxLength) return null;
  return value.every(isInteger) ? (value as number[]) : null;
}
