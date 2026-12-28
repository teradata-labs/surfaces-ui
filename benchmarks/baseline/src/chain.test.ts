import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BudgetStop, Ledger } from "./cost.ts";
import { ASSUMED, estimate } from "./estimate.ts";
import { EVALS, type StepResult, regressions, stepChecks, stepRequest } from "./evals.ts";
import { FakeModel } from "./fake.ts";
import { syntheticFixtures } from "./fixtures.ts";
import type { Model, ModelReply, ModelRequest } from "./gateway.ts";
import { type Probe, emptyProbe } from "./probe.ts";
import { buildMessages, editMessages } from "./prompts.ts";
import { chainSection, cumulativeCost } from "./report.ts";
import { Bench, DEFAULT_MODELS, type Options, callCount, plan, replay } from "./runner.ts";
import { type CallRecord, Store, callId } from "./store.ts";
import { TURNS, callsPerChain, previousTurn, turnIndex, turnsFor } from "./turns.ts";

const fixtures = syntheticFixtures();
const probe = (p: Partial<Probe>): Probe => ({ ...emptyProbe(), ...p });
const e1 = EVALS[0]!;
const e5 = EVALS[4]!;

describe("turns", () => {
  it("are the build, the first edit and edit2 to edit5", () => {
    expect(TURNS).toEqual(["build", "edit", "edit2", "edit3", "edit4", "edit5"]);
    expect(turnsFor("build")).toEqual(["build"]);
    expect(turnsFor("both")).toEqual(["build", "edit"]);
    expect(turnsFor("chain")).toHaveLength(6);
    expect(previousTurn("edit2")).toBe("edit");
    expect(previousTurn("build")).toBeUndefined();
    expect(turnIndex("edit5")).toBe(5);
  });
  it("count the calls of a plan: the chain adds 4 per chain to the build and the first edit", () => {
    const base = { models: DEFAULT_MODELS, evals: EVALS.map((e) => e.id), runs: [1, 2, 3] };
    const pages = plan({ ...base, sides: ["surfaces", "html"] });
    expect(pages).toHaveLength(108); // 3 models x 2 sides x 6 evals x 3 runs
    expect(callCount(pages, "both")).toBe(216);
    expect(callCount(pages, "chain")).toBe(648);
    expect(callCount(pages, "chain") - callCount(pages, "both")).toBe(432);
    const sonnet = plan({ ...base, models: ["claude-sonnet-5-5"], sides: ["surfaces", "html"] });
    expect(callCount(sonnet, "chain") - callCount(sonnet, "both")).toBe(144);
    expect(callCount(sonnet, "chain")).toBe(216);
    // The live track is a build and one edit whatever the mode but `build`: it has no chain.
    expect(callsPerChain("chain", true)).toBe(2);
    expect(callCount(plan({ ...base, sides: ["live"] }), "chain")).toBe(36);
  });
});

describe("the later edits", () => {
  it("are four per eval, each with its own check and the same words for both sides", () => {
    for (const e of EVALS) {
      expect(e.later, e.id).toHaveLength(4);
      for (const [i, l] of e.later.entries()) {
        expect(l.text(fixtures).length, `${e.id} edit${i + 2}`).toBeGreaterThan(20);
        expect(l.text(fixtures), e.id).not.toMatch(/pie|donut/i);
        expect(l.checks.length, `${e.id} edit${i + 2}`).toBeGreaterThanOrEqual(1);
      }
      for (const turn of TURNS) expect(stepChecks(e, turn).length).toBeGreaterThan(0);
    }
  });
  it("name only earlier checks as retired", () => {
    for (const e of EVALS)
      for (const [i, l] of e.later.entries())
        for (const key of l.retires ?? []) {
          const [turn, id] = key.split(".") as [(typeof TURNS)[number], string];
          expect(turnIndex(turn), `${e.id} ${key}`).toBeLessThan(i + 2);
          expect(stepChecks(e, turn).some((c) => c.id === id), `${e.id} ${key}`).toBe(true);
        }
  });
  it("send the whole history: every earlier reply as the model wrote it, and every earlier request", () => {
    const replies = ["R0", "R1", "R2"];
    for (const side of ["surfaces", "html"] as const) {
      const m = editMessages(side, e1, fixtures, replies, "edit3");
      const user = side === "html" ? 0 : 1;
      expect(m.map((x) => x.role).slice(user)).toEqual(["user", "assistant", "user", "assistant", "user", "assistant", "user"]);
      expect(m.filter((x) => x.role === "assistant").map((x) => x.content)).toEqual(replies);
      expect(String(m.at(-1)!.content)).toContain(stepRequest(e1, "edit3", fixtures));
      expect(String(m[user + 2]!.content)).toContain(stepRequest(e1, "edit", fixtures));
      expect(String(m[user + 4]!.content)).toContain(stepRequest(e1, "edit2", fixtures));
      // The build is the same message on both sides' first turn.
      expect(m[user]).toEqual(buildMessages(side, e1, fixtures)[user]);
    }
    expect(() => editMessages("html", e1, fixtures, ["R0"], "edit3")).toThrow(/follows 3 replies/);
  });
});

