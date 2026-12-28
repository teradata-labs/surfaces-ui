import { describe, expect, it } from "vitest";
import { dataRefLabel } from "./refs.js";

describe("dataRefLabel", () => {
  it("names a file by its folder and its own name, whatever slashes its path ends in", () => {
    expect(dataRefLabel({ table: "", path: "/data/lake/orders/2024.parquet" })).toBe("orders/2024.parquet");
    expect(dataRefLabel({ table: "", path: "s3://lake/sales/orders///" })).toBe("sales/orders");
    expect(dataRefLabel({ table: "", path: "orders" })).toBe("orders");
    expect(dataRefLabel({ schema: "shop", table: "orders", column: "amount" })).toBe("shop.orders.amount");
  });

  it("reads a long run of slashes once", () => {
    const started = performance.now();
    expect(dataRefLabel({ table: "", path: `a${"/".repeat(100_000)}b` })).toBe("/b");
    expect(dataRefLabel({ table: "", path: `a/b${"/".repeat(100_000)}` })).toBe("a/b");
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
