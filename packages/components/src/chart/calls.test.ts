import { AggregateFunction } from "@surfaces-ui/proto";
import { describe, expect, it } from "vitest";
import { buildChartQuery } from "./Chart.js";

const base = { sql: "SELECT stage, delay_days, movements FROM stages", type: "bar" as const, x: "stage", limit: 100 };

describe("a chart measure written as a calculation over aggregate calls", () => {
  it("asks for the aggregates and works the calculation out after them, as one with terms does", () => {
    const written = buildChartQuery({ ...base, y: [{ expression: "SUM(delay_days) * 1.0 / SUM(movements)" }] });
    const named = buildChartQuery({
      ...base,
      y: [{ expression: "sum_delay_days * 1.0 / sum_movements", terms: { sum_delay_days: { column: "delay_days", aggregate: "sum" }, sum_movements: { column: "movements", aggregate: "sum" } } }],
    });
    expect(written.aggregates?.map((a) => [a.function, a.column, a.alias])).toEqual([
      [AggregateFunction.SUM, "delay_days", "calc_0_sum_delay_days"],
      [AggregateFunction.SUM, "movements", "calc_0_sum_movements"],
    ]);
    expect(written).toEqual(named);
    expect(written.derived).toHaveLength(1);
  });

  it("reads bare column names with a sum or an avg beside them as the rate of those totals or averages", () => {
    const named = buildChartQuery({ ...base, y: [{ expression: "delay_days * 1.0 / movements", terms: { delay_days: { column: "delay_days", aggregate: "avg" }, movements: { column: "movements", aggregate: "avg" } } }] });
    expect(buildChartQuery({ ...base, y: [{ expression: "delay_days * 1.0 / movements", aggregate: "avg" }] })).toEqual(named);
    expect(buildChartQuery({ ...base, y: [{ expression: "delay_days / movements", aggregate: "sum" }] }).aggregates?.map((a) => [a.function, a.column])).toEqual([[AggregateFunction.SUM, "delay_days"], [AggregateFunction.SUM, "movements"]]);
  });

  it("leaves a calculation with no aggregate, or a min or a max, for the engine to refuse: the meaning is not one", () => {
    for (const aggregate of [undefined, "min" as const, "max" as const]) {
      expect(buildChartQuery({ ...base, y: [{ expression: "delay_days / movements", ...(aggregate ? { aggregate } : {}) }] }).aggregates).toEqual([]);
    }
  });

  it("keeps the terms an author gave", () => {
    const query = buildChartQuery({ ...base, y: [{ expression: "a / b", terms: { a: { column: "delay_days", aggregate: "avg" }, b: { column: "movements", aggregate: "sum" } } }] });
    expect(query.aggregates?.map((a) => a.function)).toEqual([AggregateFunction.AVG, AggregateFunction.SUM]);
  });
});
