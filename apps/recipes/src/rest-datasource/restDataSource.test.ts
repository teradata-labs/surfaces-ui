import { collect, queryErrorInfo, toRows } from "@surfaces-ui/data";
import { conformanceRows } from "@surfaces-ui/data/conformance";
import { AggregateFunction, FilterOperator, SortDirection } from "@surfaces-ui/proto";
import { describe, expect, it } from "vitest";
import { restDataSource } from "./restDataSource.js";
import { stockApi } from "./stockApi.js";

/** The API standing in for the network, keeping every address it was asked for. */
function setup() {
  const api = stockApi(conformanceRows);
  const asked: URL[] = [];
  const source = restDataSource({
    baseUrl: "https://stock.example.test",
    fetch: (input, init) => {
      asked.push(new URL(String(input)));
      return api(new Request(input, init));
    },
  });
  const wheres = () => asked.at(-1)!.searchParams.getAll("where").map((text) => JSON.parse(text) as unknown);
  return { source, asked, wheres };
}
const base = { baseSql: "SELECT * FROM conformance_items" };
const int = (value: number) => ({ kind: { case: "intValue" as const, value: BigInt(value) } });

describe("a DataSource over a REST API", () => {
  it("turns a ViewQuery into the API's own parameters, and the API does the work", async () => {
    const { source, asked } = setup();
    const result = await collect(
      source.execute({
        sourceId: "stock",
        query: { ...base, filters: [{ column: "category", operator: FilterOperator.EQ, values: [{ kind: { case: "stringValue", value: "tool" } }] }], sorts: [{ column: "price", direction: SortDirection.DESC }], columns: ["id", "price"], page: { limit: 2, offset: 1n } },
      }),
    );
    expect(toRows(result.table)).toEqual([{ id: 4, price: 19.5 }, { id: 5, price: 14.5 }]);
    const params = asked.at(-1)!.searchParams;
    expect(asked.at(-1)!.pathname).toBe("/v1/resources/conformance_items/items");
    expect(Object.fromEntries(params)).toEqual({ where: '{"field":"category","op":"eq","value":"tool"}', sort: "price:desc:nulls_last", fields: "id,price", limit: "2", offset: "1" });
    expect(result.footer.truncated).toBe(true);
  });

  it("makes the operators the API lacks out of the ones it has", async () => {
    const { source, wheres } = setup();
    const between = await collect(source.execute({ sourceId: "stock", query: { ...base, filters: [{ column: "quantity", operator: FilterOperator.BETWEEN, values: [int(3), int(8)] }] } }));
    expect(wheres()).toEqual([{ field: "quantity", op: "gte", value: 3 }, { field: "quantity", op: "lte", value: 8 }]);
    expect(toRows(between.table).map((r) => r.id)).toEqual([4, 5, 6, 9, 12]);
    await collect(source.execute({ sourceId: "stock", query: { ...base, filters: [{ column: "quantity", operator: FilterOperator.NOT_IN, values: [int(3), int(8)] }] } }));
    expect(wheres()).toEqual([{ field: "quantity", op: "notnull" }, { field: "quantity", op: "ne", value: 3 }, { field: "quantity", op: "ne", value: 8 }]);
  });

  it("answers a count from the API's total, asking for no items", async () => {
    // The one summary this API can give. The conformance suite asks for sums beside its counts, so it does not reach this.
    const { source, asked } = setup();
    const query = { ...base, filters: [{ column: "category", operator: FilterOperator.EQ, values: [{ kind: { case: "stringValue" as const, value: "tool" } }] }], aggregates: [{ function: AggregateFunction.COUNT, column: "", alias: "items" }, { function: AggregateFunction.COUNT, column: "quantity", alias: "counted" }] };
    const result = await collect(source.execute({ sourceId: "stock", query }));
    expect(toRows(result.table)).toEqual([{ items: 4, counted: 3 }]);
    expect(asked.filter((url) => url.pathname.endsWith("/items")).every((url) => url.searchParams.get("limit") === "0")).toBe(true);
    expect((await source.count({ sourceId: "stock", query })).rowCount).toBe(1n);
  });

  it("refuses what the API cannot do, in words", async () => {
    const { source, asked } = setup();
    const grouped = await collect(source.execute({ sourceId: "stock", query: { ...base, groupBy: ["category"], aggregates: [{ function: AggregateFunction.SUM, column: "quantity", alias: "total" }] } })).catch((e: unknown) => e);
    expect(queryErrorInfo(grouped)).toMatchObject({ message: "The stock API cannot group rows.", code: "ENGINE" });
    const sql = await collect(source.execute({ sourceId: "stock", query: { baseSql: "SELECT name FROM conformance_items WHERE quantity > 3" } })).catch((e: unknown) => e);
    expect(queryErrorInfo(sql).message).toMatch(/runs no SQL/);
    expect(asked).toEqual([]);
    const unknown = await collect(source.execute({ sourceId: "stock", query: { ...base, sorts: [{ column: "colour" }] } })).catch((e: unknown) => e);
    expect(queryErrorInfo(unknown)).toMatchObject({ message: 'There is no field "colour".', code: "UNKNOWN_COLUMN", engineCode: "unknown_field" });
  });
});
