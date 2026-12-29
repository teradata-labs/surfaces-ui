import { randomUUID } from "node:crypto";
import { type Usage, callCost, estimateCall, estimateTokens, looksCached, BudgetStop, CacheSuspected, Ledger, type CostSource, type Price } from "./cost.ts";
import { type Secrets, redact } from "./env.ts";

export type Part = { type: "text"; text: string } | { type: "image"; mediaType: string; base64: string };
export interface Message {
  role: "system" | "user" | "assistant";
  content: string | Part[];
}

export interface ModelRequest {
  /** What this call is, for the ledger and for errors: `surfaces/claude-sonnet-5-5/e1/build/1`. */
  id: string;
  kind: "build" | "edit" | "judge" | "probe" | "live";
  model: string;
  messages: Message[];
  maxTokens: number;
  /** What the call is for, so the fake model can answer it. Not sent to the gateway. */
  meta?: { side?: string; eval?: string; turn?: string; /** The conversation this call belongs to, so a route that keeps sessions can drop them when it ends. */ chain?: string; /** Docs mode: give this call the component-docs tool (the Surfaces side). */ docs?: boolean };
}

export interface ModelReply {
  text: string;
  usage: Usage;
  seconds: number;
  /** The model that answered, as the gateway says; differs from the one asked for when the gateway falls back. */
  answeredBy: string;
  finish: string | null;
  usd: number | undefined;
  costSource: CostSource;
  attempts: number;
  /** Use by a model other than the one asked for (a title or summary call by a harness): not the eval, and reported apart. */
  overhead?: { model: string; usd: number; tokens: number }[];
  /** How many times the route continued a reply that reached the output limit (headless Claude Code does, and then the reply is longer than the limit). */
  continued?: number;
  /** Docs mode: the calls of the component-docs tool this reply made and what their results added. */
  docs?: import("./docs.ts").DocsUse;
}

/** Something that can answer a request: the gateway, or the fake model. */
export interface Model {
  call(request: ModelRequest): Promise<ModelReply>;
  /** Called when a conversation has made all its steps; a route that keeps sessions deletes them here. */
  endChain?(chain: string): void;
}

/** True for failures worth another try: the gateway's own 5xx, a rate limit, and the transient sign-in errors it shows while its upstream credential refreshes. */
export function isRetryable(status: number, body: string): boolean {
  if (status >= 500 || status === 429 || status === 408) return true;
  if (status === 401 || status === 403) return true;
  return /BedrockException|security token|invalid_grant|JWT|try again|overloaded|timeout/i.test(body) && status >= 400;
}

/** Seconds to wait before attempt `n + 1`: 5, 10, 20, 40 with a little jitter, capped at a minute. */
export const backoffSeconds = (attempt: number, jitter = 0): number => Math.min(60, 5 * 2 ** (attempt - 1)) + jitter;

export interface GatewayOptions {
  baseUrl: string;
  secrets: Secrets;
  ledger: Ledger;
  /** Per-model prices the gateway reported, laid over the prices file. */
  prices?: Record<string, Price>;
  maxAttempts?: number;
  /** How long one request may take, in milliseconds. Default 20 minutes (a long page is a long reply). */
  timeoutMs?: number;
  sleep?: (seconds: number) => Promise<void>;
  /** The clock, in milliseconds. Tests move it. */
  now?: () => number;
  fetch?: typeof fetch;
}

type OpenAiPart = { type: "text"; text: string; cache_control?: { type: "ephemeral" } } | { type: "image_url"; image_url: { url: string }; cache_control?: { type: "ephemeral" } };
type OpenAiMessage = { role: Message["role"]; content: string | OpenAiPart[] };

const toOpenAi = (messages: Message[]): OpenAiMessage[] =>
  messages.map((m) => ({
    role: m.role,
    content: typeof m.content === "string" ? m.content : m.content.map((p): OpenAiPart => (p.type === "text" ? { type: "text", text: p.text } : { type: "image_url", image_url: { url: `data:${p.mediaType};base64,${p.base64}` } })),
  }));

/**
 * Prompt caching, on for both sides, as a developer would have it. OpenAI and Gemini models cache a repeated prefix on
 * their own; Anthropic's models (through LiteLLM) cache only up to a marked breakpoint, so those get marks.
 */
export const needsCacheMarks = (model: string): boolean => /claude/i.test(model);

