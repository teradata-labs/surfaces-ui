// @vitest-environment jsdom
import { memoryDataSource } from "@surfaces-ui/data";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SmallMultiples, panelFilters } from "../chart/SmallMultiples.js";
import { Calendar, addDays, addMonths, isDay, monthWeeks, pickDay } from "../controls/Calendar.js";
import { DateRangePicker, dateRangeFilters, dateRangeProblem, dateRangeText } from "../controls/DateRangePicker.js";
import { ExportButton } from "../result/ExportButton.js";
import { TreeTable, type TreeRow, flattenTree, treeWindow } from "../table/TreeTable.js";
import { GeoMap, type MapShapes, buildMapOption, mapBox, matchRegions, shapesAspect, shapeNames } from "./GeoMap.js";

afterEach(cleanup);

// jsdom has no canvas: the drawing is left out, and what is tested is everything around it.
vi.mock("echarts/core", async (original) => ({
  ...(await original<typeof import("echarts/core")>()),
  init: () => ({ setOption() {}, on() {}, resize() {}, dispose() {}, dispatchAction() {}, getWidth: () => 0, getHeight: () => 0, getModel: () => undefined, getOption: () => ({}) }),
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
  it("fits the map to the box it has: bound by width in a narrow one and by height in a wide one", () => {
    const wide = { type: "FeatureCollection" as const, features: [{ type: "Feature" as const, properties: { name: "A" }, geometry: { type: "Polygon" as const, coordinates: [[[0, 0], [200, 0], [200, 100], [0, 100], [0, 0]]] } }] };
    expect(shapesAspect(wide, true)).toBe(2);
    // Longitude and latitude are squeezed as the series squeezes them.
    expect(shapesAspect(wide)).toBe(1.5);
    expect(mapBox(416, 464, 2)).toEqual({ left: "center", top: 108, width: 400 });
    expect(mapBox(1016, 264, 2)).toEqual({ left: "center", top: 8, height: 200 });
  });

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
    // ECharts' own text would replace the name the component writes.
    expect((option as unknown as { aria: { enabled: boolean } }).aria.enabled).toBe(false);
  });

  it("names its picture by the title and the highest and lowest places", async () => {
    render(<GeoMap dataSource={dataSource} sourceId="memory" sql="SELECT * FROM orders" shapes={shapes} region="region" value={{ column: "amount", aggregate: "sum", label: "Sales" }} />);
    await screen.findByRole("table", { hidden: true });
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("Sales by region. 2 regions shaded by Sales. Highest: South 300. Lowest: North 30.");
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

  it("chooses a preset, and under Custom takes days typed or pressed on the calendar, refusing days in the wrong order", () => {
    const onChange = vi.fn();
    const { rerender } = render(<DateRangePicker label="Order date" value={{ preset: "30d" }} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /Order date.*Last 30 days/ }));
    fireEvent.click(screen.getByRole("radio", { name: "Last 7 days" }));
    expect(onChange).toHaveBeenLastCalledWith({ preset: "7d" });
    fireEvent.click(screen.getByRole("button", { name: /Order date/ }));
    // No calendar until Custom is chosen, and choosing it changes nothing yet.
    expect(screen.queryByRole("table")).toBeNull();
    onChange.mockClear();
    fireEvent.click(screen.getByRole("radio", { name: "Custom" }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-10" } });
    expect(onChange).toHaveBeenLastCalledWith({ from: "2026-11-10", to: undefined });
    rerender(<DateRangePicker label="Order date" value={{ from: "2026-11-10" }} onChange={onChange} />);
    // The calendar shows that month; a press on a later day ends the range.
    expect(screen.getByRole("table", { name: "Order date, November 2026" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /November 20, 2026/ }));
    expect(onChange).toHaveBeenLastCalledWith({ from: "2026-11-10", to: "2026-11-20" });
    rerender(<DateRangePicker label="Order date" value={{ from: "2026-11-10", to: "2026-11-20" }} onChange={onChange} />);
    expect(screen.getByRole("button", { name: /November 10, 2026, first day of the range/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /November 15, 2026, in the range/ })).toBeTruthy();
    onChange.mockClear();
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-01" } });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("The first day is after the last.");
  });
});

describe("Calendar", () => {
  it("lays a month out in weeks and works out the days around one", () => {
    expect(monthWeeks("2026-11-15", 0)[0]).toEqual(["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-07"]);
    expect(monthWeeks("2026-11-15", 1)[0]).toEqual([undefined, undefined, undefined, undefined, undefined, undefined, "2026-11-01"]);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(isDay("2026-02-30")).toBe(false);
  });

  it("makes a range of two presses whichever comes first, and starts again after", () => {
    expect(pickDay({}, "2026-11-10")).toEqual({ from: "2026-11-10" });
    expect(pickDay({ from: "2026-11-10" }, "2026-11-03")).toEqual({ from: "2026-11-03", to: "2026-11-10" });
    expect(pickDay({ from: "2026-11-03", to: "2026-11-10" }, "2026-11-20")).toEqual({ from: "2026-11-20" });
  });

  it("moves by day, week and month from the keyboard with one day in the tab order, and keeps to its limits", async () => {
    const onChange = vi.fn();
    render(<Calendar label="Day" single value={{ from: "2026-11-10", to: "2026-11-10" }} min="2026-11-05" onChange={onChange} />);
    const day = (name: RegExp) => screen.getByRole("button", { name });
    expect(day(/November 10, 2026/).tabIndex).toBe(0);
    expect(day(/November 11, 2026/).tabIndex).toBe(-1);
    expect((day(/November 4, 2026/) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(day(/November 10, 2026/), { key: "ArrowDown" });
    expect(document.activeElement).toBe(day(/November 17, 2026/));
    fireEvent.keyDown(day(/November 17, 2026/), { key: "PageDown" });
    expect(screen.getByRole("table", { name: "Day, December 2026" })).toBeTruthy();
    // Back past the earliest day stops on it.
    fireEvent.keyDown(day(/December 17, 2026/), { key: "PageUp", shiftKey: true });
    expect(document.activeElement).toBe(day(/November 5, 2026/));
    fireEvent.click(day(/November 6, 2026/));
    expect(onChange).toHaveBeenCalledWith({ from: "2026-11-06", to: "2026-11-06" });
    expect((screen.getByRole("button", { name: "Previous month" }) as HTMLButtonElement).disabled).toBe(true);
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

  it("picks rows only when checkboxes are on: from the mark or Space, as aria-selected", () => {
    const onSelectedChange = vi.fn();
    const { unmount } = render(<TreeTable label="Accounts" columns={columns} rows={rows} />);
    expect(screen.getByRole("treegrid").hasAttribute("aria-multiselectable")).toBe(false);
    expect(document.querySelector(".sf-tree-check")).toBeNull();
    expect(screen.getAllByRole("row")[1]!.hasAttribute("aria-selected")).toBe(false);
    unmount();
    render(<TreeTable label="Accounts" columns={columns} rows={rows} checkboxes onSelectedChange={onSelectedChange} />);
    expect(screen.getByRole("treegrid").getAttribute("aria-multiselectable")).toBe("true");
    const debts = screen.getByText("Debts").closest("tr") as HTMLElement;
    expect(debts.getAttribute("aria-selected")).toBe("false");
    fireEvent.click(debts.querySelector(".sf-tree-check")!);
    expect(debts.getAttribute("aria-selected")).toBe("true");
    expect(onSelectedChange).toHaveBeenLastCalledWith(["debts"]);
    const assets = screen.getByText("Assets").closest("tr") as HTMLElement;
    fireEvent.keyDown(assets, { key: " " });
    expect(onSelectedChange).toHaveBeenLastCalledWith(["debts", "assets"]);
    fireEvent.keyDown(debts, { key: " " });
    expect(debts.getAttribute("aria-selected")).toBe("false");
  });

  it("lists only the rows beneath open ones, with each row's level", () => {
    expect(flattenTree(rows, new Set()).map((item) => item.row.id)).toEqual(["assets", "debts"]);
    expect(flattenTree(rows, new Set(["assets"])).map((item) => [item.row.id, item.level])).toEqual([["assets", 1], ["cash", 2], ["stock", 2], ["debts", 1]]);
  });

  it("draws only the rows in view of a long tree, and brings a row into view to focus it", () => {
    expect(treeWindow(10000, 0, 360, 36)).toEqual({ first: 0, last: 16 });
    expect(treeWindow(10000, 36000, 360, 36)).toEqual({ first: 994, last: 1016 });
    expect(treeWindow(5, 0, 360, 36)).toEqual({ first: 0, last: 5 });
    const many: TreeRow[] = [{ id: "all", cells: { name: "All", total: "" }, children: Array.from({ length: 5000 }, (_, i) => ({ id: `r${i}`, cells: { name: `Row ${i}`, total: String(i) } })) }];
    render(<TreeTable label="Many" columns={columns} rows={many} defaultExpanded={["all"]} height={396} />);
    const grid = screen.getByRole("treegrid", { name: "Many" });
    expect(grid.getAttribute("aria-rowcount")).toBe("5002");
    expect(within(grid).getAllByRole("row").length).toBeLessThan(40);
    expect(within(grid).queryByRole("row", { name: /Row 4999/ })).toBeNull();
    // End goes to the last row: the table scrolls to it, draws it and focuses it.
    const scroller = grid.parentElement!;
    Object.defineProperty(scroller, "clientHeight", { value: 396 });
    fireEvent.keyDown(within(grid).getByRole("row", { name: /^All/ }), { key: "End" });
    const lastRow = within(grid).getByRole("row", { name: /Row 4999/ });
    expect(document.activeElement).toBe(lastRow);
    expect(lastRow.getAttribute("aria-rowindex")).toBe("5002");
    expect(within(grid).queryByRole("row", { name: /^All/ })).toBeNull();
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
