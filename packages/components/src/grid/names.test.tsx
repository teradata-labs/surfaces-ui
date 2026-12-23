// @vitest-environment jsdom
import { memoryDataSource } from "@surfaces-ui/data";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { dataNotes } from "../data/DataNotes.js";
import { DataGrid } from "./DataGrid.js";

afterEach(cleanup);

const dataSource = memoryDataSource({ tables: { orders: [{ order_id: 1, ordered_at: "2026-03-01", customer_name: "Acme", q1_2026_total: 5 }] } });
const grid = (extra: Partial<Parameters<typeof DataGrid>[0]> = {}) => render(<DataGrid dataSource={dataSource} sourceId="memory" sql="SELECT * FROM orders" height={300} rowHeight={30} {...extra} />);
const heads = () => screen.getAllByRole("columnheader").map((h) => h.querySelector(".sf-grid-name")?.textContent);
const sorts = () => screen.getAllByRole("columnheader").map((h) => h.querySelector("button")?.getAttribute("title"));

describe("a grid's headings", () => {
  it("read as words when the author gave none, with the column's own name and type in the tooltip", async () => {
    grid();
    await waitFor(() => expect(heads()).toEqual(["Order id", "Ordered at", "Customer name", "Q1 2026 total"]));
    expect(sorts()[2]).toBe("customer_name · Utf8");
  });

  it("are the author's labels where given, else words", async () => {
    grid({ columns: { labels: { customer_name: "Customer" } } });
    await waitFor(() => expect(heads()).toEqual(["Order id", "Ordered at", "Customer", "Q1 2026 total"]));
  });

  it("are still arranged by the column's own name: `order` and `hidden` name columns, never words, and the tooltip keeps the name and the type", async () => {
    grid({ columns: { order: ["customer_name", "order_id", "q1_2026_total", "ordered_at"], hidden: ["ordered_at"] } });
    await waitFor(() => expect(heads()).toEqual(["Customer name", "Order id", "Q1 2026 total"]));
    expect(sorts()[0]).toBe("customer_name · Utf8");
  });

  it("keep the column names for a tool whose reader writes SQL (`rawNames`), and a label still wins", async () => {
    grid({ rawNames: true, columns: { labels: { order_id: "Order" } } });
    await waitFor(() => expect(heads()).toEqual(["Order", "ordered_at", "customer_name", "q1_2026_total"]));
  });
});

describe("the note under a view that a filter could not be applied to", () => {
  const notice = { code: "FILTER_COLUMN_MISSING", message: "Not filtered by month_start: its rows have no month_start column." };

  it("says the column as words, once, readably", () => {
    expect(dataNotes([notice, notice])).toEqual(["Not filtered by Month start: these rows have no such column."]);
  });

  it("uses a label the view knows, and keeps any other message as it came", () => {
    expect(dataNotes([notice], { month_start: "Month" })).toEqual(["Not filtered by Month: these rows have no such column."]);
    expect(dataNotes([{ code: "FILTER_COLUMN_MISSING", message: "Something else" }, { code: "OTHER", message: "hidden" }])).toEqual(["Something else"]);
  });
});
