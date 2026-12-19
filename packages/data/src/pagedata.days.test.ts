import { describe, expect, it } from "vitest";
import { DataType } from "apache-arrow";
import { FilterOperator } from "@surfaces-ui/proto";
import { collect } from "./result.js";
import { pageDataSource } from "./pagedata.js";

const rows = [
  { id: 1, day: "2026-01-05", at: "2026-01-05T09:30:00Z", amount: 10 },
  { id: 2, day: "2026-02-10", at: "2026-02-10T10:00:00Z", amount: 20 },
  { id: 3, day: "2026-02-20", at: "2026-02-20T11:00:00Z", amount: 30 },
];

describe("days in a page's rows", () => {
  it("are dates, and times stay timestamps", async () => {
    const source = pageDataSource({ tables: { t: rows } });
    const { table } = await collect(source.execute({ sourceId: "page", query: { baseSql: "SELECT * FROM t" } }));
    expect(DataType.isDate(table.schema.fields.find((f) => f.name === "day")!.type)).toBe(true);
    expect(DataType.isTimestamp(table.schema.fields.find((f) => f.name === "at")!.type)).toBe(true);
    expect(table.get(0)!.toJSON().day).toBe(Date.UTC(2026, 0, 5));
  });

  it("are filtered by days written as text, as a database casts them", async () => {
    const source = pageDataSource({ tables: { t: rows } });
    const text = (value: string) => ({ kind: { case: "stringValue" as const, value } });
    const ids = async (operator: FilterOperator, column: string, values: string[]) => {
      const { table } = await collect(source.execute({ sourceId: "page", query: { baseSql: "SELECT * FROM t", filters: [{ column, operator, values: values.map(text) }] } }));
      return table.toArray().map((r) => r.toJSON().id);
    };
    expect(await ids(FilterOperator.BETWEEN, "day", ["2026-02-01", "2026-02-28"])).toEqual([2, 3]);
    expect(await ids(FilterOperator.GTE, "at", ["2026-02-15"])).toEqual([3]);
    expect(await ids(FilterOperator.EQ, "day", ["2026-01-05"])).toEqual([1]);
  });
});
