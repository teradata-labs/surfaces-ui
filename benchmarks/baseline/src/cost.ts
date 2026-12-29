import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import prices from "./prices.json" with { type: "json" };

export interface Usage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}
export const noUsage = (): Usage => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });

export interface Price {
  input: number | null;
  output: number | null;
  cacheRead?: number | null;
  cacheWrite?: number | null;
}

/** The prices file's entry for a model, with any `overrides` (for example prices the gateway reported) laid over it. */
export function priceOf(model: string, overrides: Record<string, Price> = {}): Price | undefined {
  const listed = (prices as unknown as Record<string, Price>)[model];
  const over = overrides[model];
  if (!listed && !over) return undefined;
  return { ...(listed ?? { input: null, output: null }), ...Object.fromEntries(Object.entries(over ?? {}).filter(([, v]) => v !== null && v !== undefined)) };
}

/** USD for these tokens at a price, or undefined when the price lacks input or output (never guessed). */
export function costFromPrice(price: Price | undefined, usage: Usage): number | undefined {
  if (!price || price.input === null || price.input === undefined || price.output === null || price.output === undefined) return undefined;
  const cacheRead = price.cacheRead ?? price.input;
  const cacheWrite = price.cacheWrite ?? price.input;
  return (usage.input * price.input + usage.output * price.output + usage.cacheRead * cacheRead + usage.cacheWrite * cacheWrite) / 1_000_000;
}

export type CostSource = "gateway" | "prices" | "claude-code" | "unknown";

/**
 * The cost of one call. The gateway's own figure (the `x-litellm-response-cost` header) wins when it is a positive
 * number; otherwise the prices file; otherwise unknown, which the budget treats pessimistically.
 */
export function callCost(model: string, usage: Usage, headerCost: string | number | null | undefined, overrides: Record<string, Price> = {}): { usd: number | undefined; source: CostSource } {
  const reported = headerCost === null || headerCost === undefined || headerCost === "" ? Number.NaN : Number(headerCost);
  if (Number.isFinite(reported) && reported > 0) return { usd: reported, source: "gateway" };
  const listed = costFromPrice(priceOf(model, overrides), usage);
  if (listed !== undefined) return { usd: listed, source: "prices" };
  return { usd: undefined, source: "unknown" };
}

/**
 * Expected cost of a call with prompt caching on: `read` tokens at the cache-read price, `write` tokens at the
 * cache-write price where the provider charges one (Anthropic's, when `marked`), else at the input price, and the reply.
 * A model with no price counts at the same high default as `estimateCall`.
 */
export function estimateCachedCall(model: string, tokens: { read: number; write: number; output: number }, marked: boolean, overrides: Record<string, Price> = {}): number {
  const price = priceOf(model, overrides);
  const input = price?.input ?? 10;
  const output = price?.output ?? 40;
  const read = price?.cacheRead ?? input;
  const write = marked ? (price?.cacheWrite ?? input * 1.25) : input;
  return (tokens.read * read + tokens.write * write + tokens.output * output) / 1_000_000;
}

/** About four characters to a token, rounded up. Only for budgeting, where being high is the safe error. */
export const estimateTokens = (text: string): number => Math.ceil(text.length / 3);

/** Pessimistic cost of a call before it is made: the whole prompt, and the reply as long as it is allowed to be. A model with no price counts at a high default. */
export function estimateCall(model: string, promptTokens: number, maxTokens: number, overrides: Record<string, Price> = {}): number {
  const price = priceOf(model, overrides);
  const input = price?.input ?? 10;
  const output = price?.output ?? 40;
  return (promptTokens * input + maxTokens * output) / 1_000_000;
}

export interface LedgerEntry {
  id: string;
  at: string;
  model: string;
  kind: string;
  usd: number;
  source: CostSource;
  input: number;
  output: number;
}

/** The spend so far, kept in a file with one line per call so a stopped run's spend is never forgotten. */
export class Ledger {
  spent = 0;
  /** Money set aside for calls in flight. */
  reserved = 0;
  readonly file: string | undefined;
  readonly ceiling: number;
  constructor(file: string | undefined, ceiling: number) {
    this.file = file;
    this.ceiling = ceiling;
    if (file && existsSync(file)) {
      for (const line of readFileSync(file, "utf8").split("\n")) {
        if (!line.trim()) continue;
        try {
          this.spent += (JSON.parse(line) as LedgerEntry).usd || 0;
        } catch {
          // A torn last line from a killed run: the call's cost is unknown, so the ceiling is held a little lower.
          this.spent += 0.05;
        }
      }
    }
  }

  /** True when a call that may cost `estimate` still fits under the ceiling. */
  fits(estimate: number): boolean {
    return this.spent + this.reserved + estimate <= this.ceiling;
  }

  /** Sets money aside for a call about to be made; false (and nothing set aside) when it would not fit. */
  reserve(estimate: number): boolean {
    if (!this.fits(estimate)) return false;
    this.reserved += estimate;
    return true;
  }

  /** Settles a call: gives back what was set aside and records what it cost. An unknown cost is booked at the estimate. */
  settle(estimate: number, entry: Omit<LedgerEntry, "at" | "usd"> & { usd: number | undefined }) {
    this.reserved = Math.max(0, this.reserved - estimate);
    const usd = entry.usd ?? estimate;
    this.spent += usd;
    if (this.file) {
      mkdirSync(path.dirname(this.file), { recursive: true });
      appendFileSync(this.file, `${JSON.stringify({ ...entry, usd, at: new Date().toISOString() })}\n`);
    }
  }

  /** Gives back what was set aside for a call that never ran. */
  release(estimate: number) {
    this.reserved = Math.max(0, this.reserved - estimate);
  }
}

/** Raised when the next call would pass the ceiling. The run stops cleanly: what is done is kept. */
export class BudgetStop extends Error {
  readonly spent: number;
  readonly estimate: number;
  readonly ceiling: number;
  constructor(spent: number, estimate: number, ceiling: number) {
    super(`Budget stop: $${spent.toFixed(2)} spent, the next call may cost up to $${estimate.toFixed(2)}, ceiling $${ceiling.toFixed(2)}.`);
    this.spent = spent;
    this.estimate = estimate;
    this.ceiling = ceiling;
  }
}

/**
 * The gateway has a response cache that has ignored `Cache-Control` before. A reply that came back in under three
 * seconds with more than 500 tokens written cannot have been generated, so it is a copy: stop, never count it.
 */
export function looksCached(seconds: number, outputTokens: number): boolean {
  return seconds < 3 && outputTokens > 500;
}

export class CacheSuspected extends Error {
  readonly id: string;
  constructor(id: string) {
    super(`The reply for ${id} came back in under 3 s with more than 500 tokens: it is a copy from the gateway's cache. Stopping; nothing from it is kept.`);
    this.id = id;
  }
}

/** `max_tokens` for a run: one lower per run, so two runs of one request are never the same request to a cache. */
export const maxTokensFor = (max: number, run: number): number => max - (run - 1);
