// @vitest-environment jsdom
import { memoryDataSource } from "@surfaces-ui/data";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataSourceProvider } from "../data/DataSourceProvider.js";
import { QueryFilters } from "./QueryFilters.js";

afterEach(cleanup);

const dataSource = memoryDataSource({ tables: { orders: [{ month_start: "2026-01-01", plan: "Gold", region: "EU", order_total: 12, customer_name: "Acme" }] } });
const names = () => Array.from(screen.getByLabelText("Column").querySelectorAll("option")).map((o) => o.textContent);
const raw = () => Array.from(screen.getByLabelText("Column").querySelectorAll("option")).map((o) => (o as HTMLOptionElement).value);
const bar = (columns?: string[], more: Partial<Parameters<typeof QueryFilters>[0]> = {}) => (
  <DataSourceProvider dataSource={dataSource}>
    <QueryFilters sourceId="memory" sql="SELECT * FROM orders" filters={[]} onChange={() => {}} columns={columns} {...more} />
  </DataSourceProvider>
);

describe("QueryFilters columns", () => {
  it("offers the columns in the order the author lists them, so the first listed is the one it opens on", async () => {
    render(bar(["plan", "month_start", "region"]));
    await waitFor(() => expect(raw()).toEqual(["plan", "month_start", "region"]));
    expect(names()).toEqual(["Plan", "Month start", "Region"]);
    expect((screen.getByLabelText("Column") as HTMLSelectElement).value).toBe("plan");
  });

  it("leaves out a column the query does not have, and offers all of the query's when none are listed", async () => {
    const { unmount } = render(bar(["region", "nope", "plan"]));
    await waitFor(() => expect(raw()).toEqual(["region", "plan"]));
    unmount();
    render(bar());
    await waitFor(() => expect(raw()).toEqual(["month_start", "plan", "region", "order_total", "customer_name"]));
  });
});

describe("QueryFilters names", () => {
  it("reads every column as words, keeps the column's own name as the option's value, and lets `labels` say it better", async () => {
    render(bar(["customer_name", "order_total", "region"], { labels: { order_total: "Basket value" } }));
    await waitFor(() => expect(names()).toEqual(["Customer name", "Basket value", "Region"]));
    expect(raw()).toEqual(["customer_name", "order_total", "region"]);
  });

  it("writes chips and the names of their remove buttons with the column in words", async () => {
    const filters = [{ column: "customer_name", op: "contains" as const, values: ["acme"] }, { column: "order_total", op: "gte" as const, values: [10] }, { column: "region", op: "in" as const, values: ["EU", "US"] }, { column: "order_total", op: "between" as const, values: [1, 5] }, { column: "ordered_at", op: "since" as const, values: ["30d"] }];
    render(bar(undefined, { filters, labels: { order_total: "Basket value" } }));
    const chips = screen.getByRole("list", { name: "Active filters" });
    expect(Array.from(chips.querySelectorAll("li")).map((li) => li.textContent)).toEqual([
      "Ordered at: last 30 days",
      "Customer name contains acme",
      "Basket value is at least 10",
      "Region is one of EU, US",
      "Basket value is between 1 and 5",
    ]);
    expect(screen.getByRole("button", { name: "Remove filter Customer name contains acme" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove filter Ordered at: last 30 days" })).toBeTruthy();
  });

  it("offers the comparisons in words, never as symbols", async () => {
    render(bar(["order_total"]));
    await waitFor(() => expect(names()).toEqual(["Order total"]));
    const comparison = Array.from(screen.getByLabelText("Comparison").querySelectorAll("option")).map((o) => o.textContent);
    expect(comparison).toEqual(["is", "is not", "is over", "is at least", "is under", "is at most", "is empty", "is not empty"]);
  });

  it("tells an agent the filters with the columns' own names, which it needs to write the next one", async () => {
    const onContext = vi.fn();
    const onChange = vi.fn();
    render(bar(["customer_name"], { onContext, onChange, labels: { customer_name: "Customer" } }));
    await waitFor(() => expect(raw()).toEqual(["customer_name"]));
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.change(screen.getByLabelText("Value"), { target: { value: "acme" } });
    fireEvent.click(screen.getByRole("button", { name: "Add filter" }));
    expect(onChange).toHaveBeenCalledWith([{ column: "customer_name", op: "contains", values: ["acme"] }]);
    expect(onContext).toHaveBeenCalledWith(expect.objectContaining({ kind: "filter.changed", summary: "Filters are now: customer_name contains acme." }));
  });
});