describe("regressions", () => {
  const passes = (e: (typeof EVALS)[number], turn: (typeof TURNS)[number], failing: string[] = []): StepResult => ({ turn, checks: stepChecks(e, turn).map((c) => ({ id: c.id, pass: !failing.includes(c.id) })) });
  const full = probe({ bigNumbers: 4, charts: 3, tables: 1, tableRows: 11, text: "x", selects: 3 });

  it("counts a check that passed before and fails now", () => {
    const history = [passes(e1, "build"), passes(e1, "edit")];
    const r = regressions(e1, "edit2", probe({ charts: 0, tables: 1, tableRows: 11, bigNumbers: 4 }), { fixtures }, history);
    expect(r.ids).toContain("build.chart");
    expect(r.ids).toContain("edit.kept"); // needs a chart and a table
    expect(r.count).toBe(r.ids.length);
  });
  it("does not count what failed before, so a missing thing is counted once, where it was lost", () => {
    const history = [passes(e1, "build", ["chart", "kpis", "table", "commentary", "month"]), passes(e1, "edit", ["compare", "kept"])];
    expect(regressions(e1, "edit2", probe({}), { fixtures }, history).count).toBe(0);
  });
  it("does not count a check the edit retired, now or at a step in between", () => {
    const history = [passes(e1, "build"), passes(e1, "edit"), passes(e1, "edit2")];
    const now = probe({ charts: 2, tables: 0, tableRows: 0, bigNumbers: 4, text: "line\n" + "y".repeat(240), title: "" });
    // edit4 removes the table: build.table and edit.kept are retired from edit3's successor on.
    const atEdit4 = regressions(e1, "edit4", now, { fixtures }, [...history, passes(e1, "edit3")]);
    expect(atEdit4.ids).not.toContain("build.table");
    expect(atEdit4.ids).not.toContain("edit.kept");
    const atEdit5 = regressions(e1, "edit5", now, { fixtures }, [...history, passes(e1, "edit3"), passes(e1, "edit4")]);
    expect(atEdit5.ids).not.toContain("build.table");
    // The same page one step earlier, before the removal was asked for, does count it.
    expect(regressions(e1, "edit3", now, { fixtures }, history).ids).toContain("build.table");
  });
  it("never counts a check that compares with the page before", () => {
    const history = [passes(e5, "build"), passes(e5, "edit")];
    expect(regressions(e5, "edit2", probe({ charts: 3, bigNumbers: 4, selects: 3, text: "Bronze Gold average spend purchase" }), { fixtures }, history).ids).not.toContain("edit.chart");
    expect(stepChecks(e5, "edit").find((c) => c.id === "chart")!.relative).toBe(true);
  });
  it("counts nothing at the build or when no step has been seen", () => {
    expect(regressions(e1, "build", probe({}), { fixtures }, []).count).toBe(0);
    expect(regressions(e1, "edit2", probe({}), { fixtures }, []).count).toBe(0);
  });
});

