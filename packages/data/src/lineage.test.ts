import { ColumnDerivation, LineageDirection } from "@surfaces-ui/proto";
import { describe, expect, it } from "vitest";
import { lineageKey, lineageProblems, memoryLineage, traceColumns } from "./lineage.js";

const edge = (from: string, to: string, derivation = ColumnDerivation.COPIED, expression = "") => {
  const [fromTable, fromColumn] = from.split(".") as [string, string];
  const [toTable, toColumn] = to.split(".") as [string, string];
  return { fromTable, fromColumn, toTable, toColumn, derivation, expression };
};
const table = (id: string, ...columns: string[]) => ({ id, name: id, kind: "Table", columns: columns.map((name) => ({ name })) });

// raw -> clean -> daily, with a second raw column that only feeds a sibling.
const lineage = {
  tables: [table("raw", "price", "quantity", "status", "note"), table("clean", "revenue", "status", "note"), table("daily", "revenue", "orders")],
  edges: [
    edge("raw.price", "clean.revenue", ColumnDerivation.COMPUTED, "price * quantity"),
    edge("raw.quantity", "clean.revenue", ColumnDerivation.COMPUTED, "price * quantity"),
    edge("raw.status", "clean.status"),
    edge("raw.note", "clean.note"),
    edge("clean.revenue", "daily.revenue", ColumnDerivation.AGGREGATED, "sum(revenue)"),
    edge("clean.status", "daily.revenue", ColumnDerivation.CONDITION, "status = 'paid'"),
    edge("clean.status", "daily.orders", ColumnDerivation.CONDITION, "status = 'paid'"),
  ],
};
const names = (keys: Set<string>) => [...keys].map((key) => key.replace("\u0000", ".")).sort();

describe("traceColumns", () => {
  it("walks upstream and downstream of a column, and never sideways to a sibling", () => {
    const trace = traceColumns(lineage, [{ table: "clean", column: "revenue" }]);
    expect(names(trace.columns)).toEqual(["clean.revenue", "daily.revenue", "raw.price", "raw.quantity"]);
    // clean.status also feeds daily.revenue, and is not upstream of clean.revenue.
    expect(trace.columns.has(lineageKey("clean", "status"))).toBe(false);
    expect(trace.steps.get(lineageKey("raw", "price"))).toBe(-1);
    expect(trace.steps.get(lineageKey("daily", "revenue"))).toBe(1);
    expect(trace.truncated).toBe(false);
  });

  it("walks one way when asked", () => {
    const up = traceColumns(lineage, [{ table: "daily", column: "revenue" }], { direction: LineageDirection.UPSTREAM });
    expect(names(up.columns)).toEqual(["clean.revenue", "clean.status", "daily.revenue", "raw.price", "raw.quantity", "raw.status"]);
    const down = traceColumns(lineage, [{ table: "raw", column: "status" }], { direction: LineageDirection.DOWNSTREAM });
    expect(names(down.columns)).toEqual(["clean.status", "daily.orders", "daily.revenue", "raw.status"]);
  });

  it("stops at a depth and says there was more", () => {
    const trace = traceColumns(lineage, [{ table: "daily", column: "revenue" }], { direction: LineageDirection.UPSTREAM, depth: 1 });
    expect(names(trace.columns)).toEqual(["clean.revenue", "clean.status", "daily.revenue"]);
    expect(trace.truncated).toBe(true);
    expect(traceColumns(lineage, [{ table: "daily", column: "revenue" }], { direction: LineageDirection.UPSTREAM, depth: 2 }).truncated).toBe(false);
  });

  it("does not hang on a loop", () => {
    const loop = { edges: [edge("a.x", "b.x"), edge("b.x", "a.x")] };
    expect(names(traceColumns(loop, [{ table: "a", column: "x" }]).columns)).toEqual(["a.x", "b.x"]);
  });
});

describe("lineageProblems", () => {
  it("names an edge to a column that is not there, and a table id used twice", () => {
    expect(lineageProblems(lineage)).toEqual([]);
    const broken = { tables: [table("raw", "price"), table("raw", "price")], edges: [edge("raw.cost", "clean.revenue")] };
    expect(lineageProblems(broken)).toEqual(["Two tables have the id raw.", "An edge names raw.cost, and raw has no such column.", "An edge names the table clean, which is not in the lineage."]);
  });
});

describe("memoryLineage", () => {
  const backend = memoryLineage({ lineage: { retail: lineage } });

  it("answers with the tables, columns and edges reached from one column", async () => {
    const { lineage: found } = await backend.getColumnLineage({ sourceId: "retail", table: "clean", column: "revenue" });
    expect(found!.tables.map((t) => `${t.id}: ${t.columns.map((c) => c.name).join(", ")}`)).toEqual(["raw: price, quantity", "clean: revenue", "daily: revenue"]);
    expect(found!.edges).toHaveLength(3);
    expect(found!.edges.find((e) => e.toTable === "daily")?.expression).toBe("sum(revenue)");
  });

  it("starts from every column of a table when none is named", async () => {
    const { lineage: found } = await backend.getColumnLineage({ sourceId: "retail", table: "daily", direction: LineageDirection.UPSTREAM, depth: 1 });
    expect(found!.tables.map((t) => t.id)).toEqual(["clean", "daily"]);
    expect(found!.truncated).toBe(true);
  });

  it("answers with nothing for a source or table it does not hold", async () => {
    expect((await backend.getColumnLineage({ sourceId: "elsewhere", table: "clean" })).lineage!.tables).toEqual([]);
    expect((await backend.getColumnLineage({ sourceId: "retail", table: "missing" })).lineage!.tables).toEqual([]);
  });
});
