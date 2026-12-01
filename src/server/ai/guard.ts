import { createHash } from "node:crypto";

type Clock = () => number;

export type RateLimitResult =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number };

/** Janela fixa em memória, por chave (visitante ou "global"). */
export function createRateLimiter(options: {
  limit: number;
  windowMs: number;
  now?: Clock;
  maxKeys?: number;
}) {
  const { limit, windowMs, now = Date.now, maxKeys = 5000 } = options;
  const windows = new Map<string, { resetAt: number; count: number }>();

  return {
    check(key: string): RateLimitResult {
      const current = now();
      const entry = windows.get(key);
      if (!entry || entry.resetAt <= current) {
        if (windows.size >= maxKeys) {
          for (const [storedKey, stored] of windows) {
            if (stored.resetAt <= current) windows.delete(storedKey);
          }
          // Se ainda estiver cheio, descarta a janela mais antiga.
          if (windows.size >= maxKeys) {
            const oldest = windows.keys().next().value;
            if (oldest !== undefined) windows.delete(oldest);
          }
        }
        windows.set(key, { resetAt: current + windowMs, count: 1 });
        return { allowed: true };
      }
      if (entry.count >= limit) {
        return {
          allowed: false,
          retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - current) / 1000)),
        };
      }
      entry.count += 1;
      return { allowed: true };
    },
  };
}

/** Cache com validade, para não gastar IA duas vezes com o mesmo pedido. */
export function createTtlCache<T>(options: {
  ttlMs: number;
  maxEntries: number;
  now?: Clock;
}) {
  const { ttlMs, maxEntries, now = Date.now } = options;
  const entries = new Map<string, { expiresAt: number; value: T }>();

  return {
    get(key: string): T | undefined {
      const entry = entries.get(key);
      if (!entry) return undefined;
      if (entry.expiresAt <= now()) {
        entries.delete(key);
        return undefined;
      }
      return entry.value;
    },
    set(key: string, value: T): void {
      entries.delete(key);
      entries.set(key, { expiresAt: now() + ttlMs, value });
      while (entries.size > maxEntries) {
        const oldest = entries.keys().next().value;
        if (oldest === undefined) break;
        entries.delete(oldest);
      }
    },
  };
}

export function hashKey(parts: readonly unknown[]): string {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

/** Identifica o visitante pelo cabeçalho do proxy; é uma proteção básica, não autenticação. */
export function clientKeyFromHeaders(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "anonymous";
}

function readLimit(name: string, fallback: number): number {
  const value = Number(process.env[name] ?? fallback);
  return Number.isInteger(value) && value >= 1 ? value : fallback;
}

// Limites por visitante e globais por dia (RNF-15: controlar o custo com IA).
export const visitorLimiter = createRateLimiter({
  limit: readLimit("AI_VISITOR_LIMIT_PER_10_MIN", 8),
  windowMs: 10 * 60 * 1000,
});
export const dailyLimiter = createRateLimiter({
  limit: readLimit("AI_DAILY_REQUEST_LIMIT", 500),
  windowMs: 24 * 60 * 60 * 1000,
});