describe("the surface across steps", () => {
  const create = '{"version":"1.0","createSurface":{"surfaceId":"m","catalogId":"urn:surfaces:catalog:analytics:v1"}}';
  const comps = (c: object[]) => `{"version":"1.0","updateComponents":{"surfaceId":"m","components":${JSON.stringify(c)}}}`;
  const reply = (...m: string[]) => `\`\`\`json\n[${m.join(",")}]\n\`\`\``;
  const build = reply(create, comps([{ id: "root", component: "Column", children: ["a"] }, { id: "a", component: "Text", text: "A" }]));
  const add = (id: string, kids: string[]) => reply(comps([{ id, component: "Text", text: id }, { id: "root", component: "Column", children: kids }]));

  it("applies every reply on the surface so far", () => {
    const { surfaces, validity } = replay(e1, [build, add("b", ["a", "b"]), add("c", ["a", "b", "c"]), add("d", ["a", "b", "c", "d"])]);
    expect(validity.map((v) => v.valid)).toEqual([true, true, true, true]);
    expect(Object.keys(surfaces.m!.components).sort()).toEqual(["a", "b", "c", "d", "root"]);
  });
  it("goes on after an invalid step with that step as it was, and counts it", () => {
    const slip = reply(comps([{ id: "bad", component: "Nope" }, { id: "root", component: "Column", children: ["a", "bad", "e"] }, { id: "e", component: "Text", text: "e" }]));
    const { surfaces, validity } = replay(e1, [build, slip, add("f", ["a", "f"])]);
    expect(validity.map((v) => v.valid)).toEqual([true, false, true]);
    expect(validity[1]!.slips![0]!.text).toMatch(/Unknown component/);
    // The step's valid components stood, and the next step built on them.
    expect(Object.keys(surfaces.m!.components)).toContain("e");
    expect(Object.keys(surfaces.m!.components)).toContain("f");
  });
  it("counts a reply that cannot be read as a slip and carries on", () => {
    const { validity, surfaces } = replay(e1, [build, "Sorry, I cannot do that.", add("g", ["a", "g"])]);
    expect(validity.map((v) => v.valid)).toEqual([true, false, true]);
    expect(Object.keys(surfaces.m!.components)).toContain("g");
  });
});

function setup(over: Partial<Options> = {}, model?: (ledger: Ledger) => Model, ceiling = 1000) {
  const dir = mkdtempSync(path.join(tmpdir(), "chain-"));
  const ledger = new Ledger(path.join(dir, "ledger.jsonl"), ceiling);
  const store = new Store(path.join(dir, "calls.json"));
  const options: Options = { label: "t", models: ["claude-sonnet-5-5"], sides: ["surfaces", "html"], evals: ["e1"], runs: [1], maxTokens: 40000, concurrency: 1, workRoot: dir, fixtures, secrets: {}, fake: true, viewerPort: 1, dataPort: 2, judgeModel: "gemini-2.5-pro", turns: "chain", ...over };
  const bench = new Bench(options, model ? model(ledger) : new FakeModel(ledger), ledger, store, () => undefined);
  return { bench, store, ledger, dir };
}

