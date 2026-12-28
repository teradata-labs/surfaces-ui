import { describe, expect, it } from "vitest";
import { tableNameOf } from "./engine.js";

describe("tableNameOf", () => {
  it("makes a table name of a file's name", () => {
    expect([tableNameOf("Targets 2026.csv"), tableNameOf("2026.csv"), tableNameOf("__Sales (EU)__.parquet"), tableNameOf("a.b.json"), tableNameOf("orders"), tableNameOf(".csv"), tableNameOf("_.csv")]).toEqual([
      "targets_2026",
      "t_2026",
      "sales_eu",
      "a_b",
      "orders",
      "t_file",
      "t_file",
    ]);
  });

  it("reads a long run of underscores once", () => {
    const started = performance.now();
    expect(tableNameOf(`a${"_".repeat(100_000)}b.csv`)).toBe(`a${"_".repeat(100_000)}b`);
    expect(tableNameOf(`${"_".repeat(100_000)}b${"-".repeat(100_000)}.csv`)).toBe("b");
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
