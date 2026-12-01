import assert from "node:assert/strict";
import { test } from "vitest";
import {
  clientKeyFromHeaders,
  createRateLimiter,
  createTtlCache,
  hashKey,
} from "../../../src/server/ai/guard";

test("o limitador libera até o limite e depois informa quanto esperar", () => {
  let now = 1_000_000;
  const limiter = createRateLimiter({ limit: 2, windowMs: 60_000, now: () => now });
  assert.deepEqual(limiter.check("a"), { allowed: true });
  assert.deepEqual(limiter.check("a"), { allowed: true });
  assert.deepEqual(limiter.check("a"), { allowed: false, retryAfterSeconds: 60 });
  now += 15_500;
  assert.deepEqual(limiter.check("a"), { allowed: false, retryAfterSeconds: 45 });
});

test("a janela reinicia e cada visitante tem a sua", () => {
  let now = 0;
  const limiter = createRateLimiter({ limit: 1, windowMs: 1_000, now: () => now });
  assert.equal(limiter.check("a").allowed, true);
  assert.equal(limiter.check("a").allowed, false);
  assert.equal(limiter.check("b").allowed, true);
  now = 1_000;
  assert.equal(limiter.check("a").allowed, true);
});

test("o limitador não cresce sem limite de chaves", () => {
  let now = 0;
  const limiter = createRateLimiter({ limit: 1, windowMs: 1_000, now: () => now, maxKeys: 3 });
  for (const key of ["a", "b", "c", "d", "e"]) assert.equal(limiter.check(key).allowed, true);
  // "a" foi descartada para abrir espaço, então volta a ser liberada na mesma janela.
  assert.equal(limiter.check("a").allowed, true);
  // Uma chave ainda guardada continua limitada.
  assert.equal(limiter.check("e").allowed, false);
});

test("o cache expira e descarta as entradas mais antigas", () => {
  let now = 0;
  const cache = createTtlCache<string>({ ttlMs: 100, maxEntries: 2, now: () => now });
  cache.set("a", "1");
  assert.equal(cache.get("a"), "1");
  now = 100;
  assert.equal(cache.get("a"), undefined);

  cache.set("x", "1");
  cache.set("y", "2");
  cache.set("z", "3");
  assert.equal(cache.get("x"), undefined);
  assert.equal(cache.get("y"), "2");
  assert.equal(cache.get("z"), "3");
});

test("a chave de cache é estável e muda com qualquer parte", () => {
  assert.equal(hashKey(["matchup", 1, null]), hashKey(["matchup", 1, null]));
  assert.notEqual(hashKey(["matchup", 1, null]), hashKey(["matchup", 2, null]));
  assert.match(hashKey(["x"]), /^[0-9a-f]{64}$/);
});

test("identifica o visitante pelo cabeçalho do proxy", () => {
  assert.equal(
    clientKeyFromHeaders(new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" })),
    "203.0.113.9",
  );
  assert.equal(clientKeyFromHeaders(new Headers({ "x-real-ip": "198.51.100.4" })), "198.51.100.4");
  assert.equal(clientKeyFromHeaders(new Headers()), "anonymous");
});