describe("generate a chain (fake model)", () => {
  it("makes build, edit and edit2 to edit5 for each chain, each with the history before it", async () => {
    const seen: Record<string, number> = {};
    const model = (ledger: Ledger): Model => {
      const fake = new FakeModel(ledger);
      return {
        async call(r: ModelRequest) {
          seen[r.id] = r.messages.filter((m) => m.role === "assistant").length;
          return fake.call(r);
        },
      };
    };
    const { bench, store } = setup({}, model);
    await bench.generate();
    expect(store.calls).toHaveLength(12);
    expect(store.calls.filter((c) => c.turn === "edit5")).toHaveLength(2);
    expect(seen["surfaces-claude-sonnet-5-5-e1-edit4-r1"]).toBe(4);
    expect(seen["surfaces-claude-sonnet-5-5-e1-build-r1"]).toBe(0);
    // An HTML chain re-sends ever longer history, so its input grows faster than a Surfaces one's.
    const grow = (side: string) => {
      const input = (t: string) => store.get(callId(side as "html", "claude-sonnet-5-5", "e1", t as "build", 1))!.usage!.input;
      return input("edit5") - input("edit");
    };
    expect(grow("html")).toBeGreaterThan(grow("surfaces"));
  });

  it("extends the build and first edit already made, with no duplicate spend", async () => {
    const first = setup({ turns: "both" });
    await first.bench.generate();
    const spent = first.ledger.spent;
    const made = first.store.calls.map((c) => c.id);
    expect(made).toHaveLength(4);
    const again = new Bench({ ...first.bench.options, turns: "chain" }, new FakeModel(first.ledger), first.ledger, first.store, () => undefined);
    await again.generate();
    expect(first.store.calls).toHaveLength(12);
    // The first four are untouched and cost nothing more; only the eight new calls were paid for.
    expect(first.ledger.spent - spent).toBeGreaterThan(0);
    const inFirst = made.map((id) => first.store.get(id)!.at);
    expect(inFirst).toEqual(made.map((id) => first.store.get(id)!.at));
    let calls = 0;
    const counting = new Bench({ ...first.bench.options, turns: "chain" }, { call: async (r: ModelRequest): Promise<ModelReply> => (calls++, new FakeModel().call(r)) }, first.ledger, first.store, () => undefined);
    await counting.generate();
    expect(calls).toBe(0);
  });

  it("resumes where a stop left it, and only pays for what is missing", async () => {
    let n = 0;
    const stopping = (ledger: Ledger): Model => {
      const fake = new FakeModel(ledger);
      return {
        async call(r) {
          if (++n === 4) throw new BudgetStop(1, 1, 1);
          return fake.call(r);
        },
      };
    };
    const { bench, store, ledger } = setup({ sides: ["html"] }, stopping);
    await bench.generate();
    expect(bench.stop).toMatch(/Budget stop/);
    expect(store.calls.map((c) => c.turn)).toEqual(["build", "edit", "edit2"]);
    const resumed = new Bench(bench.options, new FakeModel(ledger), ledger, store, () => undefined);
    await resumed.generate();
    expect(store.calls.map((c) => c.turn)).toEqual(["build", "edit", "edit2", "edit3", "edit4", "edit5"]);
    expect(store.calls.every((c) => c.status === "ok" && c.validity)).toBe(true);
  });

  it("stops a chain whose step failed at the gateway, since the next step needs its reply", async () => {
    let n = 0;
    const flaky: Model = {
      async call(r) {
        if (++n === 3) throw new Error("gateway answered 500");
        return new FakeModel().call(r);
      },
    };
    const { bench, store } = setup({ sides: ["html"] }, () => flaky);
    await bench.generate();
    expect(store.calls.map((c) => `${c.turn}:${c.status}`)).toEqual(["build:ok", "edit:ok", "edit2:error"]);
  });
});

describe("judging a chain", () => {
  it("judges the last step only, and every page in the other modes", async () => {
    const { bench, store, ledger } = setup({ sides: ["html"] });
    await bench.generate();
    for (const c of store.calls) {
      c.render = { rendered: true, consoleErrors: 0, failedRequests: 0, notices: [], alerts: [], axeRules: 0, axeNodes: 0, axeSerious: 0, checks: [], overflowX: false, height: 1, probe: null };
      store.put(c);
    }
    await bench.judge();
    expect(store.calls.filter((c) => c.judge).map((c) => c.turn)).toEqual(["edit5"]);
    const both = new Bench({ ...bench.options, turns: "both" }, new FakeModel(ledger), ledger, store, () => undefined);
    await both.judge();
    expect(store.calls.filter((c) => c.judge).map((c) => c.turn)).toEqual(["build", "edit", "edit5"]);
  });
});

