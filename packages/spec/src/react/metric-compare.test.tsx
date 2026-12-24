// @vitest-environment jsdom
import { DataSourceProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { type PageDocument, pageSurface, validatePage } from "@surfaces-ui/document";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { SurfaceView, analyticsRenderers } from "./index.js";
import { metricAdvice } from "./more.js";

afterEach(cleanup);

// An order a day for 120 days, 20 in the last 31 days (today and the 30 before: where "Last 30 days" starts) and 10 before those.
const today = new Date();
const day = (ago: number) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - ago)).toISOString().slice(0, 10);
const orders = Array.from({ length: 120 }, (_, ago) => ({ ordered_at: day(ago), shipped_at: day(ago), tier: ago % 2 === 0 ? "gold" : "bronze", amount: ago <= 30 ? 20 : 10 }));
const dataSource = memoryDataSource({ tables: { orders, earlier: orders.map((order) => ({ ...order, amount: 5 })) } });
const sql = "SELECT * FROM orders";
const shared = { "@path": "/filters" };

const page = (compare: Record<string, unknown>, filters: unknown = shared, data: unknown[] = []): PageDocument => ({
  id: "p",
  title: "P",
  catalogId: analyticsCatalog.id,
  components: [
    { id: "root", component: "Column", children: ["dates", "revenue"] },
    { id: "dates", component: "DateRangePicker", label: "Order date", column: "ordered_at", filters: shared },
    { id: "revenue", component: "Metric", sourceId: "memory", sql, column: "amount", aggregate: "sum", label: "Revenue", ...(filters === null ? {} : { filters }), compare },
  ] as never,
  data: { filters: data },
});

const draw = (given: PageDocument, onContext = vi.fn()) => {
  expect(validatePage(given, analyticsCatalog)).toEqual([]);
  return render(
    <DataSourceProvider dataSource={dataSource}>
      <SurfaceView surface={pageSurface(given)} catalog={analyticsCatalog} renderers={analyticsRenderers} onContext={onContext} />
    </DataSourceProvider>,
  );
};
const change = (container: HTMLElement) => container.querySelector(".sf-metric-change");
// What a reader sees of the change, not the sentence said to a screen reader beside it.
const shown = (container: HTMLElement) => change(container)?.querySelector("[aria-hidden='true']:not(svg)")?.textContent ?? change(container)?.textContent;
const choose = (name: string) => {
  fireEvent.click(screen.getByRole("button", { name: /Order date/ }));
  fireEvent.click(screen.getByRole("radio", { name }));
};