/**
 * Marks at most three breakpoints (Anthropic allows four): the system message, which is the Surfaces side's shipped
 * prompt and the same across calls; and the last two user messages, so a step of a chain reads the whole conversation
 * before it from the cache (the earlier mark is the one the previous step wrote) and writes the new one for the next.
 */
export function withCacheMarks(messages: OpenAiMessage[]): OpenAiMessage[] {
  const marked = new Set<number>();
  const system = messages.findIndex((m) => m.role === "system");
  if (system >= 0) marked.add(system);
  const users = messages.map((m, i) => (m.role === "user" ? i : -1)).filter((i) => i >= 0);
  for (const i of users.slice(-2)) marked.add(i);
  return messages.map((m, i) => {
    if (!marked.has(i)) return m;
    const parts: OpenAiPart[] = typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content.map((p) => ({ ...p }));
    const last = parts[parts.length - 1];
    if (last) last.cache_control = { type: "ephemeral" };
    return { ...m, content: parts };
  });
}

/** The chat-completions body for a request, with cache marks where the model needs them. */
export function requestBody(request: Pick<ModelRequest, "model" | "messages" | "maxTokens">, tokenField: "max_tokens" | "max_completion_tokens", user: string) {
  const messages = toOpenAi(request.messages);
  return { model: request.model, messages: needsCacheMarks(request.model) ? withCacheMarks(messages) : messages, [tokenField]: request.maxTokens, user };
}

const promptText = (messages: Message[]) => messages.map((m) => (typeof m.content === "string" ? m.content : m.content.map((p) => (p.type === "text" ? p.text : "x".repeat(3000))).join("\n"))).join("\n");

/** The gateway: an OpenAI-compatible chat route on the LiteLLM server, budgeted, retried and guarded against its cache. */
export class Gateway implements Model {
  private readonly options: GatewayOptions;
  constructor(options: GatewayOptions) {
    this.options = options;
  }

  async call(request: ModelRequest): Promise<ModelReply> {
    const { ledger, secrets } = this.options;
    const estimate = estimateCall(request.model, estimateTokens(promptText(request.messages)), request.maxTokens, this.options.prices);
    if (!ledger.reserve(estimate)) throw new BudgetStop(ledger.spent + ledger.reserved, estimate, ledger.ceiling);
    const key = secrets.LITE_LLM_API_KEY;
    const base = secrets.LITE_LLM_API_URL ?? this.options.baseUrl;
    if (!key || !base) {
      ledger.release(estimate);
      throw new Error("The gateway address or key is missing: set LITE_LLM_API_URL and LITE_LLM_API_KEY, or point BENCH_ENV_FILE at a file that has them.");
    }
    const doFetch = this.options.fetch ?? fetch;
    const sleep = this.options.sleep ?? ((s: number) => new Promise<void>((r) => setTimeout(r, s * 1000)));
    const now = this.options.now ?? Date.now;
    const max = this.options.maxAttempts ?? 4;
    let tokenField: "max_tokens" | "max_completion_tokens" = "max_tokens";
    let lastError = "";
    for (let attempt = 1; attempt <= max; attempt++) {
      const started = now();
      try {
        const response = await doFetch(`${base.replace(/\/+$/, "")}/v1/chat/completions`, {
          method: "POST",
          headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "cache-control": "no-cache" },
          body: JSON.stringify(requestBody(request, tokenField, `baseline-${randomUUID()}`)),
          signal: AbortSignal.timeout(this.options.timeoutMs ?? 20 * 60 * 1000),
        });
        const text = await response.text();
        const seconds = (now() - started) / 1000;
        if (!response.ok) {
          lastError = `The gateway answered ${response.status}: ${redact(text, secrets).slice(0, 300)}`;
          if (response.status === 400 && tokenField === "max_tokens" && /max_completion_tokens/i.test(text)) {
            tokenField = "max_completion_tokens";
            attempt--;
            continue;
          }
          if (isRetryable(response.status, text) && attempt < max) {
            await sleep(backoffSeconds(attempt, Math.random()));
            continue;
          }
          ledger.release(estimate);
          throw new Error(lastError);
        }
        const json = JSON.parse(text) as { model?: string; choices?: { message?: { content?: unknown }; finish_reason?: string }[]; usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number; cache_creation_tokens?: number }; cache_creation_input_tokens?: number } };
        const written = json.usage?.cache_creation_input_tokens ?? json.usage?.prompt_tokens_details?.cache_creation_tokens ?? 0;
        const usage: Usage = {
          input: Math.max(0, (json.usage?.prompt_tokens ?? 0) - (json.usage?.prompt_tokens_details?.cached_tokens ?? 0) - written),
          output: json.usage?.completion_tokens ?? 0,
          cacheRead: json.usage?.prompt_tokens_details?.cached_tokens ?? 0,
          cacheWrite: written,
        };
        const content = json.choices?.[0]?.message?.content;
        const reply = typeof content === "string" ? content : Array.isArray(content) ? content.map((c: { text?: string }) => c.text ?? "").join("") : "";
        const cost = callCost(request.model, usage, response.headers.get("x-litellm-response-cost"), this.options.prices);
        ledger.settle(estimate, { id: request.id, model: request.model, kind: request.kind, usd: cost.usd, source: cost.source, input: usage.input, output: usage.output });
        // Checked after the spend is booked: a copy from the cache is not billed, but the run stops all the same.
        if (looksCached(seconds, usage.output)) throw new CacheSuspected(request.id);
        return { text: reply, usage, seconds, answeredBy: json.model ?? request.model, finish: json.choices?.[0]?.finish_reason ?? null, usd: cost.usd, costSource: cost.source, attempts: attempt };
      } catch (error) {
        if (error instanceof CacheSuspected || error instanceof BudgetStop) throw error;
        const message = redact(error instanceof Error ? error.message : String(error), secrets);
        if (message === lastError) throw new Error(message);
        lastError = message;
        if (attempt < max && /fetch failed|timeout|ECONNRESET|socket|network/i.test(message)) {
          await sleep(backoffSeconds(attempt));
          continue;
        }
        ledger.release(estimate);
        throw new Error(message);
      }
    }
    ledger.release(estimate);
    throw new Error(lastError || "The gateway did not answer.");
  }
}

