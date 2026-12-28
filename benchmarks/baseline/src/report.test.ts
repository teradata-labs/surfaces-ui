import { describe, expect, it } from "vitest";
import { median, report } from "./report.ts";
import type { CallRecord } from "./store.ts";

const call = (o: Partial<CallRecord>): CallRecord => ({ id: "x", side: "surfaces", model: "m", eval: "e1", turn: "build", run: 1, maxTokens: 1, status: "ok", usage: { input: 10, output: 100, cacheRead: 0, cacheWrite: 0 }, usd: 0.1, seconds: 10, validity: { valid: true }, at: "", ...o });

describe("report", () => {
  it("takes medians", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeUndefined();
  });
  it("makes tables per model and side, build against edit, checks and the live track", () => {
    const render = (pass: boolean[]) => ({ rendered: true, consoleErrors: 0, failedRequests: 0, notices: [], alerts: [], axeRules: 2, axeNodes: 3, axeSerious: 1, checks: pass.map((p, i) => ({ id: `c${i}`, label: `check ${i}`, pass: p })), overflowX: false, height: 1, probe: null });
    const calls = [
      call({ id: "a", usd: 0.2, render: render([true, false]), judge: { model: "g", scores: {}, overall: 4, summary: "" } }),
      call({ id: "b", turn: "edit", usd: 0.4, validity: { valid: false, slips: [{ message: 0, path: "/x", text: "Unknown component 7", scope: "component" }] }, render: render([false, false]) }),
      call({ id: "c", side: "html", usd: 0.3, validity: { valid: false, html: { complete: false, hasDoctype: true, htmlClosed: false, scriptsBalanced: true, jsSyntaxErrors: 0, externalHosts: [], bytes: 5 } }, render: render([true, true]) }),
      call({ id: "d", side: "live", eval: "e5", live: { statements: 6, failed: 1, errors: ["bad column"], sqlMs: 900, catalog: 2 } }),
      call({ id: "e", status: "error", error: "gateway 500" }),
    ];
    const text = report(calls, { label: "t", spent: 1.234 });
    expect(text).toContain("## Live-query track");
    expect(text).toMatch(/\| m \| e5 \| build \| 1 \| yes \| – \| 6 \| 1 \| 900 \|/);
    expect(text).toContain("### Build against edit");
    expect(text).toContain("| m | surfaces | build |");
    expect(text).toContain("Unknown component N");
    expect(text).toContain("e1.build.c0");
    expect(text).toContain("gateway 500");
    expect(text).toContain("$1.23");
    // The live call is reported apart from the comparison, not in it.
    expect(text.split("### Overall by side")[1]!.split("###")[0]).not.toContain("live");
  });
});
