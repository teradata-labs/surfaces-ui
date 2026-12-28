// @vitest-environment jsdom
import { filtersFromSpec, memoryDataSource } from "@surfaces-ui/data";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BoxPlot, boxPosition } from "./BoxPlot.js";
import { CorrelationMatrix, correlation, correlationStrength } from "./Correlation.js";
import { DataFreshness, agoText, freshnessState, spanMs } from "./Freshness.js";
import { TableCompare, compareRows } from "./TableCompare.js";

afterEach(cleanup);

const orders = [
  { id: 1, region: "North", amount: 10, units: 1, discount: 9 },
  { id: 2, region: "North", amount: 20, units: 2, discount: 7 },
  { id: 3, region: "North", amount: 30, units: 3, discount: 6 },
  { id: 4, region: "South", amount: 100, units: 10, discount: 3 },
  { id: 5, region: "South", amount: 200, units: 20, discount: 1 },
];
const was = [
  { id: 1, name: "Ada", plan: "free" },
  { id: 2, name: "Bo", plan: "pro" },
  { id: 3, name: "Cy", plan: "pro" },
];
const now = [
  { id: 1, name: "Ada", plan: "pro" },
  { id: 3, name: "Cy", plan: "pro" },
  { id: 4, name: "Di", plan: "free" },
];
const dataSource = memoryDataSource({ tables: { orders, was, now } });

describe("BoxPlot", () => {
  it("places values along a scale", () => {
    expect(boxPosition(15, 10, 20)).toBe(50);
    expect(boxPosition(99, 10, 20)).toBe(100);
    expect(boxPosition(5, 5, 5)).toBe(50);
  });

  it("draws a box for each group from the engine's five numbers, highest median first, with the numbers to read", async () => {
    render(<BoxPlot dataSource={dataSource} sourceId="memory" sql="SELECT * FROM orders" column="amount" groupBy="region" />);
    const table = await screen.findByRole("table", { name: "Spread of amount" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((row) => within(row).getByRole("rowheader").textContent)).toEqual(["South", "North"]);
    const north = within(rows[1]!).getAllByRole("cell").map((cell) => cell.textContent);
    expect(north).toEqual(["10", "15", "20", "25", "30", "3"]);
    expect(rows[0]!.querySelector(".sf-box-plot")!.getAttribute("aria-hidden")).toBe("true");
  });

  it("says so when there is nothing to draw", async () => {
    render(<BoxPlot dataSource={dataSource} sourceId="memory" sql="SELECT * FROM orders" filters={filtersFromSpec([{ column: "id", op: "gt", values: [99] }])} column="amount" emptyMessage="No orders yet" />);
    expect(await screen.findByText("No orders yet")).toBeTruthy();
  });
});

describe("CorrelationMatrix", () => {
  it("works out Pearson's r over the pairs that are both present", () => {
    expect(correlation([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1);
    expect(correlation([1, 2, 3, 4], [8, 6, 4, 2])).toBeCloseTo(-1);
    expect(correlation([1, 2, null, 4, 5], [2, 1, 9, 5, 4])).toBeCloseTo(0.8, 1);
    expect(correlation([1, 2], [1, 2])).toBeUndefined();
    expect(correlation([1, 1, 1], [1, 2, 3])).toBeUndefined();
    expect(correlationStrength(-0.82)).toBe("strong");
    expect(correlationStrength(0.05)).toBe("none");
  });

  it("shows every pair with its number and strength, and what it read", async () => {
    const onPickPair = vi.fn();
    const { container } = render(<CorrelationMatrix dataSource={dataSource} sourceId="memory" sql="SELECT * FROM orders" columns={["amount", "units", "discount"]} onPickPair={onPickPair} />);
    const table = await screen.findByRole("table", { name: "How the numbers move together" });
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["amount", "units", "discount"]);
    const pair = within(table).getByRole("button", { name: "amount and units: 1.00, strong" });
    expect(pair.closest("td")!.getAttribute("data-sign")).toBe("positive");
    expect(within(table).getByRole("button", { name: /^amount and discount: -0\.\d\d, strong$/ }).closest("td")!.getAttribute("data-sign")).toBe("negative");
    fireEvent.click(pair);
    expect(onPickPair).toHaveBeenCalledWith("amount", "units", expect.closeTo(1));
    expect(container.querySelector(".sf-box-note")!.textContent).toMatch(/^Worked out from all 5 rows\./);
  });

  it("needs two number columns", async () => {
    render(<CorrelationMatrix dataSource={dataSource} sourceId="memory" sql="SELECT * FROM orders" columns={["amount", "region"]} />);
    expect(await screen.findByText("Two or more number columns are needed to compare.")).toBeTruthy();
  });
});

describe("TableCompare", () => {
  it("matches rows on their keys", () => {
    const rows = compareRows(
      [{ id: "1", plan: "free" }, { id: "2", plan: "pro" }],
      [{ id: "1", plan: "pro" }, { id: "3", plan: "free" }],
      ["id"],
      ["plan"],
    );
    expect(rows.map((row) => [row.key, row.change])).toEqual([["1", "changed"], ["3", "added"], ["2", "removed"]]);
    expect(rows[0]!.cells.plan).toEqual({ before: "free", after: "pro", changed: true });
  });

  it("says what was added, removed and changed, value by value", async () => {
    render(<TableCompare dataSource={dataSource} sourceId="memory" before="SELECT * FROM was" after="SELECT * FROM now" keys={["id"]} />);
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("1 added, 1 removed, 1 changed, 1 the same."));
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((row) => row.getAttribute("data-change"))).toEqual(["changed", "added", "removed"]);
    expect(rows[0]!.querySelector("td[data-changed]")!.textContent).toBe("was free now pro");
    expect(within(rows[2]!).getByRole("rowheader").textContent).toBe("2");
  });

  it("shows unchanged rows when asked, and refuses keys a side does not have", async () => {
    const view = render(<TableCompare dataSource={dataSource} sourceId="memory" before="SELECT * FROM was" after="SELECT * FROM now" keys={["id"]} showSame />);
    await waitFor(() => expect(screen.getAllByRole("row")).toHaveLength(5));
    view.unmount();
    render(<TableCompare dataSource={dataSource} sourceId="memory" before="SELECT * FROM was" after="SELECT * FROM now" keys={["email"]} errorMessage="These cannot be compared" />);
    const alert = await screen.findByRole("alert");
    expect(alert.querySelector(".sf-failure-line")?.textContent).toBe("These cannot be compared");
    expect(alert.getAttribute("data-error")).toMatch(/email/);
  });
});

