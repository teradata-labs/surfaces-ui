// @vitest-environment jsdom
import { memoryLineage } from "@surfaces-ui/data";
import { ColumnDerivation } from "@surfaces-ui/proto";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ColumnLineage, type LineageEdgeSpec, type LineageTableSpec, layoutLineage, lineageReading } from "./ColumnLineage.js";
import { ColumnLineageView, LineageProvider } from "./ColumnLineageView.js";

afterEach(cleanup);

const tables: LineageTableSpec[] = [
  { id: "raw", name: "orders_raw", kind: "Source", columns: [{ name: "price", type: "DECIMAL" }, { name: "quantity" }, { name: "status" }, { name: "loaded_at" }] },
  { id: "clean", name: "orders_clean", kind: "Table", columns: [{ name: "revenue" }, { name: "status" }] },
  { id: "daily", name: "daily_sales", kind: "View", columns: [{ name: "revenue" }, { name: "orders" }] },
];
const edge = (from: string, to: string, how: LineageEdgeSpec["how"] = "copied", expression?: string): LineageEdgeSpec => {
  const [fromTable, fromColumn] = from.split(".") as [string, string];
  const [toTable, toColumn] = to.split(".") as [string, string];
  return { fromTable, fromColumn, toTable, toColumn, how, expression };
};
const edges = [
  edge("raw.price", "clean.revenue", "computed", "price * quantity"),
  edge("raw.quantity", "clean.revenue", "computed", "price * quantity"),
  edge("raw.status", "clean.status"),
  edge("clean.revenue", "daily.revenue", "aggregated", "sum(revenue)"),
  edge("clean.status", "daily.revenue", "condition", "status = 'paid'"),
  edge("clean.status", "daily.orders", "condition", "status = 'paid'"),
];
const column = (table: string, name: string) => within(screen.getByRole("region", { name: new RegExp(`^${table}`) })).getByRole("button", { name: new RegExp(`^${name}`) });

describe("layoutLineage", () => {
  it("puts a table one column after the furthest table it reads, and leaves out columns that are not drawn", () => {
    const layout = layoutLineage(tables, edges, (table, name) => !(table === "raw" && name === "loaded_at"));
    expect([layout.tables.raw!.layer, layout.tables.clean!.layer, layout.tables.daily!.layer]).toEqual([0, 1, 2]);
    expect(layout.tables.raw!.columns).toEqual(["price", "quantity", "status"]);
    expect(layout.tables.raw!.hidden).toBe(1);
    expect(layout.tables.clean!.x).toBeGreaterThan(layout.tables.raw!.x);
    expect(layout.width).toBeGreaterThan(layout.tables.daily!.x);
  });

  it("does not hang on tables that read each other", () => {
    const loop = layoutLineage(tables.slice(0, 2), [edge("raw.status", "clean.status"), edge("clean.status", "raw.status")]);
    expect(Object.keys(loop.tables)).toEqual(["raw", "clean"]);
  });
});

describe("lineageReading", () => {
  it("says what a column is made from, by how, and what it feeds", () => {
    expect(lineageReading(tables, edges, { table: "clean", column: "revenue" })).toBe(
      "orders_clean.revenue is computed from orders_raw.price and orders_raw.quantity (price * quantity). It is summarised into daily_sales.revenue. In all, 2 columns upstream and 1 column downstream.",
    );
    expect(lineageReading(tables, edges, { table: "daily", column: "revenue" })).toBe(
      "daily_sales.revenue is summarised from orders_clean.revenue (sum(revenue)) and limited to rows chosen by orders_clean.status (status = 'paid'). Nothing here is made from it. In all, 5 columns upstream.",
    );
    expect(lineageReading(tables, edges, { table: "raw", column: "status" }, "downstream")).toBe("orders_raw.status is copied into orders_clean.status. In all, 3 columns downstream.");
  });
});

