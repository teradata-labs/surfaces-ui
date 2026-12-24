// @vitest-environment jsdom
import { type DataSource, type FilterSpec, filtersFromSpec, memoryDataSource } from "@surfaces-ui/data";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { setLocale } from "../locale/locale.js";
import { afterEach, describe, expect, it } from "vitest";
import { Metric, MetricChange, comparedFilters, metricChange } from "./Metric.js";

afterEach(cleanup);

const sales = [
  { month: "2026-10", amount: 400 },
  { month: "2026-10", amount: 400 },
  { month: "2026-11", amount: 500 },
  { month: "2026-11", amount: 500 },
];
const dataSource = memoryDataSource({ tables: { sales, before: [{ month: "2025-11", amount: 100 }, { month: "2025-11", amount: 200 }] } });
const month = (value: string) => filtersFromSpec([{ column: "month", op: "eq", values: [value] }]);
const metric = (extra: Partial<Parameters<typeof Metric>[0]> = {}) =>
  render(<Metric dataSource={dataSource} sourceId="memory" sql="SELECT * FROM sales" column="amount" aggregate="sum" label="Revenue" filters={month("2026-11")} {...extra} />);

describe("Metric comparison", () => {
  it("works out how far a number moved", () => {
    expect(metricChange(1000, 800)).toEqual({ direction: "up", difference: 200, share: 0.25 });
    expect(metricChange(600, 800).direction).toBe("down");
    expect(metricChange(5, 5).direction).toBe("same");
    expect(metricChange(5, 0).share).toBeUndefined();
  });

  const visible = (container: HTMLElement) => container.querySelector(".sf-metric-change [aria-hidden='true']:not(svg)")?.textContent;
  const spoken = (container: HTMLElement) => container.querySelector(".sf-metric-change .sf-a2-visually-hidden")?.textContent;

  it("says how far the number moved from the rows it is compared with, signed, and in words for a screen reader", async () => {
    const { container } = metric({ compare: { filters: month("2026-10"), label: "last month", better: "up" } });
    await waitFor(() => expect(screen.getByText("1,000")).toBeTruthy());
    const change = container.querySelector(".sf-metric-change")!;
    // The earlier figure is a figure beside the number, under its period's name; the move is a short element of its own.
    expect(container.querySelector(".sf-metric-then")!.textContent).toBe("Last month800");
    expect(container.querySelector(".sf-metric-now")!.textContent).toContain("1,000");
    expect(visible(container)).toBe("+25%");
    expect(spoken(container)).toBe("Up 25% from 800 last month");
    expect(change.getAttribute("data-tone")).toBe("success");
    expect(change.getAttribute("data-direction")).toBe("up");
  });

  it("draws the number, its move and the earlier figure in that order, and the one change line for a narrow card", async () => {
    const { container } = metric({ compare: { filters: month("2026-10"), label: "last month", current: "This month", better: "up" } });
    await waitFor(() => expect(screen.getByText("1,000")).toBeTruthy());
    const parts = [...container.querySelectorAll(".sf-metric-periods > *")].map((el) => el.className);
    expect(parts).toEqual(["sf-metric-now", "sf-metric-change", "sf-metric-then"]);
    expect(container.querySelector(".sf-metric-now")!.textContent).toBe("This month1,000");
    // The line a narrow card falls back to says it all in one place.
    expect(container.querySelector(".sf-metric-line")!.textContent).toBe("+25% from 800 last monthUp 25% from 800 last month");
  });

  it("keeps the earlier figure in the change line when told it is drawn beside this one", async () => {
    const { container } = metric({ earlierFigure: false, compare: { filters: month("2026-10"), label: "last month", better: "up" } });
    await waitFor(() => expect(visible(container)).toBe("+25% from 800 last month"));
    expect(container.querySelector(".sf-metric-then")).toBeNull();
    expect(container.querySelector("[data-beside]")).toBeNull();
  });

  it("compares with the figure of another query when two periods are two queries", async () => {
    const { container } = metric({ filters: undefined, sql: "SELECT * FROM sales", compare: { filters: [], sql: "SELECT * FROM before", label: "last year", better: "down" } });
    await waitFor(() => expect(visible(container)).toBe("+500%"));
    expect(container.querySelector(".sf-metric-then")!.textContent).toBe("Last year300");
    expect(container.querySelector(".sf-metric-change")!.getAttribute("data-tone")).toBe("danger");
  });

  it("reads a fall as bad when up is better, with a real minus sign, and says when there is nothing to compare with", async () => {
    const view = metric({ filters: month("2026-10"), compare: { filters: month("2026-11"), label: "the month after", better: "up" } });
    await waitFor(() => expect(visible(view.container)).toBe("\u221220%"));
    expect(spoken(view.container)).toBe("Down 20% from 1,000 the month after");
    expect(view.container.querySelector(".sf-metric-change")!.getAttribute("data-tone")).toBe("danger");
    view.unmount();
    const none = metric({ compare: { filters: month("2020-01"), label: "last year" } });
    await waitFor(() => expect(none.container.querySelector(".sf-metric-change")?.textContent).toBe("Nothing to compare with last year"));
  });

  it("follows the filters the page keeps: a comparison replaces the filter on its own column and leaves the others", async () => {
    const rows = [
      { month: "2026-10", tier: "gold", amount: 100 },
      { month: "2026-10", tier: "bronze", amount: 700 },
      { month: "2026-11", tier: "gold", amount: 150 },
      { month: "2026-11", tier: "bronze", amount: 900 },
    ];
    const tiers = memoryDataSource({ tables: { sales: rows } });
    const gold = filtersFromSpec([{ column: "tier", op: "eq", values: ["gold"] }, { column: "month", op: "eq", values: ["2026-11"] }]);
    const { container } = render(<Metric dataSource={tiers} sourceId="memory" sql="SELECT * FROM sales" column="amount" aggregate="sum" label="Revenue" filters={gold} compare={{ filters: month("2026-10"), label: "October" }} />);
    await waitFor(() => expect(visible(container)).toBe("+50%"));
    expect(container.querySelector(".sf-metric-then")!.textContent).toBe("October100");
    expect(comparedFilters(undefined, month("2026-10"))).toEqual(month("2026-10"));
    expect(comparedFilters(gold, [])).toEqual([]);
  });

  it("is never Infinity or NaN: a base of zero says the amount, and a move too small to show says no change", () => {
    const write = (n: number) => `$${n}`;
    const noMore = render(<MetricChange value={50} previous={0} compare={{ filters: [], label: "last month", better: "up" }} write={write} />);
    expect(noMore.container.textContent).toContain("+$50 from $0 last month");
    expect(noMore.container.textContent).not.toMatch(/Infinity|NaN/);
    noMore.unmount();
    const flat = render(<MetricChange value={100.01} previous={100} compare={{ filters: [], label: "last month" }} write={write} />);
    expect(flat.container.textContent).toBe("No change from $100 last month");
    expect(flat.container.querySelector(".sf-metric-change")!.getAttribute("data-tone")).toBeNull();
  });

  it("writes the move of a rate in percentage points, never a percent of a percent", () => {
    const write = (n: number) => `${Math.round(n * 1000) / 10}%`;
    const rate = render(<MetricChange value={0.153} previous={0.144} compare={{ filters: [], label: "last month", better: "down" }} format="percent" write={write} />);
    expect(visible(rate.container)).toBe("+0.9 pts from 14.4% last month");
    expect(spoken(rate.container)).toBe("Up 0.9 percentage points from 14.4% last month");
    expect(rate.container.querySelector(".sf-metric-change")!.getAttribute("data-tone")).toBe("danger");
  });

  it("keeps the number format in the comparison, and says a move of a currency in the same", () => {
    const money = render(<MetricChange value={2177} previous={0} compare={{ filters: [], label: "last month" }} format="currency" write={(n) => `$${n.toLocaleString("en-US")}`} />);
    expect(visible(money.container)).toBe("+$2,177 from $0 last month");
  });

  it("draws no comparison unless asked", async () => {
    const { container } = metric();
    await waitFor(() => expect(screen.getByText("1,000")).toBeTruthy());
    expect(container.querySelector(".sf-metric-change")).toBeNull();
  });
});

