import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CacheSuspected, Ledger, estimateCall, estimateTokens } from "./cost.ts";
import { FakeModel } from "./fake.ts";
import { buildMessages } from "./prompts.ts";
import { syntheticFixtures } from "./fixtures.ts";
import type { Model, ModelReply, ModelRequest } from "./gateway.ts";
import { Bench, DEFAULT_MODELS, type Options, callCount, plan, replay } from "./runner.ts";
import { Store } from "./store.ts";
import { EVALS } from "./evals.ts";

const fixtures = syntheticFixtures();
function setup(over: Partial<Options> = {}, ceiling = 100, model?: (ledger: Ledger) => Model) {
  const dir = mkdtempSync(path.join(tmpdir(), "bench-"));
  const ledger = new Ledger(path.join(dir, "ledger.jsonl"), ceiling);
  const store = new Store(path.join(dir, "calls.json"));
  const options: Options = { label: "t", models: ["claude-sonnet-5-5"], sides: ["surfaces", "html"], evals: ["e1", "e2"], runs: [1], maxTokens: 40000, concurrency: 1, workRoot: dir, fixtures, secrets: {}, fake: true, viewerPort: 1, dataPort: 2, judgeModel: "gemini-2.5-pro", ...over };
  const lines: string[] = [];
  const bench = new Bench(options, model ? model(ledger) : new FakeModel(ledger), ledger, store, (l) => lines.push(l));
  return { bench, ledger, store, dir, lines };
}

describe("plan", () => {
  it("is 216 calls for the whole benchmark, 72 for one model, and 36 more for the live track", () => {
    const base = { models: DEFAULT_MODELS, evals: EVALS.map((e) => e.id), runs: [1, 2, 3] };
    expect(callCount(plan({ ...base, sides: ["surfaces", "html"] }))).toBe(216);
    expect(callCount(plan({ ...base, models: ["claude-sonnet-5-5"], sides: ["surfaces", "html"] }))).toBe(72);
    // Live: evals 5 and 6 only, a build and one edit each: 2 evals x 3 models x 3 runs x 2 calls.
    expect(callCount(plan({ ...base, sides: ["live"] }))).toBe(36);
    expect(callCount(plan({ ...base, sides: ["live"] }), "build")).toBe(18);
  });
  it("filters by model, side, eval and run", () => {
    const chains = plan({ models: ["gpt-6-luna"], sides: ["html"], evals: ["e4"], runs: [2] });
    expect(chains).toHaveLength(1);
    expect(chains[0]).toMatchObject({ model: "gpt-6-luna", side: "html", run: 2 });
  });
});

describe("generate (fake model, no network)", () => {
  it("makes a build and an edit per chain and records tokens, cost, time and validity", async () => {
    const { bench, store } = setup();
    await bench.generate();
    expect(store.calls).toHaveLength(8);
    for (const c of store.calls) {
      expect(c.status).toBe("ok");
      expect(c.usage!.output).toBeGreaterThan(0);
      expect(c.seconds).toBeGreaterThan(3);
      expect(c.validity).toBeDefined();
      expect(c.maxTokens).toBe(40000);
    }
    expect(store.calls.some((c) => c.side === "surfaces" && c.validity!.valid)).toBe(true);
    expect(store.calls.some((c) => c.side === "html" && c.validity!.valid)).toBe(true);
  });

  it("makes only the build with --turns build", async () => {
    const { bench, store } = setup({ turns: "build", evals: ["e1"] });
    await bench.generate();
    expect(store.calls.map((c) => c.turn)).toEqual(["build", "build"]);
    expect(callCount(plan({ models: ["a"], sides: ["surfaces", "html"], evals: ["e1"], runs: [1] }), "build")).toBe(2);
  });

  it("varies max_tokens by run", async () => {
    const { bench, store } = setup({ runs: [1, 2, 3], evals: ["e1"], sides: ["html"] });
    await bench.generate();
    expect(store.calls.filter((c) => c.turn === "build").map((c) => c.maxTokens)).toEqual([40000, 39999, 39998]);
  });

  it("resumes: a finished call is not made again", async () => {
    const { bench, store, ledger } = setup({ evals: ["e1"], sides: ["html"] });
    await bench.generate();
    const spent = ledger.spent;
    const again = new Bench(bench.options, new FakeModel(ledger), ledger, store, () => undefined);
    await again.generate();
    expect(ledger.spent).toBe(spent);
    expect(store.calls).toHaveLength(2);
  });

  it("stops cleanly at the ceiling and keeps what is done", async () => {
    // A ceiling of one and a bit pessimistic calls, whatever the prompt's size: the first calls fit, then the run stops.
    const first = buildMessages("surfaces", EVALS[0]!, fixtures).map((m) => String(m.content)).join("\n");
    const ceiling = estimateCall("claude-sonnet-5-5", estimateTokens(first), 40000) * 1.15;
    const { bench, store, ledger } = setup({}, ceiling);
    await bench.generate();
    expect(bench.stop).toMatch(/Budget stop/);
    expect(store.calls.length).toBeGreaterThan(0);
    expect(store.calls.length).toBeLessThan(8);
    expect(ledger.spent).toBeLessThanOrEqual(ceiling);
  });

  it("stops the whole run when a reply looks like a cached copy, and keeps nothing from it", async () => {
    const cached: Model = {
      async call(request: ModelRequest): Promise<ModelReply> {
        throw new CacheSuspected(request.id);
      },
    };
    const { bench, store } = setup({}, 100, () => cached);
    await bench.generate();
    expect(bench.stop).toMatch(/cache/i);
    expect(store.calls).toHaveLength(0);
  });

  it("records a gateway error as an error and goes on", async () => {
    let n = 0;
    const flaky: Model = {
      async call(request) {
        if (++n === 1) throw new Error("gateway answered 500");
        return new FakeModel().call(request);
      },
    };
    const { bench, store } = setup({ evals: ["e1"], sides: ["html"] }, 100, () => flaky);
    await bench.generate();
    expect(store.calls[0]).toMatchObject({ status: "error", error: expect.stringContaining("500") });
  });
});

describe("replay", () => {
  it("takes an edit on top of its build, and counts a slip as a slip", () => {
    const def = EVALS[0]!;
    const build = '```json\n[{"version":"1.0","createSurface":{"surfaceId":"m","catalogId":"urn:surfaces:catalog:analytics:v1"}},{"version":"1.0","updateComponents":{"surfaceId":"m","components":[{"id":"root","component":"Text","text":"x"}]}}]\n```';
    const edit = '```json\n[{"version":"1.0","createSurface":{"surfaceId":"m","catalogId":"urn:surfaces:catalog:analytics:v1"}}]\n```';
    const { validity } = replay(def, [build, edit]);
    expect(validity[0]!.valid).toBe(true);
    expect(validity[1]!.valid).toBe(false);
    expect(validity[1]!.slips![0]!.text).toMatch(/already exists/);
    expect(replay(def, ["not json at all"]).validity[0]).toMatchObject({ valid: false });
  });
});
