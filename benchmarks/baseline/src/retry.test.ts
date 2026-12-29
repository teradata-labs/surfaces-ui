import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Ledger } from "./cost.ts";
import { FakeModel } from "./fake.ts";
import { syntheticFixtures } from "./fixtures.ts";
import { type Exchange, editMessages } from "./prompts.ts";
import { compareSets } from "./compare.ts";
import { report } from "./report.ts";
import { type LoadReport, drewBlank, htmlRetry, surfacesRetry } from "./retry.ts";
import { Bench, type Options } from "./runner.ts";
import { type CallRecord, Store, finals, firstAnswers, firstId } from "./store.ts";
import { evalById } from "./evals.ts";
import type { Validity } from "./store.ts";

const bad: Validity = { valid: false, slips: [{ message: 0, path: "/updateComponents/components/2/presets", text: "presets must have at least 1 items.", scope: "component" }] };
const quiet: LoadReport = { uncaught: [], consoleErrors: [], text: "Monthly report\nRevenue is up 12% on last month, led by the north region.\nTop items: coffee, tea." };

describe("the retry rule per side", () => {
  it("Surfaces: only a reply that fails validation is retried, with the validator's own words", () => {
    expect(surfacesRetry({ valid: true, slips: [] })).toBeUndefined();
    const r = surfacesRetry(bad)!;
    expect(r.trigger).toBe("validation");
    expect(r.message).toContain("presets must have at least 1 items.");
    expect(r.message).toContain("/updateComponents/components/2/presets");
    expect(surfacesRetry({ valid: false, parseError: "Not valid JSON: Unexpected token" })!.message).toContain("Not valid JSON");
    expect(surfacesRetry({ valid: false })!.message).toContain("did not make a surface");
  });
  it("Surfaces: a long list of slips is cut, and says so", () => {
    const slips = Array.from({ length: 30 }, (_, i) => ({ message: 0, path: `/c/${i}`, text: `slip ${i}`, scope: "component" as const }));
    const m = surfacesRetry({ valid: false, slips })!.message;
    expect(m).toContain("slip 19");
    expect(m).not.toContain("slip 20");
    expect(m).toContain("(10 more)");
  });
  it("HTML: an uncaught error, a console error at load, or a blank page; checked in that order", () => {
    expect(htmlRetry(quiet)).toBeUndefined();
    const thrown = htmlRetry({ ...quiet, uncaught: ["Identifier 'top' has already been declared"], consoleErrors: ["x"] })!;
    expect(thrown.trigger).toBe("script-error");
    expect(thrown.message).toBe("The page threw: Identifier 'top' has already been declared; reply with the corrected complete file.");
    const logged = htmlRetry({ ...quiet, consoleErrors: ["Failed to load resource: 404 data/x.json"] })!;
    expect(logged.trigger).toBe("console-error");
    expect(logged.message).toContain("404");
    expect(htmlRetry({ ...quiet, text: "Fraud operations\nLoading…\nLoading data…" })!.trigger).toBe("blank");
    expect(htmlRetry({ ...quiet, text: "" })!.trigger).toBe("blank");
  });
  it("HTML: a page with real content and a loading word elsewhere is not blank; checks that merely fail are never a trigger", () => {
    expect(drewBlank("Dashboard\nLoading…\n")).toBe(true);
    expect(drewBlank(quiet.text)).toBe(false);
    expect(drewBlank("Revenue by month\nJan 120,000 Feb 130,000 Mar 128,000\nLoading older months…")).toBe(false);
  });
});

describe("a step that was retried, in the conversation", () => {
  it("goes on from the answer that stands, with the first reply and the message before it", () => {
    const def = evalById("e1");
    const ex: Exchange = { first: "FIRST", message: "THE MESSAGE", final: "FINAL" };
    const messages = editMessages("html", def, syntheticFixtures(), [ex], "edit");
    const tail = messages.slice(-4).map((m) => [m.role, m.content]);
    expect(tail.slice(0, 3)).toEqual([["assistant", "FIRST"], ["user", "THE MESSAGE"], ["assistant", "FINAL"]]);
    expect(tail[3]![0]).toBe("user");
  });
});

const fixtures = syntheticFixtures();
function setup(over: Partial<Options> = {}, ceiling = 100) {
  const dir = mkdtempSync(path.join(tmpdir(), "bench-retry-"));
  const ledger = new Ledger(path.join(dir, "ledger.jsonl"), ceiling);
  const store = new Store(path.join(dir, "calls.json"));
  const model = new FakeModel(ledger);
  const options: Options = { label: "t", models: ["claude-sonnet-5-5"], sides: ["surfaces", "html"], evals: ["e1"], runs: [1], maxTokens: 40000, concurrency: 1, workRoot: dir, fixtures, secrets: {} as never, fake: true, viewerPort: 1, dataPort: 2, judgeModel: "j", retry: true, ...over };
  const bench = new Bench(options, model, ledger, store, () => undefined);
  return { bench, ledger, store, model, dir };
}
const htmlThrows = async (html: string): Promise<LoadReport> => (html.includes("fake first answer broke") ? { uncaught: ["fake first answer broke"], consoleErrors: [], text: "Loading…" } : quiet);
const valid = () => ({ valid: true, slips: [] }) as Validity;
const slipValid = (_def: unknown, _earlier: string[], reply: string): Validity => (reply.includes('"Nope"') ? bad : valid());

