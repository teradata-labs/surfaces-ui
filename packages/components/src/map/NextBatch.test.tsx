// @vitest-environment jsdom
import { memoryDataSource } from "@surfaces-ui/data";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SmallMultiples, panelFilters } from "../chart/SmallMultiples.js";
import { DateRangePicker, dateRangeFilters, dateRangeProblem, dateRangeText } from "../controls/DateRangePicker.js";
import { ExportButton } from "../result/ExportButton.js";
import { TreeTable, type TreeRow, flattenTree } from "../table/TreeTable.js";
import { GeoMap, type MapShapes, buildMapOption, matchRegions, shapeNames } from "./GeoMap.js";

afterEach(cleanup);

// jsdom has no canvas: the drawing is left out, and what is tested is everything around it.
vi.mock("echarts/core", async (original) => ({
  ...(await original<typeof import("echarts/core")>()),
  init: () => ({ setOption() {}, on() {}, resize() {}, dispose() {}, dispatchAction() {}, getWidth: () => 0, getModel: () => undefined, getOption: () => ({}) }),
}));

const orders = [
  { id: 1, region: "North", month: "Jan", amount: 10 },
  { id: 2, region: "North", month: "Feb", amount: 20 },
  { id: 3, region: "South", month: "Jan", amount: 100 },
  { id: 4, region: "South", month: "Feb", amount: 200 },
  { id: 5, region: "Atlantis", month: "Jan", amount: 5 },
];
const dataSource = memoryDataSource({ tables: { orders } });
const square = (x: number) => ({ type: "Polygon", coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 1], [x, 0]]] });
const shapes: MapShapes = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", properties: { name: "North" }, geometry: square(0) },
    { type: "Feature", properties: { name: "South" }, geometry: square(1) },
    { type: "Feature", properties: { name: "East" }, geometry: square(2) },
  ],
};

describe("SmallMultiples", () => {
  it("gives each panel the page's filters and its own value", () => {
    expect(panelFilters(undefined, "region", "North")).toHaveLength(1);
    expect(panelFilters(panelFilters(undefined, "month", "Jan"), "region", "North")).toHaveLength(2);
  });

  it("draws a titled panel for each value, largest first, and says the scale is shared", async () => {
    render(<SmallMultiples dataSource={dataSource} sourceId="memory" sql="SELECT * FROM orders" by="region" x="month" y={{ column: "amount", aggregate: "sum" }} />);
    const headings = await screen.findAllByRole("heading", { level: 4 });
    expect(headings.map((h) => h.textContent)).toEqual(["South", "North", "Atlantis"]);
    expect(screen.getByText(/shares one scale/)).toBeTruthy();
  });

  it("keeps the largest panels and says there were more", async () => {
    render(<SmallMultiples dataSource={dataSource} sourceId="memory" sql="SELECT * FROM orders" by="region" x="month" y={{ column: "amount", aggregate: "sum" }} maxPanels={2} sharedScale={false} />);
    await waitFor(() => expect(screen.getAllByRole("heading", { level: 4 })).toHaveLength(2));
    expect(screen.getByText(/own scale.*2 largest values of region/)).toBeTruthy();
  });
});

describe("GeoMap", () => {
  it("matches rows to shapes by name and keeps what did not match", () => {
    expect(shapeNames(shapes)).toEqual(["North", "South", "East"]);
    const found = matchRegions([{ name: " north ", value: 1 }, { name: "Atlantis", value: 2 }], shapeNames(shapes));
    expect(found.matched).toEqual([{ name: "North", value: 1 }]);
    expect(found.unmatched.map((row) => row.name)).toEqual(["Atlantis"]);
    expect(found.empty).toEqual(["South", "East"]);
  });

  it("shades from zero", () => {
    const option = buildMapOption({ map: "m", rows: [{ name: "North", value: 30 }, { name: "South", value: 300 }], label: "Sales" }) as { visualMap: { min: number; max: number }; series: { roam: boolean }[] };
    expect(option.visualMap).toMatchObject({ min: 0, max: 300 });
    expect(option.series[0]!.roam).toBe(false);
  });

  it("gives every value in a table, names what has no shape, and tells the host which place was pressed", async () => {
    const onRegionClick = vi.fn();
    render(<GeoMap dataSource={dataSource} sourceId="memory" sql="SELECT * FROM orders" shapes={shapes} region="region" value={{ column: "amount", aggregate: "sum", label: "Sales" }} onRegionClick={onRegionClick} />);
    const table = await screen.findByRole("table", { hidden: true });
    expect(within(table).getAllByRole("row", { hidden: true }).map((row) => row.textContent)).toEqual(["regionSales", "South300", "North30"]);
    expect(screen.getByText("Not on this map, so not drawn: Atlantis.")).toBeTruthy();
    expect(screen.getByText("Shapes with no value: 1.")).toBeTruthy();
    fireEvent.click(within(table).getByRole("button", { name: "South", hidden: true }));
    expect(onRegionClick).toHaveBeenCalledWith({ name: "South", value: 300 });
  });
});