describe("a Metric compared with the range before the page's date filter", () => {
  // "+12.7% Apr vs Mar (2,177 vs 1,931)": two named months, the later one first, never the previous range's wording.
  const MONTHS = /^[+\u2212]\d+(\.\d+)?% [A-Z][a-z]{2}( \d{4})? vs [A-Z][a-z]{2}( \d{4})? \([\d,]+ vs [\d,]+\)$/;

  it("shows the latest month against the one before on All time, a change against the previous 30 days once a preset is chosen, and the months again on All time", async () => {
    const { container } = draw(page({ previous: "period", column: "ordered_at", better: "up" }));
    // 31 x 20 and 89 x 10: the whole of the rows is the number, and the line names the two months it is between.
    await waitFor(() => expect(screen.getByText("1,510")).toBeTruthy());
    await waitFor(() => expect(shown(container)).toMatch(MONTHS));
    expect(change(container)!.querySelector(".sf-a2-visually-hidden")!.textContent).toMatch(/^(Up|Down) [\d.]+%, [A-Z][a-z]+( \d{4})? \([\d,]+\) compared with [A-Z][a-z]+( \d{4})? \([\d,]+\)$/);
    expect(container.textContent).not.toMatch(/Nothing to compare/);

    choose("Last 30 days");
    await waitFor(() => expect(shown(container)).toBe("+106.7% vs previous 30 days (300)"));
    expect(screen.getByText("620")).toBeTruthy();
    expect(change(container)!.querySelector(".sf-a2-visually-hidden")!.textContent).toBe("Up 106.7% from 300 in the previous 30 days");
    expect(change(container)!.getAttribute("data-tone")).toBe("success");

    choose("Last 7 days");
    await waitFor(() => expect(shown(container)).toBe("+14.3% vs previous 7 days (140)"));

    choose("All time");
    await waitFor(() => expect(shown(container)).toMatch(MONTHS));
    expect(screen.getByText("1,510")).toBeTruthy();
  });

  it("starts on the range the page's data gives it, and compares with a year earlier when asked", async () => {
    const { container } = draw(page({ previous: "year", column: "ordered_at" }, shared, [{ column: "ordered_at", op: "since", values: ["30d"] }]));
    // Nothing a year ago in this data: said so, and not as a zero.
    await waitFor(() => expect(change(container)?.textContent).toBe("Nothing to compare with same period last year"));
    expect(screen.getByRole("button", { name: /Order date.*Last 30 days/ })).toBeTruthy();
  });

  it("works with filters written inline, and keeps the others in both numbers", async () => {
    const { container } = draw(page({ previous: "period", column: "ordered_at" }, [{ column: "tier", op: "eq", values: ["gold"] }, { column: "ordered_at", op: "since", values: ["30d"] }]));
    // Gold is every other day: 16 of the last 31 and 15 of the 30 before them.
    await waitFor(() => expect(shown(container)).toMatch(/^\+\d+(\.\d+)?% vs previous 30 days \(\d+\)$/));
    expect(screen.getByText("320")).toBeTruthy();
  });

  it("tells the agent when the metric's filters have no range on its column, and draws nothing of it", async () => {
    const onContext = vi.fn();
    const { container } = draw(page({ previous: "period", column: "shipped_at" }, shared, [{ column: "ordered_at", op: "since", values: ["30d"] }]), onContext);
    await waitFor(() => expect(screen.getByText("620")).toBeTruthy());
    expect(change(container)).toBeNull();
    await waitFor(() => expect(onContext).toHaveBeenCalledWith("revenue", expect.objectContaining({ kind: "advice.metric" })));
    const note = onContext.mock.calls.find((call) => call[1].kind === "advice.metric")![1].summary as string;
    expect(note).toContain('Advice on metric "revenue", not an error');
    expect(note).toContain("compare.previous reads the range on shipped_at, and this metric's filters have none");
    expect(note).toContain("bind `filters` to the page's list or name the picker's column");
    // Said once, and never in the page.
    expect(onContext.mock.calls.filter((call) => call[1].kind === "advice.metric")).toHaveLength(1);
    expect(container.textContent).not.toMatch(/compare\.previous|Advice/);
  });

  it("says nothing of a metric with no filters: it reports the latest month against the one before, and needs none", async () => {
    const onContext = vi.fn();
    const { container } = draw(page({ previous: "period", column: "ordered_at" }, null), onContext);
    await waitFor(() => expect(shown(container) ?? container.innerHTML).toMatch(MONTHS), { timeout: 4000 });
    expect(onContext.mock.calls.filter((call) => call[1].kind === "advice.metric")).toHaveLength(0);
  });

  it("says nothing on All time, nor with no filters, nor when the range is on its column, nor of a fixed comparison", () => {
    expect(metricAdvice({ previous: "period", column: "d" }, [])).toBeUndefined();
    expect(metricAdvice({ previous: "period", column: "d" }, undefined)).toBeUndefined();
    expect(metricAdvice({ previous: "period", column: "d" }, [{ column: "tier", op: "eq", values: ["gold"] }])).toBeUndefined();
    expect(metricAdvice({ previous: "period", column: "d" }, [{ column: "d", op: "since", values: ["30d"] }])).toBeUndefined();
    expect(metricAdvice({ previous: "period", column: "d" }, [{ column: "e", op: "gte", values: ["2026-01-01"] }, { column: "d", op: "between", values: ["2026-01-01", "2026-01-02"] }])).toBeUndefined();
    expect(metricAdvice({ previous: "period", column: "d" }, [{ column: "e", op: "since", values: ["30d"] }])).toContain("(they have a range on e)");
    expect(metricAdvice({ filters: [], label: "March" } as never, undefined)).toBeUndefined();
    expect(metricAdvice(undefined, undefined)).toBeUndefined();
  });

  it("leaves the fixed comparison as it was", async () => {
    const { container } = draw(page({ filters: [{ column: "tier", op: "eq", values: ["bronze"] }], label: "bronze", better: "up" }));
    await waitFor(() => expect(shown(container)).toMatch(/^[+−]\d+(\.\d+)?%$/)); expect(container.querySelector(".sf-metric-then")!.textContent).toMatch(/^Bronze\d+$/);
  });

  it("compares with the figure of another query, so two periods are one card with its change", async () => {
    const { container } = draw(page({ sql: "SELECT * FROM earlier", label: "last year", better: "up" }, null));
    await waitFor(() => expect(shown(container)).toMatch(/^\+\d+(\.\d+)?%$/));
    expect(container.querySelector(".sf-metric-then")!.textContent).toBe("Last year600");
    expect(change(container)!.querySelector(".sf-a2-visually-hidden")!.textContent).toMatch(/^Up /);
  });

  it("keeps the metric's page filters on the other query", async () => {
    const gold = [{ column: "tier", op: "eq", values: ["gold"] }];
    const { container } = draw(page({ sql: "SELECT * FROM earlier", label: "last year" }, gold));
    // Gold is every other day: 60 of 120 orders at 5 is 300.
    await waitFor(() => expect(container.querySelector(".sf-metric-then")?.textContent).toBe("Last year300"));
  });

  describe("an earlier figure a sibling Metric already shows", () => {
    const own = { id: "now", component: "Metric", sourceId: "memory", sql, column: "amount", aggregate: "sum", label: "This year", compare: { sql: "SELECT * FROM earlier", label: "Last year" } };
    const twin = (extra: Record<string, unknown>) => ({ id: "then", component: "Metric", sourceId: "memory", sql: "SELECT * FROM earlier", column: "amount", aggregate: "sum", label: "Last year", ...extra });
    const row = (kind: "Row" | "Column" | "Grid", ...others: Record<string, unknown>[]): PageDocument => ({
      id: "p",
      title: "P",
      catalogId: analyticsCatalog.id,
      components: [{ id: "root", component: kind, children: ["now", ...others.map((o) => o.id)], ...(kind === "Grid" ? { columns: 2 } : {}) }, own, ...others] as never,
      data: {},
    });

    it.each(["Row", "Column", "Grid"] as const)("is not drawn twice in a %s: the Metric keeps the change line when a sibling is that period", async (kind) => {
      const { container } = draw(row(kind, twin({})));
      await waitFor(() => expect(container.textContent).toMatch(/from [\d,]+ Last year/));
      expect(container.querySelector("[data-beside]")).toBeNull();
    });

    it("is matched by the query too, and drawn beside the number when no sibling shows it", async () => {
      const byQuery = draw(row("Row", twin({ label: "Previous" })));
      await waitFor(() => expect(byQuery.container.textContent).toMatch(/from [\d,]+ Last year/));
      expect(byQuery.container.querySelector("[data-beside]")).toBeNull();
      byQuery.unmount();
      const alone = draw(row("Row", twin({ label: "Previous", sql: "SELECT * FROM orders" })));
      await waitFor(() => expect(alone.container.querySelector("[data-beside] .sf-metric-then")?.textContent).toBe("Last year600"));
    });
  });

  it("asks for a label with sql, and refuses sql with previous", () => {
    const messages = (compare: Record<string, unknown>) => validatePage(page(compare), analyticsCatalog).map((problem) => problem.message);
    expect(messages({ sql: "SELECT * FROM orders" }).join()).toMatch(/label/);
    expect(messages({ previous: "period", column: "ordered_at", sql: "SELECT * FROM orders", label: "x" }).join()).toMatch(/either `previous`/);
  });
});
