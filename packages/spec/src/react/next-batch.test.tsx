// @vitest-environment jsdom
import { DataSourceProvider, MapShapesProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { type PageDocument, pageSurface, validatePage } from "@surfaces-ui/document";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { SurfaceView, analyticsRenderers } from "./index.js";
import { nestRows } from "./more.js";

// jsdom has no canvas: the charts draw onto a stand-in that takes every call, and what is tested is everything around them.
const ink: Record<string | symbol, unknown> = {};
HTMLCanvasElement.prototype.getContext = (() =>
  new Proxy(ink, {
    get: (target, key) => (key in target ? target[key] : () => ({ width: 0, addColorStop() {} })),
    set: (target, key, value) => ((target[key] = value), true),
  })) as never;

afterEach(cleanup);

const dataSource = memoryDataSource({
  tables: {
    orders: [
      { region: "North", status: "open", amount: 5, ordered_at: new Date(Date.UTC(2026, 10, 3)) },
      { region: "South", status: "open", amount: 7, ordered_at: new Date(Date.UTC(2026, 10, 20)) },
      { region: "Mars", status: "closed", amount: 9, ordered_at: new Date(Date.UTC(2026, 9, 1)) },
    ],
  },
});
const sql = "SELECT * FROM orders";
const page = (components: Record<string, unknown>[], data: Record<string, unknown> = {}): PageDocument => ({ id: "p", title: "P", catalogId: analyticsCatalog.id, components: components as never, data });
const draw = (given: PageDocument, handlers: { onAction?: (a: unknown) => void; onContext?: (id: string, note: unknown) => void } = {}) => {
  expect(validatePage(given, analyticsCatalog)).toEqual([]);
  return render(
    <DataSourceProvider dataSource={dataSource}>
      <SurfaceView surface={pageSurface(given)} catalog={analyticsCatalog} renderers={analyticsRenderers} {...(handlers as object)} />
    </DataSourceProvider>,
  );
};

describe("DateRangePicker in the catalog", () => {
  const dated = (filters: unknown[]) =>
    page(
      [
        { id: "root", component: "Column", children: ["dates"] },
        { id: "dates", component: "DateRangePicker", label: "Order date", column: "ordered_at", filters: { "@path": "/filters" }, action: { event: { name: "dated" } } },
      ],
      { filters },
    );

  it("reads its range from the page's filters, and writes a new one beside the filters it does not own", async () => {
    const onAction = vi.fn();
    const onContext = vi.fn();
    draw(dated([{ column: "status", op: "eq", values: ["open"] }, { column: "ordered_at", op: "gte", values: ["2026-11-01"] }, { column: "ordered_at", op: "lt", values: ["2026-11-11"] }]), { onAction, onContext });
    // The filter list's exclusive end is shown as the last whole day.
    const button = screen.getByRole("button", { name: /Order date.*Nov 1, 2026 – Nov 10, 2026/ });
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("radio", { name: "Last 90 days" }));
    const next = [{ column: "status", op: "eq", values: ["open"] }, { column: "ordered_at", op: "since", values: ["90d"] }];
    expect(onAction).toHaveBeenLastCalledWith(expect.objectContaining({ name: "dated", context: expect.objectContaining({ filters: next }) }));
    expect(onContext).toHaveBeenLastCalledWith("dates", expect.objectContaining({ kind: "filter.changed", summary: "Set Order date to Last 90 days" }));
    expect(screen.getByRole("button", { name: /Order date.*Last 90 days/ })).toBeTruthy();
  });

  it("must say which column and where the list is kept", () => {
    expect(analyticsCatalog.validateComponent({ id: "d", component: "DateRangePicker", label: "When", filters: { "@path": "/filters" } })).not.toEqual([]);
    expect(analyticsCatalog.validateComponent({ id: "d", component: "DateRangePicker", label: "When", column: "at" })).not.toEqual([]);
    expect(analyticsCatalog.validateComponent({ id: "d", component: "DateRangePicker", label: "When", column: "at", filters: { "@path": "/filters" }, min: "last week" })).not.toEqual([]);
  });
});

describe("TreeTable in the catalog", () => {
  it("nests rows by the parent each names, and leaves a row with a missing or circular parent at the top", () => {
    expect(nestRows([{ id: "a", cells: {} }, { id: "b", parent: "a", cells: {} }, { id: "c", parent: "b", cells: {} }, { id: "d", parent: "gone", cells: {} }])).toEqual([
      { id: "a", cells: {}, children: [{ id: "b", cells: {}, children: [{ id: "c", cells: {} }] }] },
      { id: "d", cells: {} },
    ]);
    expect(nestRows([{ id: "x", parent: "y", cells: {} }, { id: "y", parent: "x", cells: {} }]).map((row) => row.id)).toEqual(["x", "y"]);
  });

  it("draws the rows open as asked and sends the row a person chooses", () => {
    const onAction = vi.fn();
    draw(page([{ ...analyticsCatalog.components.TreeTable!.example, id: "root", action: { event: { name: "open_account" } } }]), { onAction });
    const grid = screen.getByRole("treegrid", { name: "Costs by account" });
    expect(within(grid).getByRole("row", { name: /Hosting/ }).getAttribute("aria-level")).toBe("2");
    fireEvent.click(within(grid).getByRole("button", { name: "Hosting" }));
    expect(onAction).toHaveBeenLastCalledWith(expect.objectContaining({ name: "open_account", context: expect.objectContaining({ id: "hosting" }) }));
  });
});

describe("the query components added with them", () => {
  it("draws a panel for each value, an export button, and a map only when the host offers the one named", async () => {
    const shapes = { type: "FeatureCollection" as const, features: ["North", "South", "West"].map((name, i) => ({ type: "Feature" as const, properties: { name }, geometry: { type: "Polygon" as const, coordinates: [[[i, 0], [i + 1, 0], [i + 1, 1], [i, 1], [i, 0]]] } })) };
    const given = page([
      { id: "root", component: "Column", children: ["panels", "save", "map"] },
      { id: "panels", component: "SmallMultiples", sourceId: "memory", sql, by: "region", x: "status", type: "scatter", y: { column: "amount", aggregate: "sum", label: "Sales" } },
      { id: "save", component: "ExportButton", sourceId: "memory", sql, name: "orders", label: "Save the orders" },
      { id: "map", component: "GeoMap", sourceId: "memory", sql, map: "territories", region: "region", value: { column: "amount", aggregate: "sum", label: "Sales" } },
    ]);
    const { unmount } = draw(given);
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", 'There is no map called "territories" here, so nothing can be drawn.');
    expect(screen.getByRole("button", { name: "Save the orders" })).toBeTruthy();
    await waitFor(() => expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual(expect.arrayContaining(["Mars", "South", "North"])));
    unmount();
    render(
      <DataSourceProvider dataSource={dataSource}>
        <MapShapesProvider maps={{ territories: { shapes } }}>
          <SurfaceView surface={pageSurface(given)} catalog={analyticsCatalog} renderers={analyticsRenderers} />
        </MapShapesProvider>
      </DataSourceProvider>,
    );
    // A place the map does not have is named, and a shape with no rows is counted.
    expect(await screen.findByText("Not on this map, so not drawn: Mars.")).toBeTruthy();
    expect(screen.getByText("Shapes with no value: 1.")).toBeTruthy();
  });
});