describe("DateRangePicker", () => {
  it("keeps a preset relative and includes the whole last day of fixed days", () => {
    expect(dateRangeFilters("day", { preset: "30d" })).toEqual([{ column: "day", op: "since", values: ["30d"] }]);
    expect(dateRangeFilters("day", { from: "2026-11-01", to: "2026-11-30" })).toEqual([
      { column: "day", op: "gte", values: ["2026-11-01"] },
      { column: "day", op: "lt", values: ["2026-12-01"] },
    ]);
    expect(dateRangeFilters("day", undefined)).toEqual([]);
    expect(dateRangeFilters("day", { from: "2026-12-02", to: "2026-12-01" })).toEqual([]);
  });

  it("says what is wrong with a range and writes one in words", () => {
    expect(dateRangeProblem({ from: "2026-12-02", to: "2026-12-01" })).toBe("dates.backwards");
    expect(dateRangeProblem({ from: "12/02" })).toBe("dates.badDate");
    expect(dateRangeText({ preset: "7d" })).toBe("Last 7 days");
    expect(dateRangeText(undefined)).toBe("All time");
    expect(dateRangeText({ from: "2026-11-01" })).toMatch(/^From .*2026/);
  });

  it("chooses a preset, fixed days, and refuses days in the wrong order", () => {
    const onChange = vi.fn();
    render(<DateRangePicker label="Order date" value={{ preset: "30d" }} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /Order date.*Last 30 days/ }));
    fireEvent.click(screen.getByRole("radio", { name: "Last 7 days" }));
    expect(onChange).toHaveBeenLastCalledWith({ preset: "7d" });
    fireEvent.click(screen.getByRole("button", { name: /Order date/ }));
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-10" } });
    expect(onChange).toHaveBeenLastCalledWith({ from: "2026-11-10", to: undefined });
    onChange.mockClear();
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-01" } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("The first day is after the last.");
  });
});

describe("ExportButton", () => {
  it("saves the whole filtered result as CSV and says how many rows", async () => {
    const saved: Blob[] = [];
    URL.createObjectURL = vi.fn((blob: Blob) => (saved.push(blob), "blob:x"));
    URL.revokeObjectURL = vi.fn();
    const onExported = vi.fn();
    render(<ExportButton dataSource={dataSource} sourceId="memory" sql="SELECT * FROM orders" columns={["region", "amount"]} sorts={[{ column: "amount", desc: true }]} name="orders" onExported={onExported} />);
    fireEvent.click(screen.getByRole("button", { name: "Download CSV" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Saved 5 rows."));
    expect(onExported).toHaveBeenCalledWith({ rows: 5, truncated: false, filename: "orders.csv" });
    expect((await saved[0]!.text()).split("\r\n").slice(0, 2)).toEqual(["region,amount", "South,200"]);
  });
});

describe("TreeTable", () => {
  const rows: TreeRow[] = [
    { id: "assets", cells: { name: "Assets", total: "900" }, children: [{ id: "cash", cells: { name: "Cash", total: "400" } }, { id: "stock", cells: { name: "Stock", total: "500" }, hasChildren: true }] },
    { id: "debts", cells: { name: "Debts", total: "300" } },
  ];
  const columns = [{ id: "name", label: "Account" }, { id: "total", label: "Total", align: "end" as const }];

  it("lists only the rows beneath open ones, with each row's level", () => {
    expect(flattenTree(rows, new Set()).map((item) => item.row.id)).toEqual(["assets", "debts"]);
    expect(flattenTree(rows, new Set(["assets"])).map((item) => [item.row.id, item.level])).toEqual([["assets", 1], ["cash", 2], ["stock", 2], ["debts", 1]]);
  });

  it("opens and closes with the arrow keys, steps to the parent, and asks for rows it does not have", async () => {
    const onLoadChildren = vi.fn(() => Promise.reject(new Error("offline")));
    render(<TreeTable label="Accounts" columns={columns} rows={rows} onLoadChildren={onLoadChildren} />);
    const grid = screen.getByRole("treegrid", { name: "Accounts" });
    const row = (name: string) => within(grid).getByRole("row", { name: new RegExp(name) });
    expect(row("Assets").getAttribute("aria-expanded")).toBe("false");
    expect(row("Assets").tabIndex).toBe(0);
    fireEvent.keyDown(row("Assets"), { key: "ArrowRight" });
    expect(row("Assets").getAttribute("aria-expanded")).toBe("true");
    expect(row("Cash").getAttribute("aria-level")).toBe("2");
    expect(row("Cash").getAttribute("aria-expanded")).toBeNull();
    fireEvent.keyDown(row("Assets"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(row("Cash"));
    fireEvent.keyDown(row("Cash"), { key: "ArrowLeft" });
    expect(document.activeElement).toBe(row("Assets"));
    fireEvent.click(within(row("Stock")).getByRole("button", { name: "Open Stock" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Could not load: offline");
    expect(onLoadChildren).toHaveBeenCalledWith(expect.objectContaining({ id: "stock" }));
    fireEvent.keyDown(row("Assets"), { key: "ArrowLeft" });
    expect(within(grid).queryByRole("row", { name: /Cash/ })).toBeNull();
  });
});