/** Lists the models the gateway offers and, where it says so, their prices per million tokens (LiteLLM's `/model/info`). */
export async function gatewayPrices(secrets: Secrets, wanted: string[], doFetch: typeof fetch = fetch): Promise<{ prices: Record<string, Price>; offered: string[] }> {
  const key = secrets.LITE_LLM_API_KEY;
  const base = secrets.LITE_LLM_API_URL?.replace(/\/+$/, "");
  if (!key || !base) throw new Error("The gateway address or key is missing.");
  const headers = { authorization: `Bearer ${key}` };
  const offered: string[] = [];
  const prices: Record<string, Price> = {};
  try {
    const list = (await (await doFetch(`${base}/v1/models`, { headers, signal: AbortSignal.timeout(30_000) })).json()) as { data?: { id: string }[] };
    offered.push(...(list.data ?? []).map((m) => m.id));
  } catch (error) {
    throw new Error(`Could not list the gateway's models: ${redact(String(error), secrets)}`);
  }
  try {
    const info = (await (await doFetch(`${base}/model/info`, { headers, signal: AbortSignal.timeout(30_000) })).json()) as { data?: { model_name: string; model_info?: { input_cost_per_token?: number; output_cost_per_token?: number; cache_read_input_token_cost?: number; cache_creation_input_token_cost?: number } }[] };
    for (const item of info.data ?? []) {
      if (!wanted.includes(item.model_name)) continue;
      const i = item.model_info;
      if (i?.input_cost_per_token === undefined || i?.output_cost_per_token === undefined || i.input_cost_per_token === null) continue;
      // A gateway that lists 0 and 0 has no price for the model: that is not free.
      if (!i.input_cost_per_token && !i.output_cost_per_token) continue;
      prices[item.model_name] = { input: i.input_cost_per_token * 1e6, output: i.output_cost_per_token * 1e6, cacheRead: i.cache_read_input_token_cost !== undefined && i.cache_read_input_token_cost !== null ? i.cache_read_input_token_cost * 1e6 : null, cacheWrite: i.cache_creation_input_token_cost !== undefined && i.cache_creation_input_token_cost !== null ? i.cache_creation_input_token_cost * 1e6 : null };
    }
  } catch {
    // Not every gateway exposes /model/info to a key: the prices file and the per-call cost header stand in.
  }
  return { prices, offered };
}
