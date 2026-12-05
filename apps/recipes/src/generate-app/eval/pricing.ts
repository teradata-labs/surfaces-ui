/** Token counts of one model call, as the Messages API reports them. */
export interface Usage {
  /** Input tokens that were neither read from nor written to the cache. */
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

/** USD per million tokens. */
export interface Price {
  input: number;
  output: number;
  cacheRead: number;
  /** A five-minute cache write: 1.25 times the input price. */
  cacheWrite: number;
}

/**
 * First-party API prices on 5 December 2026. A model that is not listed has no price: its cost is reported as
 * unknown, never guessed.
 */
export const PRICES: Record<string, Price> = {
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  "claude-fable-5-2": { input: 8, output: 40, cacheRead: 0.2, cacheWrite: 10 },
};

export const noUsage = (): Usage => ({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });

export function addUsage(a: Usage, b: Usage): Usage {
  return { input: a.input + b.input, output: a.output + b.output, cacheRead: a.cacheRead + b.cacheRead, cacheWrite: a.cacheWrite + b.cacheWrite };
}

/** The cost of some calls to one model in USD, or undefined when the model has no listed price. */
export function costOf(model: string, usage: Usage): number | undefined {
  const price = PRICES[model];
  if (!price) return undefined;
  return (usage.input * price.input + usage.output * price.output + usage.cacheRead * price.cacheRead + usage.cacheWrite * price.cacheWrite) / 1_000_000;
}