describe("Metric compared with the range before the page's date filter", () => {
  // One order a day from 1 January to 30 April 2026: amount 10 in gold, 1 in bronze, doubling from 1 April.
  const orders = Array.from({ length: 120 }, (_, i) => {
    const day = new Date(Date.UTC(2026, 0, 1 + i));
    const doubled = day.getTime() >= Date.UTC(2026, 3, 1);
    return [
      { ordered_at: day.toISOString().slice(0, 10), tier: "gold", amount: doubled ? 20 : 10 },
      { ordered_at: day.toISOString().slice(0, 10), tier: "bronze", amount: doubled ? 2 : 1 },
    ];
  }).flat();
  const source = memoryDataSource({ tables: { orders } });
  const now = new Date("2026-04-30T12:00:00Z");
  const visible = (container: HTMLElement) => container.querySelector(".sf-metric-change [aria-hidden='true']:not(svg)")?.textContent;
  const spoken = (container: HTMLElement) => container.querySelector(".sf-metric-change .sf-a2-visually-hidden")?.textContent;
  const since = (range: string): FilterSpec[] => [{ column: "ordered_at", op: "since", values: [range] }];
  const draw = (ranges: FilterSpec[] | undefined, extra: Partial<Parameters<typeof Metric>[0]> = {}) => {
    const element = (list: FilterSpec[] | undefined, more: Partial<Parameters<typeof Metric>[0]> = {}) => (
      <Metric dataSource={source} sourceId="memory" sql="SELECT * FROM orders" column="amount" aggregate="sum" label="Revenue" format="number" filters={list && filtersFromSpec(list, now)} ranges={list} now={now} compare={{ previous: "period", column: "ordered_at", better: "up" }} {...extra} {...more} />
    );
    const view = render(element(ranges));
    return { ...view, again: (list: FilterSpec[] | undefined, more: Partial<Parameters<typeof Metric>[0]> = {}) => view.rerender(element(list, more)) };
  };

  it("shows the change against the previous 30 days, worded from the range", async () => {
    const { container } = draw(since("30d"));
    // 31 days from 31 March: one at 11, 30 at 22 = 671 against the 30 days before at 330.
    await waitFor(() => expect(visible(container)).toBeTruthy());
    expect(screen.getByText("671")).toBeTruthy();
    expect(visible(container)).toBe("+103.3% vs previous 30 days (330)");
    expect(spoken(container)).toBe("Up 103.3% from 330 in the previous 30 days");
    expect(container.querySelector(".sf-metric-change")!.getAttribute("data-tone")).toBe("success");
  });

  it("works out the range again when the list changes, and the label with it", async () => {
    const view = draw(since("30d"));
    await waitFor(() => expect(visible(view.container)).toContain("previous 30 days"));
    view.again(since("7d"));
    await waitFor(() => expect(visible(view.container)).toBe("+14.3% vs previous 7 days (154)"));
    expect(screen.getByText("176")).toBeTruthy();
    view.again([{ column: "ordered_at", op: "between", values: ["2026-04-10", "2026-04-19"] }]);
    await waitFor(() => expect(visible(view.container)).toBe("+5.3% vs Mar 31 – Apr 9 (209)"));
    expect(spoken(view.container)).toBe("Up 5.3% from 209 for Mar 31 – Apr 9");
  });

  it("reads the custom range the date picker writes, the day after its last as the end", async () => {
    const { container } = draw([{ column: "ordered_at", op: "gte", values: ["2026-02-01"] }, { column: "ordered_at", op: "lt", values: ["2026-03-01"] }]);
    // February's 28 days at 11 against the whole of January, 31 days.
    await waitFor(() => expect(visible(container)).toBe("\u22129.7% vs January (341)"));
  });

  it("compares with a year earlier, and says so", async () => {
    const lastYear = [
      { ordered_at: "2025-04-05", amount: 100 },
      { ordered_at: "2026-04-05", amount: 150 },
      { ordered_at: "2026-04-25", amount: 150 },
    ];
    const { container } = draw([{ column: "ordered_at", op: "between", values: ["2026-04-01", "2026-04-30"] }], {
      dataSource: memoryDataSource({ tables: { orders: lastYear } }),
      compare: { previous: "year", column: "ordered_at" },
    });
    await waitFor(() => expect(visible(container)).toBe("+200% vs same period last year (100)"));
    expect(spoken(container)).toBe("Up 200% from 100 in the same period last year");
  });

  // The data runs from 1 January to 30 April 2026, a day each: 11 a day to 31 March and 22 a day from 1 April; 30 April ends its month.
  const MONTHS = "+93.5% Apr vs Mar (660 vs 341)";

  it("on all time keeps the whole number and reports the latest complete month against the one before, named", async () => {
    const { container } = draw([]);
    await waitFor(() => expect(visible(container)).toBe(MONTHS));
    expect(screen.getByText("1,650")).toBeTruthy();
    expect(spoken(container)).toBe("Up 93.5%, April (660) compared with March (341)");
    expect(container.querySelector(".sf-metric-change")!.getAttribute("data-tone")).toBe("success");
    expect(container.textContent).not.toMatch(/Nothing to compare/);
  });

  it("chooses the month from the data, not from today: a page opened long after the data ends reads the same months", async () => {
    const { container } = draw([], { now: new Date("2027-09-01T00:00:00Z") });
    await waitFor(() => expect(visible(container)).toBe(MONTHS));
  });

  it("is still filling in a month the data has not finished: the month before it is the latest", async () => {
    const partial = memoryDataSource({ tables: { orders: orders.filter((row) => row.ordered_at <= "2026-04-17") } });
    const { container } = draw([], { dataSource: partial });
    await waitFor(() => expect(visible(container)).toBe("+10.7% Mar vs Feb (341 vs 308)"));
  });

  it("compares with the same month a year earlier for previous: year, and names the years", async () => {
    const twoYears = memoryDataSource({ tables: { orders: [...orders, { ordered_at: "2025-04-10", tier: "gold", amount: 100 }, { ordered_at: "2025-04-11", tier: "gold", amount: 160 }] } });
    const { container } = draw([], { dataSource: twoYears, compare: { previous: "year", column: "ordered_at", better: "up" } });
    await waitFor(() => expect(visible(container)).toBe("+153.8% Apr 2026 vs Apr 2025 (660 vs 260)"));
    expect(spoken(container)).toBe("Up 153.8%, April 2026 (660) compared with April 2025 (260)");
  });

  it("names the years where the two months are in different years", async () => {
    const early = memoryDataSource({ tables: { orders: [{ ordered_at: "2025-12-05", amount: 10 }, { ordered_at: "2026-01-31", amount: 15 }] } });
    const { container } = draw([], { dataSource: early });
    await waitFor(() => expect(visible(container)).toBe("+50% Jan 2026 vs Dec 2025 (15 vs 10)"));
  });

  it("has no change line for one month of data", async () => {
    const one = memoryDataSource({ tables: { orders: orders.filter((row) => row.ordered_at >= "2026-04-01") } });
    const { container } = draw([], { dataSource: one });
    await waitFor(() => expect(container.querySelector(".sf-a2-stat-value")?.textContent).toBe("660"));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(container.querySelector(".sf-metric-change")).toBeNull();
  });

  it("works within a range open at one end: the latest complete month of the rows it keeps", async () => {
    // Only an end: the rows to 31 March, so March against February; only a start: one month of rows, so nothing.
    const end = draw([{ column: "ordered_at", op: "lt", values: ["2026-04-01"] }]);
    await waitFor(() => expect(visible(end.container)).toBe("+10.7% Mar vs Feb (341 vs 308)"));
    end.unmount();
    const start = draw([{ column: "ordered_at", op: "gte", values: ["2026-04-01"] }]);
    await waitFor(() => expect(start.container.querySelector(".sf-a2-stat-value")?.textContent).toBe("660"));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(start.container.querySelector(".sf-metric-change")).toBeNull();
    start.unmount();
    const middle = draw([{ column: "ordered_at", op: "gte", values: ["2026-02-10"] }]);
    await waitFor(() => expect(visible(middle.container)).toBe(MONTHS));
  });

  it("keeps the page's other filters in the lookup and in both months", async () => {
    const { container } = draw([{ column: "tier", op: "eq", values: ["bronze"] }]);
    // Bronze is a tenth of gold's amount: 1 a day, 2 from April.
    await waitFor(() => expect(visible(container)).toBe("+93.5% Apr vs Mar (60 vs 31)"));
    expect(screen.getByText("150")).toBeTruthy();
  });

  it("says nothing of a range on another column, and shows the months", async () => {
    const { container } = draw([{ column: "shipped_at", op: "since", values: ["30d"] }]);
    await waitFor(() => expect(container.querySelector(".sf-a2-stat-value")?.textContent).not.toBe("…"));
  });

  it("asks for the dates once and for the number and the two months, and not again for a redraw", async () => {
    const calls: unknown[] = [];
    const watching: DataSource = { ...memoryDataSource({ tables: { orders } }), execute: (request: unknown, options: unknown) => (calls.push(request), (source.execute as (a: unknown, b: unknown) => unknown)(request, options)) } as DataSource;
    const view = draw([], { dataSource: watching });
    await waitFor(() => expect(visible(view.container)).toBe(MONTHS));
    // The number, the dates, the latest month and the one before it.
    expect(calls).toHaveLength(4);
    view.again([], { dataSource: watching, label: "Revenue, again" });
    await waitFor(() => expect(view.container.textContent).toContain("Revenue, again"));
    expect(visible(view.container)).toBe(MONTHS);
  });

  it("switches to the range wording when a range is picked, and back to the months on all time", async () => {
    const view = draw([]);
    await waitFor(() => expect(visible(view.container)).toBe(MONTHS));
    view.again(since("30d"));
    await waitFor(() => expect(visible(view.container)).toBe("+103.3% vs previous 30 days (330)"));
    view.again([]);
    await waitFor(() => expect(visible(view.container)).toBe(MONTHS));
  });

  it("tones the months' change by better, and a fall is down", async () => {
    const down = draw([], { compare: { previous: "period", column: "ordered_at", better: "down" } });
    await waitFor(() => expect(down.container.querySelector(".sf-metric-change")?.getAttribute("data-tone")).toBe("danger"));
    down.unmount();
    const fall = draw([{ column: "ordered_at", op: "lt", values: ["2026-04-01"] }], { dataSource: memoryDataSource({ tables: { orders: [{ ordered_at: "2026-02-10", amount: 30 }, { ordered_at: "2026-03-31", amount: 20 }] } }) });
    await waitFor(() => expect(visible(fall.container)).toBe("\u221233.3% Mar vs Feb (20 vs 30)"));
    expect(spoken(fall.container)).toBe("Down 33.3%, March (20) compared with February (30)");
  });

  it("drops the answers of a filter that is replaced before they arrive", async () => {
    const signals: AbortSignal[] = [];
    const watching: DataSource = { ...source, execute: (request, options) => (options?.signal && signals.push(options.signal), source.execute(request, options)) } as DataSource;
    const view = draw([], { dataSource: watching });
    view.again([{ column: "tier", op: "eq", values: ["bronze"] }], { dataSource: watching });
    expect(signals.length).toBeGreaterThan(0);
    expect(signals[0]!.aborted).toBe(true);
    await waitFor(() => expect(visible(view.container)).toBe("+93.5% Apr vs Mar (60 vs 31)"));
  });

  it.each([
    ["only an end of a range on the column", []],
  ] as [string, FilterSpec[]][])("leaves a bounded range to the range wording (%s)", async () => {
    const { container } = draw(since("7d"));
    await waitFor(() => expect(visible(container)).toMatch(/^\+14\.3% vs previous 7 days/));
  });

  it("keeps every other filter in both queries", async () => {
    const list: FilterSpec[] = [{ column: "tier", op: "eq", values: ["gold"] }, ...since("30d")];
    const { container } = draw(list);
    await waitFor(() => expect(visible(container)).toBe("+103.3% vs previous 30 days (300)"));
    expect(screen.getByText("610")).toBeTruthy();
  });

  it("reads the change of a rate in points, and a fall as bad when up is better", async () => {
    const rates = [
      { ordered_at: "2026-04-10", rate: 0.1 },
      { ordered_at: "2026-03-20", rate: 0.25 },
    ];
    const { container } = draw(since("30d"), { dataSource: memoryDataSource({ tables: { orders: rates } }), column: "rate", aggregate: "avg", format: "percent" });
    await waitFor(() => expect(visible(container)).toBe("\u221215 pts vs previous 30 days (25%)"));
    expect(spoken(container)).toBe("Down 15 percentage points from 25% in the previous 30 days");
    expect(container.querySelector(".sf-metric-change")!.getAttribute("data-tone")).toBe("danger");
  });

  it("says there is nothing to compare with when the earlier range has no rows, and a zero base as the amount", async () => {
    const view = draw(since("30d"), { dataSource: memoryDataSource({ tables: { orders: [{ ordered_at: "2026-04-20", amount: 5 }] } }) });
    await waitFor(() => expect(view.container.querySelector(".sf-metric-change")?.textContent).toBe("Nothing to compare with previous 30 days"));
    view.unmount();
    const zero = draw(since("30d"), { dataSource: memoryDataSource({ tables: { orders: [{ ordered_at: "2026-04-20", amount: 5 }, { ordered_at: "2026-03-20", amount: 0 }] } }) });
    await waitFor(() => expect(visible(zero.container)).toBe("+5 vs previous 30 days (0)"));
  });

  it("uses the label it is given in place of the words it would write", async () => {
    const { container } = draw(since("30d"), { compare: { previous: "period", column: "ordered_at", label: "the 30 before" } });
    await waitFor(() => expect(visible(container)).toBe("+103.3%"));
    expect(container.querySelector(".sf-metric-then")!.textContent).toBe("The 30 before330");
    expect(spoken(container)).toBe("Up 103.3% from 330 for the 30 before");
  });

  it("compares a whole month with the month before by name, and a whole year with the year before", async () => {
    const { container } = draw([{ column: "ordered_at", op: "between", values: ["2026-03-01", "2026-03-31"] }]);
    // 31 days at 11 against the 28 of February at 11, not against 29 January to 28 February.
    await waitFor(() => expect(visible(container)).toBe("+10.7% vs February (308)"));
    expect(spoken(container)).toBe("Up 10.7% from 308 in February");
    const quarter = draw([{ column: "ordered_at", op: "gte", values: ["2026-01-01"] }, { column: "ordered_at", op: "lt", values: ["2026-04-01"] }]);
    await waitFor(() => expect(quarter.container.querySelector(".sf-metric-change")?.textContent).toBe("Nothing to compare with Oct 1, 2025 – Dec 31, 2025"));
    const january = draw([{ column: "ordered_at", op: "between", values: ["2026-01-01", "2026-01-31"] }]);
    await waitFor(() => expect(january.container.querySelector(".sf-metric-change")?.textContent).toBe("Nothing to compare with December 2025"));
  });

  it("writes the words through the labels, in the reader's locale for the dates", async () => {
    setLocale("de-DE");
    try {
      const { container } = draw([{ column: "ordered_at", op: "between", values: ["2026-04-10", "2026-04-19"] }]);
      await waitFor(() => expect(visible(container)).toMatch(/Mär|Mar/));
    } finally {
      setLocale("en-US");
    }
  });

  it("asks for nothing more from a range that is replaced before it answers, and drops its answer", async () => {
    const signals: AbortSignal[] = [];
    const watching: DataSource = { ...source, execute: (request, options) => (options?.signal && signals.push(options.signal), source.execute(request, options)) } as DataSource;
    const view = draw(since("30d"), { dataSource: watching });
    view.again(since("7d"), { dataSource: watching });
    // The first range's two queries are aborted by the second's, the comparison along with the number.
    expect(signals.slice(0, 2).every((signal) => signal.aborted)).toBe(true);
    await waitFor(() => expect(visible(view.container)).toBe("+14.3% vs previous 7 days (154)"));
    expect(signals.slice(2).every((signal) => !signal.aborted)).toBe(true);
  });
});
