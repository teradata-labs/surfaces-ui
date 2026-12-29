import { describe, expect, it } from "vitest";
import { compareSets, parseSets, pooled } from "./compare.ts";
import type { CallRecord } from "./store.ts";

const call = (o: Partial<CallRecord> & { pass?: boolean[] }): CallRecord => {
  const { pass = [true], ...rest } = o;
  return { id: "x", side: "surfaces", model: "m", eval: "e1", turn: "build", run: 1, maxTokens: 1, status: "ok", usage: { input: 1, output: 100, cacheRead: 0, cacheWrite: 0 }, usd: 0.1, seconds: 10, validity: { valid: true }, at: "", render: { rendered: true, consoleErrors: 0, failedRequests: 0, notices: [], alerts: [], axeRules: 0, axeNodes: 0, axeSerious: 0, checks: pass.map((p, i) => ({ id: `c${i}`, label: `check ${i}`, pass: p })), overflowX: false, height: 1, probe: null }, ...rest };
};

describe("compare", () => {
  it("reads name=folder@side sets and keeps only build and edit records that were answered", () => {
    const files: Record<string, string> = {
      "/a/calls.json": JSON.stringify([call({ side: "html" }), call({ side: "surfaces" }), call({ side: "surfaces", turn: "edit2" }), call({ side: "surfaces", status: "error" })]),
    };
    const sets = parseSets("HTML=/a@html; Surfaces, new=/a@surfaces", (f) => files[f]!);
    expect(sets.map((s) => [s.name, s.calls.length])).toEqual([["HTML", 1], ["Surfaces, new", 1]]);
    expect(() => parseSets("nonsense", () => "[]")).toThrow(/name=folder/);
  });

  it("pools checks, counts pages that pass everything, and puts the sets side by side", () => {
    const a = { name: "A", calls: [call({ pass: [true, true] }), call({ turn: "edit", pass: [true, false], seconds: 20, usd: 0.3, usage: { input: 1, output: 300, cacheRead: 0, cacheWrite: 0 } })] };
    const b = { name: "B", calls: [call({ pass: [true, true] }), call({ turn: "edit", pass: [true, true], render: { ...call({ pass: [true, true] }).render!, axeRules: 2 } })] };
    expect(pooled(a.calls)).toEqual({ pass: 3, total: 4 });
    const text = compareSets([a, b]);
    expect(text).toContain("| measure | A | B |");
    expect(text).toContain("| checks passed (pooled) | 3/4 (75%) | 4/4 (100%) |");
    expect(text).toContain("| pages passing every check | 1/2 (50%) | 2/2 (100%) |");
    expect(text).toContain("| median output tokens, edit | 300 | 100 |");
    expect(text).toContain("| pages with an axe violation | 0/2 (0%) | 1/2 (50%) |");
    expect(text).toContain("| e1 | 3/4 (75%) | 4/4 (100%) |");
    expect(text).toContain("e1.edit.c1 (check 1) | 0/1 (0%) | 1/1 (100%) |");
    expect(text).not.toContain("e1.build.c0");
  });
});