describe("one retry per call (fake model, no network)", () => {
  it("retries a first answer that fails on each side, once, and keeps the first answer beside the one that stands", async () => {
    const { bench, store, model } = setup({ surfacesReader: slipValid, htmlLoad: htmlThrows, turns: "both" });
    model.failFirst = "both";
    await bench.generate();
    // Build and edit on both sides, each retried once: 4 first calls and 4 retries, never a second retry.
    expect(model.calls).toBe(8);
    expect(model.requests.filter((r) => r.id.endsWith("~retry"))).toHaveLength(4);
    expect(store.calls.filter((c) => !c.firstOf)).toHaveLength(4);
    for (const c of finals(store.calls)) {
      expect(c.retry).toMatchObject({ happened: true });
      const first = store.get(firstId(c.id))!;
      expect(first.firstOf).toBe(c.id);
      // The record is the retry on top: cost, time and tokens are both calls added together.
      expect(c.usd).toBeCloseTo((first.usd ?? 0) + (c.retry!.usd ?? 0), 10);
      expect(c.seconds).toBeCloseTo((first.seconds ?? 0) + (c.retry!.seconds ?? 0), 10);
      expect(c.usage!.output).toBe(first.usage!.output + c.retry!.usage!.output);
      expect(readFileSync(path.join(bench.work, first.rawFile!), "utf8")).not.toBe(readFileSync(path.join(bench.work, c.rawFile!), "utf8"));
    }
    // The first answers are broken, the ones that stand are not.
    const html = finals(store.calls).filter((c) => c.side === "html");
    expect(html.map((c) => c.retry!.trigger)).toEqual(["script-error", "script-error"]);
    expect(finals(store.calls).filter((c) => c.side === "surfaces").every((c) => c.validity?.valid)).toBe(true);
    expect(store.calls.filter((c) => c.firstOf && c.side === "surfaces").every((c) => c.validity?.valid === false)).toBe(true);
  });

  it("sends the validator's messages and the page's errors, in the same conversation", async () => {
    const { bench, model } = setup({ surfacesReader: slipValid, htmlLoad: htmlThrows, turns: "build" });
    model.failFirst = "both";
    await bench.generate();
    const retries = model.requests.filter((r) => r.id.endsWith("~retry"));
    for (const r of retries) {
      const [last, firstReply] = [r.messages.at(-1)!, r.messages.at(-2)!];
      expect(firstReply.role).toBe("assistant");
      expect(last.role).toBe("user");
    }
    expect(String(retries.find((r) => r.id.startsWith("html"))!.messages.at(-1)!.content)).toBe("The page threw: fake first answer broke; reply with the corrected complete file.");
    expect(String(retries.find((r) => r.id.startsWith("surfaces"))!.messages.at(-1)!.content)).toContain("presets must have at least 1 items.");
  });

  it("the edit continues from the answer that stands: first reply, message, final reply, then the edit request", async () => {
    const { bench, model } = setup({ surfacesReader: slipValid, htmlLoad: htmlThrows, turns: "both", sides: ["html"] });
    model.failFirst = "html";
    await bench.generate();
    const edit = model.requests.find((r) => r.id.includes("-edit-") && !r.id.endsWith("~retry"))!;
    const roles = edit.messages.map((m) => m.role);
    expect(roles.slice(-5)).toEqual(["user", "assistant", "user", "assistant", "user"]);
    expect(String(edit.messages.at(-3)!.content)).toContain("The page threw");
    expect(String(edit.messages.at(-4)!.content)).toContain("fake first answer broke");
  });

  it("a side with no failure gets no retry, and no extra call", async () => {
    const { bench, store, model } = setup({ surfacesReader: slipValid, htmlLoad: htmlThrows, turns: "both" });
    await bench.generate();
    expect(model.requests.filter((r) => r.id.endsWith("~retry"))).toHaveLength(0);
    expect(model.calls).toBe(4);
    expect(store.calls.every((c) => c.retry?.happened === false && !c.firstOf)).toBe(true);
  });

  it("the retry is only on a side that failed", async () => {
    const { bench, store, model } = setup({ surfacesReader: slipValid, htmlLoad: htmlThrows, turns: "build" });
    model.failFirst = "html";
    await bench.generate();
    const surfaces = store.get("surfaces-claude-sonnet-5-5-e1-build-r1")!;
    const html = store.get("html-claude-sonnet-5-5-e1-build-r1")!;
    expect(surfaces.retry).toEqual({ happened: false });
    expect(html.retry?.happened).toBe(true);
  });

  it("makes at most one retry: a retry that is also broken is kept, and a resumed run does not retry again", async () => {
    const stillBad = async () => ({ uncaught: ["still broken"], consoleErrors: [], text: "" }) as LoadReport;
    const { bench, store, model } = setup({ sides: ["html"], htmlLoad: stillBad, turns: "build" });
    await bench.generate();
    expect(model.calls).toBe(2);
    await bench.generate();
    expect(model.calls).toBe(2);
    expect(store.calls.filter((c) => c.firstOf)).toHaveLength(1);
  });

  it("is off unless asked for", async () => {
    const { bench, model } = setup({ retry: false, sides: ["html"], htmlLoad: htmlThrows, turns: "build" });
    model.failFirst = "html";
    await bench.generate();
    expect(model.calls).toBe(1);
  });

  it("counts retries in the ledger and in the budget", async () => {
    const { bench, ledger, store, model } = setup({ surfacesReader: slipValid, htmlLoad: htmlThrows, turns: "build" });
    model.failFirst = "both";
    await bench.generate();
    const entries = readFileSync(path.join(path.dirname(store.file), "ledger.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l) as { id: string; usd?: number });
    expect(entries.filter((e) => e.id.endsWith("~retry"))).toHaveLength(2);
    const total = store.calls.filter((c) => !c.firstOf).reduce((n, c) => n + (c.usd ?? 0), 0);
    expect(ledger.spent).toBeCloseTo(total, 10);
    // A ceiling that fits the first answers but not the retries stops cleanly: the first answer stands, unconsidered, to be resumed.
    const small = setup({ surfacesReader: slipValid, htmlLoad: htmlThrows, turns: "build", sides: ["html"] }, 0.0001);
    small.model.failFirst = "html";
    await small.bench.generate();
    expect(small.bench.stop).toBeDefined();
  });
});

const rec = (over: Partial<CallRecord>): CallRecord => ({ id: "x", side: "html", model: "m", eval: "e1", turn: "build", run: 1, maxTokens: 1, status: "ok", at: "", usd: 0.1, seconds: 10, usage: { input: 1, output: 100, cacheRead: 0, cacheWrite: 0 }, validity: { valid: true }, render: { rendered: true, consoleErrors: 0, failedRequests: 0, notices: [], alerts: [], axeRules: 0, axeNodes: 0, axeSerious: 0, checks: [{ id: "a", label: "A", pass: true }, { id: "b", label: "B", pass: true }], overflowX: false, height: 1, probe: {} }, ...over });
const failing = (r: CallRecord): CallRecord => ({ ...r, validity: { valid: false }, render: { ...r.render!, checks: [{ id: "a", label: "A", pass: false }, { id: "b", label: "B", pass: true }] } });
const withRetry = (): CallRecord[] => {
  const final = rec({ id: "x", usd: 0.3, seconds: 30, retry: { happened: true, trigger: "script-error", reason: "boom", usd: 0.2, seconds: 20 } });
  const first = failing(rec({ id: firstId("x"), firstOf: "x", usd: 0.1, seconds: 10 }));
  const plain = rec({ id: "y", retry: { happened: false } });
  return [final, first, plain];
};

describe("first answer and with one retry in the report and compare", () => {
  it("pairs each call with its first answer", () => {
    const all = withRetry();
    expect(finals(all).map((c) => c.id)).toEqual(["x", "y"]);
    expect(firstAnswers(all).map((c) => c.id)).toEqual([firstId("x"), "y"]);
  });
  it("the report shows both columns, the retry cost on top, and why", () => {
    const text = report(withRetry());
    expect(text).toContain("### First answer and with one retry");
    expect(text).toContain("valid, first answer");
    expect(text).toContain("valid, with one retry");
    expect(text).toContain("median cost, first answer");
    expect(text).toContain("1 x html: script-error");
    // Two calls: one valid on the first try, one only after the retry.
    expect(text).toMatch(/\| 2 \| 1 \| 50% \(1\/2\) \| – \| 100% \(2\/2\) \|/);
    expect(text).toContain("2 model calls recorded");
  });
  it("the report has no such section when nothing was retried", () => {
    expect(report([rec({ id: "z" })])).not.toContain("with one retry");
  });
  it("compare has rows for the first answer and for one retry, and counts the retry's cost", () => {
    const text = compareSets([{ name: "retry", calls: finals(withRetry()), first: firstAnswers(withRetry()) }]);
    expect(text).toContain("| pages retried (one retry at most) | 1/2 (50%) |");
    expect(text).toContain("| valid, first answer | 1/2 (50%) |");
    expect(text).toContain("| valid, with one retry | 2/2 (100%) |");
    expect(text).toContain("| checks passed (pooled), first answer | 3/4 (75%) |");
    expect(text).toContain("| checks passed (pooled), with one retry | 4/4 (100%) |");
    expect(text).toContain("| total cost, retries included | $0.40 |");
    expect(text).toContain("| total cost, first answers only | $0.20 |");
  });
  it("compare is unchanged for results with no retry", () => {
    const text = compareSets([{ name: "plain", calls: [rec({ id: "y" })] }]);
    expect(text).toContain("| valid | 1/1 (100%) |");
    expect(text).not.toContain("first answer");
  });
});
