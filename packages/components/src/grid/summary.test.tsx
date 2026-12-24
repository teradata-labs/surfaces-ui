// @vitest-environment jsdom
import { memoryDataSource } from "@surfaces-ui/data";
import { FilterOperator } from "@surfaces-ui/proto";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DataGrid } from "./DataGrid.js";
import { lowerWords, sortWords, summable } from "./summary.js";
import { Field, Float64, Utf8 } from "apache-arrow";

afterEach(cleanup);

const orders = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, region: i % 2 ? "North" : "South", value: (i + 1) * 1000.25, win_rate: 0.5, day: `2026-01-${String((i % 28) + 1).padStart(2, "0")}` }));
const small = orders.slice(0, 10);
const source = memoryDataSource({ tables: { orders, small } });
const grid = (extra: Partial<Parameters<typeof DataGrid>[0]> = {}) => render(<DataGrid dataSource={source} sourceId="memory" sql="SELECT * FROM orders" height={300} rowHeight={30} {...extra} />);
const summary = () => document.querySelector(".sf-grid-summary")?.textContent;

describe("the line above a long list", () => {
  it("gives the count, what the sorted column adds up to, and how it is sorted", async () => {
    grid({ sorts: [{ column: "value", desc: true }], formats: { value: { kind: "currency" } } });
    // 1,000.25 + 2,000.50 + ... + 40,010 = 820 x 1,000.25, written the way a headline figure is.
    await waitFor(() => expect(summary()).toBe("40 rows · $820.2K value · sorted by Value, highest first"));
  });

  it("is the only place the count is seen: the footer only announces it", async () => {
    const { container } = grid();
    await waitFor(() => expect(summary()).toBe("40 rows"));
    const announced = container.querySelector(".sf-grid-footer [aria-live=polite]")!;
    expect(announced.textContent).toBe("40 rows");
    expect(announced.className).toBe("sf-visually-hidden");
  });

  it("says how many of all the rows a filter leaves, without counting the rows twice", async () => {
    const { rerender } = grid();
    await waitFor(() => expect(summary()).toBe("40 rows"));
    rerender(<DataGrid dataSource={source} sourceId="memory" sql="SELECT * FROM orders" height={300} rowHeight={30} filters={[{ column: "region", operator: FilterOperator.IN, values: [{ kind: { case: "stringValue", value: "North" } }] }]} />);
    await waitFor(() => expect(summary()).toMatch(/^20 of 40 rows/));
  });

  it("is drawn for a grid with formats and no sort", async () => {
    grid({ formats: { value: { kind: "currency" } } });
    await waitFor(() => expect(summary()).toBe("40 rows"));
  });

  it("adds up only what adds up: not a rate, an identifier or a date", async () => {
    grid({ sorts: [{ column: "win_rate", desc: false }] });
    await waitFor(() => expect(summary()).toBe("40 rows · sorted by Win rate, lowest first"));
  });

  it("is not there for a short list, a grid with no footer, or when it is switched off", async () => {
    const short = render(<DataGrid dataSource={source} sourceId="memory" sql="SELECT * FROM small" height={300} rowHeight={30} />);
    await waitFor(() => expect(screen.getAllByRole("gridcell").length).toBeGreaterThan(0));
    expect(summary()).toBeUndefined();
    short.unmount();
    grid({ summary: false });
    await waitFor(() => expect(screen.getAllByRole("gridcell").length).toBeGreaterThan(0));
    expect(summary()).toBeUndefined();
    expect(document.querySelector(".sf-grid-footer [aria-live=polite]")!.className).toBe("");
  });
});

describe("money and numbers a person did not ask to the cent", () => {
  it("shows whole units in a column that reaches 1,000, every row alike", async () => {
    grid({ formats: { value: { kind: "currency" } }, sorts: [{ column: "value", desc: false }], summary: false });
    await screen.findByText("$1,000");
    expect(screen.getByText("$2,001")).toBeTruthy();
  });

  it("keeps cents in a column of small amounts, and where `decimals` was given", async () => {
    const cheap = memoryDataSource({ tables: { cheap: [{ id: 1, price: 4.5 }, { id: 2, price: 19.99 }] } });
    const { unmount } = render(<DataGrid dataSource={cheap} sourceId="memory" sql="SELECT * FROM cheap" formats={{ price: { kind: "currency" } }} />);
    await screen.findByText("$19.99");
    unmount();
    render(<DataGrid dataSource={source} sourceId="memory" sql="SELECT * FROM orders" formats={{ value: { kind: "currency", decimals: 2 } }} summary={false} sorts={[{ column: "value", desc: false }]} />);
    await screen.findByText("$1,000.25");
  });
});

describe("what the summary line reads", () => {
  const field = (name: string, type: Float64 | Utf8) => new Field(name, type);
  it("tells money and quantities from rates, identifiers and text", () => {
    expect(summable(field("value_at_stake", new Float64()), undefined)).toBe(true);
    expect(summable(field("qty_outstanding", new Float64()), { kind: "number" })).toBe(true);
    expect(summable(field("win_rate", new Float64()), undefined)).toBe(false);
    expect(summable(field("order_id", new Float64()), undefined)).toBe(false);
    expect(summable(field("unit_price", new Float64()), { kind: "currency" })).toBe(false);
    expect(summable(field("share", new Float64()), { kind: "percent" })).toBe(false);
    expect(summable(field("region", new Utf8()), undefined)).toBe(false);
  });

  it("puts a sort in words by what is sorted", () => {
    expect(sortWords(field("value", new Float64()), true)).toBe("highest first");
    expect(sortWords(field("value", new Float64()), false)).toBe("lowest first");
    expect(sortWords(field("region", new Utf8()), false)).toBe("A to Z");
  });

  it("lowers the words of a heading but not an acronym", () => {
    expect(lowerWords("Value at stake")).toBe("value at stake");
    expect(lowerWords("PO value")).toBe("PO value");
  });
});