describe("DataFreshness", () => {
  const at = new Date("2026-12-12T12:00:00Z");

  it("judges an update against how often it is expected", () => {
    expect(spanMs("6h")).toBe(21_600_000);
    expect(spanMs("soon")).toBeUndefined();
    expect(freshnessState("2026-12-12T08:00:00Z", "6h", at)).toBe("fresh");
    expect(freshnessState("2026-12-12T02:00:00Z", "6h", at)).toBe("late");
    expect(freshnessState("2026-12-10T12:00:00Z", "6h", at)).toBe("stale");
    expect(freshnessState("2026-12-12T08:00:00Z", undefined, at)).toBe("unknown");
    expect(freshnessState(undefined, "6h", at)).toBe("unknown");
    expect(agoText("2026-12-12T09:00:00Z", at)).toBe("3 hours ago");
    expect(agoText("2026-12-11T12:00:00Z", at)).toBe("yesterday");
  });

  it("says when the data was updated, whether that is on time, and who owns it", () => {
    const { container } = render(<DataFreshness updatedAt="2026-12-12T02:00:00Z" expectedEvery="6h" now={at} source="Nightly load from billing" owners={[{ name: "Ada Lovelace" }, { name: "Bo Diaz" }]} />);
    const line = container.querySelector(".sf-freshness")!;
    expect(line.getAttribute("data-state")).toBe("late");
    expect(line.querySelector(".sf-freshness-when")!.textContent).toBe("Updated 10 hours ago · late (expected every 6h)");
    expect(line.querySelector("time")!.getAttribute("datetime")).toBe("2026-12-12T02:00:00.000Z");
    expect(line.textContent).toContain("Nightly load from billing");
    expect(line.textContent).toContain("Ada Lovelace and 1 more");
  });

  it("says so when no update is known", () => {
    const { container } = render(<DataFreshness />);
    expect(container.textContent).toBe("No update recorded");
  });
});
