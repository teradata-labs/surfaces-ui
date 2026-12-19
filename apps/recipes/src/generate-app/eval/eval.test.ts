import { analyticsCatalog, type AppDocument } from "@surfaces-ui/spec";
import { describe, expect, it } from "vitest";
import { briefs } from "./briefs.js";
import { type RunRecord, sizeOf } from "./generate.js";
import { PRICES, addUsage, costOf, noUsage } from "./pricing.js";
import { figureSql, routePattern } from "./render.js";
import { groupProblems, problemKind, summarise } from "./report.js";
import { optionsFromEnv } from "./run.js";

const run = (over: Partial<RunRecord>): RunRecord => ({
  id: "t-orders-sonnet-5-5-1",
  label: "t",
  brief: "orders",
  model: "claude-sonnet-5-5",
  run: 1,
  kept: true,
  writes: [{ problems: [] }],
  fixRounds: 0,
  calls: [],
  usage: { input: 1000, output: 2000, cacheRead: 20000, cacheWrite: 0 },
  cost: 0.024,
  seconds: 30,
  routes: 2,
  components: 9,
  kinds: {},
  errors: [],
  said: "",
  ...over,
});

describe("the app generation eval, without a model", () => {
  it("prices a call from its four token counts, and gives no price for a model it does not list", () => {
    // 1,000 input at $2, 2,000 output at $10, 20,000 read from the cache at $0.10, 4,000 written at $2.50, per million.
    expect(costOf("claude-sonnet-5-5", { input: 1000, output: 2000, cacheRead: 20000, cacheWrite: 4000 })).toBeCloseTo(0.002 + 0.02 + 0.002 + 0.01, 10);
    expect(costOf("some-other-model", { input: 1, output: 1, cacheRead: 0, cacheWrite: 0 })).toBeUndefined();
    for (const price of Object.values(PRICES)) expect(price.cacheWrite).toBeCloseTo(price.input * 1.25, 10);
    expect(addUsage(noUsage(), { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 })).toEqual({ input: 1, output: 2, cacheRead: 3, cacheWrite: 4 });
  });

  it("has at least six briefs, each with its own id", () => {
    expect(briefs.length).toBeGreaterThanOrEqual(6);
    expect(new Set(briefs.map((b) => b.id)).size).toBe(briefs.length);
  });

  it("counts an app's routes and components, leaving a slot page's out", () => {
    const page = (id: string, components: { id: string; component: string }[]) => ({ id, title: id, catalogId: analyticsCatalog.id, components });
    const app = {
      id: "a",
      title: "A",
      catalogId: analyticsCatalog.id,
      pages: [
        { route: "/", page: page("home", [{ id: "root", component: "Column" }, { id: "grid", component: "DataGrid" }]) },
        { route: "/x/[id]", page: page("x", [{ id: "root", component: "Metric" }]) },
        { route: "/chat", slot: "chat", title: "Chat" },
      ],
    } as unknown as AppDocument;
    expect(sizeOf(app)).toEqual({ routes: 3, components: 3, kinds: { Column: 1, DataGrid: 1, Metric: 1 } });
  });

  it("reads a record's key from its address", () => {
    expect(routePattern("/orders/[id]").exec("/orders/1042")?.[1]).toBe("1042");
    expect(routePattern("/orders/[id]").exec("/orders/1042?region=West")?.[1]).toBe("1042");
    expect(routePattern("/orders/[id]").exec("/orders")).toBeNull();
    expect(routePattern("/a.b/[id]").exec("/axb/1")).toBeNull();
  });

  it("restates a record page's Metric as a query of its own, and declines one it cannot", () => {
    const metric = { component: "Metric", sql: "SELECT * FROM order_items;", column: "line_amount", aggregate: "sum", filters: [{ column: "order_id", op: "eq", values: [{ "@path": "/@route/id" }] }] };
    expect(figureSql(metric, { id: "17" })).toBe('SELECT CAST(SUM("line_amount") AS DOUBLE PRECISION) AS v FROM (SELECT * FROM order_items) AS t WHERE "order_id" = 17');
    expect(figureSql({ ...metric, aggregate: "count", column: undefined }, { id: "O'1" })).toBe(`SELECT CAST(COUNT(*) AS DOUBLE PRECISION) AS v FROM (SELECT * FROM order_items) AS t WHERE "order_id" = 'O''1'`);
    expect(figureSql({ ...metric, filters: [{ column: "order_id", op: "gt", values: [1] }] }, { id: "17" })).toBeUndefined();
    expect(figureSql({ ...metric, filters: { "@path": "/app/filters" } }, { id: "17" })).toBeUndefined();
    expect(figureSql({ ...metric, aggregate: "median" }, { id: "17" })).toBeUndefined();
  });

  it("groups the same mistake in two apps as one kind of problem", () => {
    expect(problemKind('"/customer/[id]" is not a route of this app.')).toBe(problemKind('"/order/[id]" is not a route of this app.'));
    const groups = groupProblems([
      run({ id: "a", writes: [{ problems: [{ path: "pages[0]", message: "/app/filters is not declared in the app's state." }] }, { problems: [] }], fixRounds: 1 }),
      run({ id: "b", model: "claude-opus-5-5", writes: [{ problems: [{ path: "pages[1]", message: "/app/region is not declared in the app's state." }] }], kept: false, fixRounds: 1 }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ count: 2, runs: 2, models: ["claude-opus-5-5", "claude-sonnet-5-5"] });
  });

  it("writes a table per model, with counts of runs and means per run", () => {
    const text = summarise({
      label: "t",
      started: "2026-12-05T00:00:00Z",
      runs: [run({}), run({ id: "t-orders-sonnet-5-5-2", run: 2, kept: false, writes: [{ problems: [{ path: "p", message: "x is wrong." }] }], fixRounds: 1, routes: 0, components: 0, cost: 0.036, errors: [{ code: "FAILED", message: "Stopped after 8 steps without an answer." }] })],
      renders: [{ id: "t-orders-sonnet-5-5-1", pages: [], rowOpens: "opened", notReached: [], figures: [{ label: "Total", shown: "$10", expected: "$10", sql: "", matches: true }], clean: true }],
      notRun: ["t-vague-sonnet-5-5-3"],
    });
    expect(text).toContain("## claude-sonnet-5-5");
    // Kept 1 of 2, first try 1 of 2, a mean of one write_app and half a refusal, $0.030 a run, one clean app of one drawn.
    expect(text).toContain("| orders | 1/2 | 1/2 | 1.0 | 0.5 | 0.0 | 1.0k | 0.0k | 20.0k | 2.0k | $0.030 | 30 | 2.0 | 9.0 | 1/1 | 1/1 | 1/1 |");
    expect(text).toContain("FAILED: Stopped after 8 steps");
    expect(text).toContain("t-vague-sonnet-5-5-3");
  });

  it("reads its options from the environment, with a small budget unless told otherwise", () => {
    const options = optionsFromEnv({ SURFACES_EVAL_MODELS: "claude-fable-5-2", SURFACES_EVAL_BRIEFS: "orders, vague", SURFACES_EVAL_RUNS: "3" });
    expect(options).toMatchObject({ models: ["claude-fable-5-2"], briefs: ["orders", "vague"], runs: 3, budget: 5, phase: "all" });
  });
});
