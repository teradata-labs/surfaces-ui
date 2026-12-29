import { describe, expect, it, vi } from "vitest";
import { BudgetStop, CacheSuspected, Ledger, estimateCachedCall, estimateCall } from "./cost.ts";
import { Gateway, backoffSeconds, gatewayPrices, isRetryable, requestBody } from "./gateway.ts";

const SECRETS = { LITE_LLM_API_KEY: "sk-test-secret-value-123", LITE_LLM_API_URL: "https://gateway.example" };
const request = { id: "t", kind: "build" as const, model: "claude-sonnet-5-5", messages: [{ role: "user" as const, content: "hi" }], maxTokens: 1000 };
const ok = (body: object, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status: 200, headers });
const answer = (output = 100) => ({ model: "claude-sonnet-5-5", choices: [{ message: { content: "reply" }, finish_reason: "stop" }], usage: { prompt_tokens: 50, completion_tokens: output } });

/** A gateway on a fake clock: each call takes `secondsPerCall` seconds (two ticks of the clock, one at its start and one at its end). */
function gateway(fetchImpl: (url: string, init: RequestInit) => Promise<Response>, ceiling = 5, secondsPerCall = 6) {
  const ledger = new Ledger(undefined, ceiling);
  const sleeps: number[] = [];
  let clock = 0;
  const now = () => (clock += (secondsPerCall * 1000) / 2);
  const g = new Gateway({ baseUrl: "", secrets: SECRETS, ledger, fetch: fetchImpl as typeof fetch, sleep: async (s) => void sleeps.push(s), now });
  return { g, ledger, sleeps };
}

