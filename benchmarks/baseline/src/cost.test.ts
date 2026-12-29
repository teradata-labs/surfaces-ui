import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BudgetStop, Ledger, callCost, costFromPrice, estimateCall, looksCached, maxTokensFor, priceOf } from "./cost.ts";

describe("cost", () => {
  const usage = { input: 1_000_000, output: 100_000, cacheRead: 0, cacheWrite: 0 };

  it("prices tokens from the prices file", () => {
    expect(costFromPrice(priceOf("claude-sonnet-5-5"), usage)).toBeCloseTo(2 + 1, 6);
    expect(costFromPrice(priceOf("claude-haiku-5-5"), usage)).toBeCloseTo(0.1 + 0.05, 6);
  });

  it("never guesses a price it does not have", () => {
    expect(costFromPrice(priceOf("gpt-6-luna"), usage)).toBeUndefined();
    expect(costFromPrice(priceOf("no-such-model"), usage)).toBeUndefined();
    expect(callCost("gpt-6-luna", usage, null)).toEqual({ usd: undefined, source: "unknown" });
  });

  it("takes the gateway's own figure first, then the prices file", () => {
    expect(callCost("claude-sonnet-5-5", usage, "0.5")).toEqual({ usd: 0.5, source: "gateway" });
    expect(callCost("claude-sonnet-5-5", usage, "0").source).toBe("prices");
    expect(callCost("claude-sonnet-5-5", usage, "nonsense").source).toBe("prices");
    expect(callCost("gpt-6-luna", usage, 0.2).usd).toBe(0.2);
  });

  it("lets gateway-reported prices fill a model the file cannot price", () => {
    const overrides = { "gpt-6-luna": { input: 1, output: 4 } };
    expect(callCost("gpt-6-luna", usage, null, overrides).usd).toBeCloseTo(1 + 0.4, 6);
  });

  it("estimates pessimistically: the whole reply allowance is counted", () => {
    expect(estimateCall("claude-sonnet-5-5", 10_000, 40_000)).toBeCloseTo((10_000 * 2 + 40_000 * 10) / 1e6, 8);
    // An unpriced model counts at a high default, never at zero.
    expect(estimateCall("gpt-6-luna", 10_000, 40_000)).toBeGreaterThan(estimateCall("claude-sonnet-5-5", 10_000, 40_000));
  });

  it("varies max_tokens by run so two runs are never the same request", () => {
    expect([1, 2, 3].map((r) => maxTokensFor(40000, r))).toEqual([40000, 39999, 39998]);
  });

  it("treats a fast reply with a long answer as a cached copy", () => {
    expect(looksCached(2.9, 501)).toBe(true);
    expect(looksCached(2.9, 500)).toBe(false);
    expect(looksCached(3, 5000)).toBe(false);
    expect(looksCached(0.4, 3)).toBe(false);
  });
});

describe("ledger and budget", () => {
  it("sets money aside, refuses a call that would pass the ceiling, and books what was spent", () => {
    const ledger = new Ledger(undefined, 1);
    expect(ledger.reserve(0.6)).toBe(true);
    expect(ledger.reserve(0.6)).toBe(false); // 0.6 held + 0.6 > 1
    ledger.settle(0.6, { id: "a", model: "m", kind: "build", usd: 0.1, source: "prices", input: 1, output: 1 });
    expect(ledger.spent).toBeCloseTo(0.1);
    expect(ledger.reserved).toBe(0);
    expect(ledger.reserve(0.85)).toBe(true);
    expect(ledger.fits(0.1)).toBe(false);
  });

  it("books an unknown cost at the estimate, so it is never free", () => {
    const ledger = new Ledger(undefined, 5);
    ledger.reserve(0.4);
    ledger.settle(0.4, { id: "a", model: "m", kind: "build", usd: undefined, source: "unknown", input: 1, output: 1 });
    expect(ledger.spent).toBeCloseTo(0.4);
  });

  it("remembers spend across runs through its file", () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "ledger-")), "ledger.jsonl");
    const first = new Ledger(file, 10);
    first.reserve(1);
    first.settle(1, { id: "a", model: "m", kind: "build", usd: 0.75, source: "gateway", input: 10, output: 20 });
    expect(readFileSync(file, "utf8").trim().split("\n")).toHaveLength(1);
    const second = new Ledger(file, 10);
    expect(second.spent).toBeCloseTo(0.75);
  });

  it("describes a stop in dollars", () => {
    expect(new BudgetStop(4.9, 0.4, 5).message).toContain("ceiling $5.00");
  });
});