describe("ColumnLineage", () => {
  it("draws each table's linked columns, counts the rest, and lists every link in a table", () => {
    render(<ColumnLineage tables={tables} edges={edges} />);
    expect(screen.getByText("3 tables, 7 columns and 6 links. Choose a column to see what it is made from and what it feeds.")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "orders_raw, Source" })).getAllByRole("button")).toHaveLength(3);
    expect(screen.getByText("1 column with no link here")).toBeTruthy();
    expect(screen.getByText("All 6 links as a table")).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(7);
    expect(column("orders_clean", "revenue").textContent).toContain("(made from 2 columns, feeds 1 column)");
  });

  it("lights a chosen column's lineage, dims the rest, says it in words and tells the agent", () => {
    const onContext = vi.fn();
    const { container } = render(<ColumnLineage tables={tables} edges={edges} onContext={onContext} />);
    fireEvent.click(column("orders_clean", "revenue"));
    expect(column("orders_clean", "revenue").getAttribute("aria-pressed")).toBe("true");
    expect(column("orders_raw", "price").hasAttribute("data-lit")).toBe(true);
    expect(column("orders_raw", "status").hasAttribute("data-dim")).toBe(true);
    expect(container.querySelectorAll("path[data-lit]")).toHaveLength(3);
    expect(container.querySelectorAll("path[data-dim]")).toHaveLength(3);
    expect(screen.getByText(/^orders_clean.revenue is computed from orders_raw.price and orders_raw.quantity/)).toBeTruthy();
    expect(screen.getByText("3 links in this column's lineage, as a table")).toBeTruthy();
    expect(onContext).toHaveBeenCalledWith(expect.objectContaining({ kind: "column.selected", subject: { table: "clean", column: "revenue", upstream: 2, downstream: 1 } }));
    fireEvent.click(screen.getByRole("button", { name: "Show every column" }));
    expect(container.querySelectorAll("path[data-dim]")).toHaveLength(0);
    expect(onContext).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "column.cleared" }));
  });

  it("draws only the chosen column's lineage when asked, and follows one direction", () => {
    const { container } = render(<ColumnLineage tables={tables} edges={edges} selected={{ table: "clean", column: "status" }} direction="downstream" show="path" />);
    expect(screen.queryByRole("region", { name: "orders_raw, Source" })).toBeNull();
    expect(within(screen.getByRole("region", { name: "orders_clean, Table" })).getAllByRole("button")).toHaveLength(1);
    expect(container.querySelectorAll("path")).toHaveLength(2);
    expect(container.querySelector("path")!.getAttribute("data-how")).toBe("condition");
  });

  it("leaves the choice to the host when it is given onSelect", () => {
    const onSelect = vi.fn();
    render(<ColumnLineage tables={tables} edges={edges} onSelect={onSelect} />);
    fireEvent.click(column("daily_sales", "orders"));
    expect(onSelect).toHaveBeenCalledWith({ table: "daily", column: "orders" });
    expect(column("daily_sales", "orders").getAttribute("aria-pressed")).toBe("false");
  });

  it("moves between columns with the arrow keys, and offers a table's name when it can be opened", () => {
    const onOpenTable = vi.fn();
    render(<ColumnLineage tables={tables} edges={edges} onOpenTable={onOpenTable} />);
    column("orders_raw", "price").focus();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(column("orders_raw", "quantity"));
    fireEvent.click(screen.getByRole("button", { name: "orders_clean" }));
    expect(onOpenTable).toHaveBeenCalledWith(tables[1]);
  });

  it("refuses a lineage whose edges name what is not there, and says when there is none", () => {
    const { unmount } = render(<ColumnLineage tables={tables} edges={[edge("raw.cost", "clean.revenue")]} />);
    expect(screen.getByRole("alert").textContent).toContain("An edge names raw.cost, and raw has no such column.");
    unmount();
    render(<ColumnLineage tables={tables} edges={[]} />);
    expect(screen.getByText("No lineage is recorded here.")).toBeTruthy();
  });
});

describe("ColumnLineageView", () => {
  const how = { computed: ColumnDerivation.COMPUTED, aggregated: ColumnDerivation.AGGREGATED, condition: ColumnDerivation.CONDITION, copied: ColumnDerivation.COPIED, unknown: ColumnDerivation.UNSPECIFIED };
  const backend = memoryLineage({
    lineage: {
      retail: {
        tables: tables.map((t) => ({ id: t.id, name: t.name, kind: t.kind, columns: t.columns.map((c) => ({ name: c.name, nativeType: c.type ?? "" })) })),
        edges: edges.map((e) => ({ fromTable: e.fromTable, fromColumn: e.fromColumn, toTable: e.toTable, toColumn: e.toColumn, derivation: how[e.how ?? "unknown"], expression: e.expression ?? "" })),
      },
    },
  });

  it("reads one column's lineage from the backend and starts with it chosen", async () => {
    render(
      <LineageProvider lineage={backend}>
        <ColumnLineageView sourceId="retail" table="daily" column="revenue" direction="upstream" depth={1} />
      </LineageProvider>,
    );
    expect(screen.getByText("Reading the lineage…")).toBeTruthy();
    expect(await screen.findByText(/^daily_sales.revenue is summarised from orders_clean.revenue/)).toBeTruthy();
    expect(screen.queryByRole("region", { name: "orders_raw, Source" })).toBeNull();
    expect(screen.getByText(/The lineage goes further than is shown/)).toBeTruthy();
    expect(column("daily_sales", "revenue").getAttribute("aria-pressed")).toBe("true");
  });

  it("says when nothing is recorded, and when the backend fails", async () => {
    const { unmount } = render(<ColumnLineageView sourceId="retail" table="missing" lineage={backend} />);
    expect(await screen.findByText("No lineage is recorded for missing.")).toBeTruthy();
    unmount();
    render(<ColumnLineageView sourceId="retail" table="daily" lineage={{ getColumnLineage: () => Promise.reject(new Error("permission denied for lineage")) }} />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("The lineage could not be read.");
    expect(alert.getAttribute("data-error")).toBe("permission denied for lineage");
  });
});