describe("gateway", () => {
  it("sends no-cache, a fresh user id each time, and the key only as a bearer token", async () => {
    const seen: { headers: Record<string, string>; body: { user: string; max_tokens: number } }[] = [];
    const { g } = gateway(async (_url, init) => {
      seen.push({ headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
      return ok(answer(10));
    });
    await g.call(request);
    await g.call(request);
    expect(seen[0]!.headers["cache-control"]).toBe("no-cache");
    expect(seen[0]!.headers.authorization).toBe(`Bearer ${SECRETS.LITE_LLM_API_KEY}`);
    expect(seen[0]!.body.user).not.toBe(seen[1]!.body.user);
    expect(JSON.stringify(seen.map((s) => s.body))).not.toContain(SECRETS.LITE_LLM_API_KEY);
  });

  it("books the gateway's reported cost, else the price", async () => {
    const withHeader = gateway(async () => ok(answer(10), { "x-litellm-response-cost": "0.0123" }));
    const reply = await withHeader.g.call(request);
    expect(reply.usd).toBe(0.0123);
    expect(reply.costSource).toBe("gateway");
    expect(withHeader.ledger.spent).toBeCloseTo(0.0123);
    const without = gateway(async () => ok({ ...answer(1000), usage: { prompt_tokens: 1000, completion_tokens: 1000 } }));
    const second = await without.g.call(request);
    expect(second.costSource).toBe("prices");
    expect(second.usd).toBeCloseTo((1000 * 2 + 1000 * 10) / 1e6, 8);
  });

  it("retries a 5xx and transient auth errors with backoff, then succeeds", async () => {
    let n = 0;
    const { g, sleeps } = gateway(async () => (++n === 1 ? new Response("upstream down", { status: 502 }) : n === 2 ? new Response("BedrockException: security token invalid", { status: 403 }) : ok(answer(5))));
    const reply = await g.call(request);
    expect(reply.attempts).toBe(3);
    expect(sleeps).toHaveLength(2);
    expect(sleeps[1]!).toBeGreaterThan(sleeps[0]! - 1);
  });

  it("does not retry a bad request, releases its reservation, and keeps the key out of the error", async () => {
    const { g, ledger } = gateway(async () => new Response(`bad request for ${SECRETS.LITE_LLM_API_KEY}`, { status: 400 }));
    const error = (await g.call(request).catch((e) => e)) as Error;
    expect(String(error.message)).toContain("400");
    expect(error.message).not.toContain(SECRETS.LITE_LLM_API_KEY);
    expect(ledger.reserved).toBe(0);
  });

  it("gives up after the attempts and says so", async () => {
    const { g } = gateway(async () => new Response("down", { status: 503 }));
    await expect(g.call(request)).rejects.toThrow(/503/);
  });

  it("switches to max_completion_tokens when the model asks for it", async () => {
    const bodies: string[] = [];
    const { g } = gateway(async (_u, init) => {
      bodies.push(String(init.body));
      return bodies.length === 1 ? new Response("Unsupported parameter: max_tokens. Use max_completion_tokens.", { status: 400 }) : ok(answer(5));
    });
    await g.call(request);
    expect(bodies[1]).toContain("max_completion_tokens");
  });

  it("stops at the ceiling before calling, using the pessimistic estimate", async () => {
    const fetchSpy = vi.fn(async () => ok(answer(5)));
    const { g } = gateway(fetchSpy as never, 0.001);
    await expect(g.call(request)).rejects.toBeInstanceOf(BudgetStop);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("treats a quick reply with a long answer as a cached copy and stops", async () => {
    const { g } = gateway(async () => ok(answer(2000)), 5, 1);
    await expect(g.call(request)).rejects.toBeInstanceOf(CacheSuspected);
  });

  it("reads usage with cache tokens apart", async () => {
    const { g } = gateway(async () => ok({ ...answer(10), usage: { prompt_tokens: 1000, completion_tokens: 10, prompt_tokens_details: { cached_tokens: 400 } } }));
    const reply = await g.call(request);
    expect(reply.usage).toEqual({ input: 600, output: 10, cacheRead: 400, cacheWrite: 0 });
  });
});

describe("retry rules", () => {
  it("knows what is worth another try", () => {
    expect(isRetryable(500, "")).toBe(true);
    expect(isRetryable(429, "")).toBe(true);
    expect(isRetryable(401, "")).toBe(true);
    expect(isRetryable(400, "bad json")).toBe(false);
    expect(isRetryable(404, "no model")).toBe(false);
  });
  it("backs off and caps", () => {
    expect([1, 2, 3, 4, 5, 9].map((a) => backoffSeconds(a))).toEqual([5, 10, 20, 40, 60, 60]);
  });
});

describe("gatewayPrices", () => {
  it("reads per-token prices as per-million and lists the models", async () => {
    const responses = [{ data: [{ id: "gpt-6-luna" }] }, { data: [{ model_name: "gpt-6-luna", model_info: { input_cost_per_token: 0.000001, output_cost_per_token: 0.000004 } }, { model_name: "other", model_info: { input_cost_per_token: 1, output_cost_per_token: 1 } }] }];
    let i = 0;
    const found = await gatewayPrices(SECRETS, ["gpt-6-luna"], (async () => new Response(JSON.stringify(responses[i++]))) as typeof fetch);
    expect(found.offered).toEqual(["gpt-6-luna"]);
    expect(found.prices["gpt-6-luna"]).toMatchObject({ input: 1, output: 4 });
    expect(found.prices.other).toBeUndefined();
  });
});

describe("prompt caching, on for both sides", () => {
  const conversation = [
    { role: "system" as const, content: "the shipped prompt" },
    { role: "user" as const, content: "build it" },
    { role: "assistant" as const, content: "the page" },
    { role: "user" as const, content: "edit it" },
    { role: "assistant" as const, content: "the edited page" },
    { role: "user" as const, content: "edit it again" },
  ];
  const marks = (body: ReturnType<typeof requestBody>) =>
    body.messages.flatMap((m, i) => (typeof m.content !== "string" && m.content.some((p) => p.cache_control) ? [i] : []));

  it("marks a Claude model's system message and its last two requests, and nothing else", () => {
    const body = requestBody({ model: "claude-sonnet-5-5", messages: conversation, maxTokens: 100 }, "max_tokens", "u");
    expect(marks(body)).toEqual([0, 3, 5]);
    expect(body.messages[5]!.content).toEqual([{ type: "text", text: "edit it again", cache_control: { type: "ephemeral" } }]);
  });
  it("marks the HTML side the same way, though it has no system message", () => {
    const body = requestBody({ model: "claude-haiku-5-5", messages: conversation.slice(1), maxTokens: 100 }, "max_tokens", "u");
    expect(marks(body)).toEqual([2, 4]);
  });
  it("leaves other vendors' messages as they are: they cache a repeated prefix on their own", () => {
    for (const model of ["gpt-6-luna", "gemini-2.5-pro"]) {
      const body = requestBody({ model, messages: conversation, maxTokens: 100 }, "max_completion_tokens", "u");
      expect(marks(body)).toEqual([]);
      expect(body.messages.map((m) => m.content)).toEqual(conversation.map((m) => m.content));
    }
  });
  it("prices a cached step below the same step uncached, and charges a write only where the provider does", () => {
    const tokens = { read: 30_000, write: 3_000, output: 2_000 };
    expect(estimateCachedCall("claude-sonnet-5-5", tokens, true)).toBeLessThan(estimateCall("claude-sonnet-5-5", 33_000, 2_000));
    expect(estimateCachedCall("gemini-2.5-pro", { read: 0, write: 1_000_000, output: 0 }, false)).toBeCloseTo(1.25);
  });
});