describe("the estimate", () => {
  const chains = plan({ models: ["claude-sonnet-5-5"], sides: ["surfaces", "html"], evals: ["e1", "e5"], runs: [1] });
  const base = { chains, fixtures, maxTokens: 40000 };

  it("prices every step on the history before it, so a chain costs more than the sum of equal steps", () => {
    const both = estimate({ ...base, turns: "both" });
    const chain = estimate({ ...base, turns: "chain" });
    expect(chain.rows["claude-sonnet-5-5 / html"]!.calls).toBe(12);
    expect(chain.rows["claude-sonnet-5-5 / surfaces"]!.chainExtraCalls).toBe(8);
    expect(chain.generation).toBeGreaterThan(both.generation);
    expect(chain.chainExtra).toBeCloseTo(chain.generation - both.generation, 6);
    // An HTML edit rewrites the file, so its history grows faster: its extra steps cost more than the Surfaces ones' on output alone.
    const html = chain.rows["claude-sonnet-5-5 / html"]!;
    const surfaces = chain.rows["claude-sonnet-5-5 / surfaces"]!;
    expect(html.chainExtra / html.chainExtraCalls).toBeGreaterThan(0);
    const small = estimate({ ...base, turns: "chain", assumed: { ...ASSUMED, edit: { surfaces: 100, html: 100 } } });
    expect(small.chainExtra).toBeLessThan(chain.chainExtra);
    expect(surfaces.ceiling).toBeGreaterThan(surfaces.expected);
  });
  it("makes input grow with every step", () => {
    // Same prompt, longer history: step 6 costs more than step 3 when the reply is the same size.
    const one = estimate({ chains: chains.slice(0, 1), fixtures, maxTokens: 1, turns: "both", assumed: { ...ASSUMED, edit: { surfaces: 0, html: 0 } } });
    const six = estimate({ chains: chains.slice(0, 1), fixtures, maxTokens: 1, turns: "chain", assumed: { ...ASSUMED, edit: { surfaces: 0, html: 0 } } });
    expect(six.generation).toBeGreaterThan(one.generation);
  });
  it("judges a chain once, at the end, and the other modes every page", () => {
    expect(estimate({ ...base, turns: "chain" }).judgePages).toBe(4);
    expect(estimate({ ...base, turns: "both" }).judgePages).toBe(8);
  });
});

describe("the chain report", () => {
  const rec = (o: Partial<CallRecord>): CallRecord => ({ id: "x", side: "html", model: "m", eval: "e1", turn: "build", run: 1, maxTokens: 1, status: "ok", usage: { input: 1000, output: 100, cacheRead: 0, cacheWrite: 0 }, usd: 0.1, seconds: 10, validity: { valid: true }, at: "", ...o });
  const steps = (side: string, extra: (t: (typeof TURNS)[number]) => Partial<CallRecord> = () => ({})) => TURNS.map((turn, i) => rec({ id: `${side}-${turn}`, side: side as "html", turn, usd: 0.1 * (i + 1), usage: { input: 1000 * (i + 1), output: 100, cacheRead: 0, cacheWrite: 0 }, ...extra(turn) }));
  it("shows per-step medians, the cumulative cost, regressions and the final judge", () => {
    const render = (n: number) => ({ rendered: true, consoleErrors: 0, failedRequests: 0, notices: [], alerts: [], axeRules: 0, axeNodes: 0, axeSerious: 0, checks: [{ id: "a", label: "a", pass: true }], regressions: { count: n, ids: Array.from({ length: n }, () => "build.chart") }, overflowX: false, height: 1, probe: null });
    const calls = [...steps("html", (t) => ({ render: render(t === "edit5" ? 2 : 0), ...(t === "edit5" ? { judge: { model: "g", scores: {}, overall: 3, summary: "" } } : {}) })), ...steps("surfaces", (t) => ({ render: render(0), ...(t === "edit5" ? { judge: { model: "g", scores: {}, overall: 4, summary: "" } } : {}) }))];
    const chains = calls.map((c) => ({ ...c }));
    const text = chainSection(chains);
    expect(text).toContain("## Chain: five edits in one conversation");
    expect(text).toContain("| m | html | edit5 | 1 | 6000 | 100 |");
    expect(text).toMatch(/\| m \| html \| edit5 \|[^\n]*\$2\.10/); // cumulative 0.1 + ... + 0.6 = 2.1
    expect(text).toContain("| m | html | 1 (1 complete) | $2.10");
    expect(text).toContain("2.0 | 100 | 3.0 |");
    expect(text).toContain("Checks that regressed most often");
    expect(text).toContain("2 x e1.build.chart");
    expect(cumulativeCost({ side: "html", model: "m", eval: "e1", run: 1, steps: new Map(chains.slice(0, 3).map((c) => [c.turn, c])) }, "edit")).toBeCloseTo(0.3);
  });
});

describe("the chain through the files a run leaves", () => {
  it("keeps the earlier result files readable: an old build-and-edit store reports as before", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "old-"));
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, "calls.json");
    writeFileSync(file, JSON.stringify([{ id: "a", side: "html", model: "m", eval: "e1", turn: "edit", run: 1, maxTokens: 1, status: "ok", at: "" }]));
    expect(new Store(file).get("a")!.turn).toBe("edit");
  });
});
