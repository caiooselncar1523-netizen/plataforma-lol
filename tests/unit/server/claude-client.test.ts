import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "vitest";
import {
  enforceAiLimits,
  idArray,
  isInteger,
  optionalId,
  readJsonBody,
} from "../../../src/server/ai/coach-http";
import {
  generateCoachText,
  getLlmModel,
  isLlmConfigured,
  LlmUnavailableError,
} from "../../../src/server/llm/claude-client";

const secret = "sk-test-segredo-123";
const prompt = { system: "regras", user: "dados" };
const saved = { key: process.env.ANTHROPIC_API_KEY, model: process.env.ANTHROPIC_MODEL };

beforeEach(() => {
  process.env.ANTHROPIC_API_KEY = secret;
  delete process.env.ANTHROPIC_MODEL;
});
afterEach(() => {
  if (saved.key === undefined) delete process.env.ANTHROPIC_API_KEY;
  else process.env.ANTHROPIC_API_KEY = saved.key;
  if (saved.model === undefined) delete process.env.ANTHROPIC_MODEL;
  else process.env.ANTHROPIC_MODEL = saved.model;
});

const okResponse = (content: unknown) =>
  new Response(JSON.stringify({ content }), { status: 200 });

test("envia o pedido ao provedor com a chave só no cabeçalho", async () => {
  let captured: { url: string; init: RequestInit } | undefined;
  const text = await generateCoachText(prompt, async (url, init) => {
    captured = { url: String(url), init: init ?? {} };
    return okResponse([
      { type: "text", text: "Primeira parte." },
      { type: "tool_use" },
      { type: "text", text: "Segunda parte." },
    ]);
  });

  assert.equal(text, "Primeira parte.\nSegunda parte.");
  assert.equal(captured?.url, "https://api.anthropic.com/v1/messages");
  const headers = captured?.init.headers as Record<string, string>;
  assert.equal(headers["x-api-key"], secret);
  assert.equal(headers["anthropic-version"], "2023-06-01");
  const body = JSON.parse(String(captured?.init.body)) as Record<string, unknown>;
  assert.equal(body.model, "claude-haiku-5-5");
  assert.equal(body.max_tokens, 600);
  assert.equal(body.system, "regras");
  assert.deepEqual(body.messages, [{ role: "user", content: "dados" }]);
  assert.equal(JSON.stringify(body).includes(secret), false);
});

test("o modelo pode ser trocado por ambiente", () => {
  assert.equal(getLlmModel(), "claude-haiku-5-5");
  process.env.ANTHROPIC_MODEL = "  claude-sonnet-5-5 ";
  assert.equal(getLlmModel(), "claude-sonnet-5-5");
});

test("sem chave configurada o provedor fica indisponível", async () => {
  process.env.ANTHROPIC_API_KEY = "   ";
  assert.equal(isLlmConfigured(), false);
  await assert.rejects(
    generateCoachText(prompt, async () => okResponse([])),
    LlmUnavailableError,
  );
});

test("erros do provedor viram LlmUnavailableError sem vazar a chave", async () => {
  const failures: Array<typeof fetch> = [
    async () => {
      throw new Error(`falha de rede com ${secret}`);
    },
    async () => new Response(`corpo com ${secret}`, { status: 500 }),
    async () => okResponse([]),
    async () => okResponse([{ type: "text", text: "   " }]),
  ];
  for (const failing of failures) {
    await assert.rejects(generateCoachText(prompt, failing), (error: unknown) => {
      assert.ok(error instanceof LlmUnavailableError);
      assert.equal(error.message.includes(secret), false);
      return true;
    });
  }
  await assert.rejects(
    generateCoachText(prompt, async () => new Response("", { status: 429 })),
    /HTTP 429/,
  );
});

test("lê o corpo JSON com validação e limite de tamanho", async () => {
  const post = (body: string, headers: Record<string, string> = {}) =>
    new Request("http://localhost/api", { method: "POST", body, headers });

  const valid = await readJsonBody(post('{"enemy":"Ahri"}'));
  assert.deepEqual(valid.ok && valid.value, { enemy: "Ahri" });

  for (const [body, status] of [
    ["[1,2]", 400],
    ['"texto"', 400],
    ["{quebrado", 400],
    ["x".repeat(5000), 413],
  ] as const) {
    const result = await readJsonBody(post(body));
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.response.status, status);
  }

  const declared = await readJsonBody(post("{}", { "content-length": "999999" }));
  assert.equal(declared.ok === false && declared.response.status, 413);
});

test("valida ids numéricos e listas de ids", () => {
  assert.equal(isInteger(5), true);
  for (const value of [0, -1, 1.5, "5", null]) assert.equal(isInteger(value), false);
  assert.equal(optionalId(undefined), null);
  assert.equal(optionalId(7), 7);
  assert.equal(optionalId("7"), undefined);
  assert.deepEqual(idArray(undefined, 3), []);
  assert.deepEqual(idArray([1, 2], 3), [1, 2]);
  assert.equal(idArray([1, 2, 3, 4], 3), null);
  assert.equal(idArray([1, "2"], 3), null);
  assert.equal(idArray("1", 3), null);
});

test("limita as requisições de IA por visitante e informa quando tentar de novo", async () => {
  const request = () =>
    new Request("http://localhost/api", { headers: { "x-forwarded-for": "203.0.113.77" } });
  let blocked: Response | null = null;
  for (let attempt = 0; attempt < 20 && !blocked; attempt += 1) blocked = enforceAiLimits(request());

  assert.ok(blocked, "o limite por visitante deveria ser atingido");
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("retry-after")) >= 1);
  assert.equal(blocked.headers.get("cache-control"), "private, no-store");
  assert.equal(enforceAiLimits(new Request("http://localhost/api", { headers: { "x-forwarded-for": "198.51.100.1" } })), null);
});
