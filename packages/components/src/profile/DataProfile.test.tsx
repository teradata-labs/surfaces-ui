// @vitest-environment jsdom
import { type DataSource, memoryDataSource } from "@surfaces-ui/data";
import { TimeGrain } from "@surfaces-ui/proto";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataProfile } from "./DataProfile.js";
import { fillBins, profileBinWidth, timeGrainFor } from "./profile.js";

const STATUSES = ["paid", "paid", "paid", "refunded", "open"];
const orders = Array.from({ length: 100 }, (_, i) => ({
  order_id: i + 1,
  amount: i < 90 ? 10 + (i % 30) : 500,
  status: STATUSES[i % STATUSES.length],
  coupon: i % 4 === 0 ? `SAVE${i % 3}` : null,
  gift: i % 10 === 0,
  note: null,
}));
const dataSource: DataSource = memoryDataSource({ tables: { orders } });
const sql = "SELECT * FROM orders";

afterEach(cleanup);

describe("profile helpers", () => {
  it("cuts a range into round bins", () => {
    expect(profileBinWidth(0, 100, 10)).toBe(10);
    expect(profileBinWidth(3, 47, 12)).toBe(5);
    expect(profileBinWidth(0, 1, 12)).toBeCloseTo(0.1);
    expect(profileBinWidth(1, 4, 12, true)).toBe(1);
    expect(profileBinWidth(5, 5, 12)).toBeUndefined();
  });

  it("picks the finest time bucket that keeps the count small", () => {
    const day = 86_400_000;
    expect(timeGrainFor(0, 6 * 3_600_000)).toBe(TimeGrain.HOUR);
    expect(timeGrainFor(0, 20 * day)).toBe(TimeGrain.DAY);
    expect(timeGrainFor(0, 400 * day)).toBe(TimeGrain.MONTH);
    expect(timeGrainFor(0, 40 * 365 * day)).toBe(TimeGrain.YEAR);
  });

  it("puts the empty bins back between the bars", () => {
    const parts = fillBins([{ from: 10, count: 4, label: "a" }, { from: 40, count: 1, label: "b" }], 10);
    expect(parts.map((part) => [part.from, part.count])).toEqual([[10, 4], [20, 0], [30, 0], [40, 1]]);
  });
});

describe("DataProfile", () => {
  it("profiles every column from aggregates, never reading the rows", async () => {
    const execute = vi.spyOn(dataSource, "execute");
    render(<DataProfile dataSource={dataSource} sourceId="memory" sql={sql} />);
    const table = await screen.findByRole("table", { name: "Column profile" });
    expect(screen.getByText("100 rows, 6 columns")).toBeTruthy();
    const row = (name: string) => within(table).getByRole("rowheader", { name: new RegExp(`^${name}`) }).closest("tr")!;

    // How full: a quarter of the coupons are there, and no notes at all.
    expect(within(row("coupon")).getByRole("img", { name: "25% filled" })).toBeTruthy();
    expect(within(row("note")).getByRole("img", { name: "0% filled" })).toBeTruthy();
    expect(within(row("note")).getByText("No values")).toBeTruthy();
    // How varied, and the range with its median.
    expect(row("status").textContent).toContain("3");
    expect(row("amount").textContent).toContain("10 – 500");
    expect(row("amount").textContent).toMatch(/median \d+/);

    // The spread arrives after: the most common values for text, bars for a number.
    await waitFor(() => expect(within(row("status")).getByText("paid")).toBeTruthy());
    expect(row("status").querySelector(".sf-profile-value")!.textContent).toBe("paid60");
    await waitFor(() => expect(within(row("amount")).getByRole("img", { name: /^Most in / })).toBeTruthy());
    expect(row("amount").querySelectorAll(".sf-profile-bar").length).toBeGreaterThan(3);
    expect(row("amount").querySelector(".sf-profile-box")).toBeTruthy();

    // One row to learn the columns, one row of aggregates, then one grouped query per column: no rows read.
    const queries = execute.mock.calls.map(([request]) => request.query!);
    expect(queries[0]!.page).toMatchObject({ limit: 1 });
    for (const query of queries.slice(1)) expect(query.aggregates!.length).toBeGreaterThan(0);
    execute.mockRestore();
  });

  it("gives each bar a tooltip by pointer and by keyboard, and says what is filled", async () => {
    render(<DataProfile dataSource={dataSource} sourceId="memory" sql={sql} />);
    const table = await screen.findByRole("table", { name: "Column profile" });
    const row = (name: string) => within(table).getByRole("rowheader", { name: new RegExp(`^${name}`) }).closest("tr")!;
    const histogram = await waitFor(() => within(row("amount")).getByRole("img", { name: /^Most in / }));
    const bars = row("amount").querySelector(".sf-profile-bars") as HTMLElement;
    // jsdom lays nothing out: give the bars a width, and point at the first tenth of it.
    bars.getBoundingClientRect = () => ({ left: 0, right: 100, width: 100, top: 0, bottom: 20, height: 20, x: 0, y: 0, toJSON: () => ({}) });
    fireEvent.pointerMove(bars, { clientX: 1, clientY: 10 });
    const tip = document.querySelector(".sf-tooltip")!;
    expect(tip.textContent).toMatch(/: \d+ rows \(\d+%\)$/);
    expect(row("amount").querySelector(".sf-profile-bar[data-active]")).toBe(row("amount").querySelector(".sf-profile-bar"));
    fireEvent.pointerLeave(histogram);
    expect(document.querySelector(".sf-tooltip")).toBeNull();
    // By keyboard: the histogram takes focus, arrows step through the bars, and each step is announced.
    expect(histogram.tabIndex).toBe(0);
    fireEvent.keyDown(histogram, { key: "ArrowRight" });
    const spoken = row("amount").querySelector("[aria-live]")!;
    expect(spoken.textContent).toBe(document.querySelector(".sf-tooltip")!.textContent);
    fireEvent.keyDown(histogram, { key: "Escape" });
    expect(document.querySelector(".sf-tooltip")).toBeNull();
    // The filled meter's tooltip gives the counts behind the share.
    fireEvent.focus(within(row("coupon")).getByRole("img", { name: "25% filled" }));
    expect(screen.getByRole("tooltip").textContent).toBe("25 of 100 rows filled");
  });

  it("profiles only the columns asked for, and tells of a value pressed", async () => {
    const pick = vi.fn();
    render(<DataProfile dataSource={dataSource} sourceId="memory" sql={sql} columns={["status", "gift"]} onPickValue={pick} />);
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("rowheader")).toHaveLength(2);
    fireEvent.click(await screen.findByRole("button", { name: /refunded/ }));
    expect(pick).toHaveBeenCalledWith("status", "refunded");
    await waitFor(() => expect(screen.getByRole("button", { name: /false/ })).toBeTruthy());
  });

  it("says how many columns it left out, when there is nothing, and when the query fails", async () => {
    const view = render(<DataProfile dataSource={dataSource} sourceId="memory" sql={sql} maxColumns={2} />);
    expect(await screen.findByText("4 more columns were not profiled.")).toBeTruthy();
    view.rerender(<DataProfile dataSource={memoryDataSource({ tables: { orders: [] } })} sourceId="memory" sql={sql} emptyMessage="Nothing here yet." />);
    expect(await screen.findByText("Nothing here yet.")).toBeTruthy();
    view.rerender(<DataProfile dataSource={dataSource} sourceId="memory" sql="SELECT * FROM missing" errorMessage="Could not profile this." />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("Could not profile this.");
    expect(alert.getAttribute("data-error")).toBeTruthy();
  });
});
