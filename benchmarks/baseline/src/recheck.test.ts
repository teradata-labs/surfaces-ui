import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Ledger } from "./cost.ts";
import { syntheticFixtures } from "./fixtures.ts";
import type { Model } from "./gateway.ts";
import { emptyProbe } from "./probe.ts";
import { Bench, type Options } from "./runner.ts";
import { Store } from "./store.ts";

const fixtures = syntheticFixtures();
const render = (probe: unknown, checks: { id: string; label: string; pass: boolean }[]) => ({ rendered: true, consoleErrors: 0, failedRequests: 0, notices: [], alerts: [], axeRules: 0, axeNodes: 0, axeSerious: 0, checks, regressions: { count: 0, ids: [] }, overflowX: false, height: 1, probe });

describe("recheck", () => {
  it("re-runs stored probes through the current checks with no model call, and says what changed", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "recheck-"));
    const store = new Store(path.join(dir, "calls.json"));
    const prose = "A first sentence about the month that is long enough to count. A second sentence follows it directly here.\nA third line carries on the same paragraph with more words to reach the length that a reader would call commentary overall.";
    const probe = { ...emptyProbe(), bigNumbers: 4, charts: 1, tables: 1, tableRows: 11, text: `Heading\n${prose}\n` };
    // Stored by an older check that wanted one 200-character line: it failed this page.
    store.put({ id: "html-claude-sonnet-5-5-e1-build-r1", side: "html", model: "claude-sonnet-5-5", eval: "e1", turn: "build", run: 1, maxTokens: 1, status: "ok", at: "", render: render(probe, [{ id: "commentary", label: "old", pass: false }, { id: "chart", label: "x", pass: true }]) });
    store.put({ id: "html-claude-sonnet-5-5-e1-build-r1-nodraw", side: "html", model: "claude-sonnet-5-5", eval: "e1", turn: "edit", run: 1, maxTokens: 1, status: "ok", at: "", render: { ...render(null, []), probe: null } });
    const never: Model = { call: async () => Promise.reject(new Error("no model call in a recheck")) };
    const options: Options = { label: "t", models: ["claude-sonnet-5-5"], sides: ["html"], evals: ["e1"], runs: [1], maxTokens: 1, concurrency: 1, workRoot: dir, fixtures, secrets: {}, fake: false, viewerPort: 1, dataPort: 2, judgeModel: "x" };
    const bench = new Bench(options, never, new Ledger(undefined, 1), store, () => undefined);
    const changed = bench.recheck();
    expect(changed).toEqual([{ id: "html-claude-sonnet-5-5-e1-build-r1", changes: expect.arrayContaining(["commentary: fail -> pass"]) }]);
    const now = store.get("html-claude-sonnet-5-5-e1-build-r1")!.render!;
    expect(now.checks.find((c) => c.id === "commentary")!.pass).toBe(true);
    expect(now.checks.length).toBeGreaterThan(2); // the checks that were not stored are added
    // A page with no stored probe is left as it was.
    expect(store.get("html-claude-sonnet-5-5-e1-build-r1-nodraw")!.render!.checks).toEqual([]);
    // Run again: nothing changes.
    expect(bench.recheck()).toEqual([]);
  });
});

describe("recover", () => {
  it("joins a continued reply from its transcript, clears what was drawn from the half, and makes the page valid", async () => {
    const { writeFileSync, mkdirSync } = await import("node:fs");
    const dir = mkdtempSync(path.join(tmpdir(), "recover-"));
    mkdirSync(path.join(dir, "t", "raw"), { recursive: true });
    writeFileSync(path.join(dir, "t", "raw", "x.txt"), "```html\nonly the end</html>\n```");
    const store = new Store(path.join(dir, "calls.json"));
    store.put({ id: "html-claude-sonnet-5-5-e1-build-r1", side: "html", model: "claude-sonnet-5-5", eval: "e1", turn: "build", run: 1, maxTokens: 100, status: "ok", at: "", rawFile: "raw/x.txt", usage: { input: 1, output: 150, cacheRead: 0, cacheWrite: 0 }, validity: { valid: false }, render: render({ ...emptyProbe() }, []) });
    const row = (o: object) => JSON.stringify(o);
    const transcript = [row({ type: "user", message: { content: "Build" } }), row({ type: "assistant", message: { id: "a", content: [{ type: "text", text: "```html\n<!doctype html><html><body>start " }] } }), row({ type: "user", isMeta: true, message: { content: "Output token limit hit" } }), row({ type: "assistant", message: { id: "b", content: [{ type: "text", text: "```html\nonly the end</body></html>\n```" }] } })].join("\n");
    const options: Options = { label: "t", models: ["claude-sonnet-5-5"], sides: ["html"], evals: ["e1"], runs: [1], maxTokens: 100, concurrency: 1, workRoot: dir, fixtures, secrets: {}, fake: false, viewerPort: 1, dataPort: 2, judgeModel: "x" };
    const bench = new Bench(options, { call: async () => Promise.reject(new Error("no model call")) } as Model, new Ledger(undefined, 1), store, () => undefined);
    expect(bench.recover(() => transcript)).toEqual(["html-claude-sonnet-5-5-e1-build-r1"]);
    const r = store.calls[0]!;
    expect(r.continued).toBe(1);
    expect(r.render).toBeUndefined();
    expect(r.validity!.valid).toBe(true);
    expect((await import("node:fs")).readFileSync(path.join(dir, "t", "raw", "x.txt"), "utf8")).toBe("```html\n<!doctype html><html><body>start only the end</body></html>\n```");
    // Nothing more to do on a second pass.
    expect(bench.recover(() => transcript)).toEqual([]);
  });
});
