import { tableFromArrays, vectorFromArray, Float64 } from "apache-arrow";
import { afterEach, describe, expect, it, vi } from "vitest";
import { collect, toRows } from "./result.js";
import { pageDataSource } from "./pagedata.js";
import { tableOf, vectorOf } from "./vectors.js";

afterEach(() => vi.unstubAllGlobals());

/** What a page under a Content Security Policy without 'unsafe-eval' does with `new Function`. */
function refuseEval(): void {
  const refuse = (): never => {
    throw new EvalError("Evaluating a string as JavaScript violates the Content Security Policy.");
  };
  // Still the real Function to everything that only reads from it (`Function.prototype`).
  vi.stubGlobal("Function", new Proxy(Function, { construct: refuse, apply: refuse }));
}

const columns = {
  name: ["Ana", null, "Bo", "Ana"],
  amount: [12.5, 3, null, 0],
  paid: [true, false, null, true],
  seen: [new Date("2026-07-01T00:00:00Z"), null, new Date("2026-08-01T00:00:00Z"), new Date("2026-09-01T00:00:00Z")],
  count: [1n, 2n, null, 4n],
  nothing: [null, null, null, null],
};

describe("vectorOf and tableOf", () => {
  it("build the columns Arrow's own builders do", () => {
    const ours = tableOf(columns);
    const arrows = tableFromArrays(columns);
    expect(ours.schema.fields.map((f) => [f.name, String(f.type)])).toEqual(arrows.schema.fields.map((f) => [f.name, String(f.type)]));
    expect(ours.toArray().map((row) => row.toJSON())).toEqual(arrows.toArray().map((row) => row.toJSON()));
    for (const name of Object.keys(columns) as (keyof typeof columns)[]) expect(ours.getChild(name)?.nullCount, name).toBe(arrows.getChild(name)?.nullCount);
  });

  it("take undefined as missing, and a type when one is given", () => {
    const vector = vectorOf([1, undefined, 3], new Float64());
    expect(vector.nullCount).toBe(1);
    expect([...vector]).toEqual([1, null, 3]);
    expect(String(vectorOf([]).type)).toBe(String(vectorFromArray([]).type));
  });

  it("say so when a column mixes kinds of value", () => {
    expect(() => vectorOf([1, "two"])).toThrow(/Unable to infer/);
  });

  it("run where text may not be run as code", () => {
    refuseEval();
    expect(() => tableFromArrays({ name: ["Ana", null] })).toThrow(EvalError);
    const table = tableOf(columns);
    expect(table.numRows).toBe(4);
    expect(table.getChild("name")?.nullCount).toBe(1);
  });
});

describe("a page's own rows, where text may not be run as code", () => {
  it("are read, filtered and sorted", async () => {
    refuseEval();
    const source = pageDataSource({
      tables: {
        bills: [
          { month: "2026-07-01", category: "Electric", amount: 132 },
          { month: "2026-07-01", category: "Water", amount: null },
          { month: "2026-08-01", category: "Electric", amount: 151 },
        ],
      },
    });
    const result = await collect(
      source.execute({
        sourceId: "page",
        query: { baseSql: "SELECT * FROM bills", sorts: [{ column: "amount", direction: 2 }], filters: [], page: { limit: 10, offset: 0n } },
      } as never),
    );
    expect(toRows(result.table).map((row) => row.amount)).toEqual([151, 132, null]);
  });
});
