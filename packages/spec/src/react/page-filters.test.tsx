// @vitest-environment jsdom
import { DataSourceProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { type PageDocument, pageSurface, validatePage } from "@surfaces-ui/document";
import { SurfaceView, analyticsRenderers } from "./index.js";

afterEach(cleanup);

const dataSource = memoryDataSource({
  tables: {
    orders: [
      { region: "EU", status: "open", amount: 5 },
      { region: "NA", status: "open", amount: 7 },
      { region: "EU", status: "closed", amount: 9 },
    ],
    totals: [{ amount: 21 }],
  },
});
const shared = { "@path": "/filters" };
const page = (filters: unknown[]): PageDocument => ({
  id: "filtered",
  title: "Filtered",
  catalogId: analyticsCatalog.id,
  components: [
    { id: "root", component: "Column", children: ["bar", "table"] },
    { id: "bar", component: "FilterBar", sourceId: "memory", sql: "SELECT * FROM orders", filters: shared, columns: ["region", "status"], action: { event: { name: "filtered" } } },
    { id: "table", component: "DataGrid", sourceId: "memory", sql: "SELECT * FROM orders", filters: shared, height: 300 },
  ],
  data: { filters },
});
const cells = () => screen.getAllByRole("gridcell").map((c) => c.textContent);

describe("what a person does is told as context", () => {
  it("sends a note per action with the component it happened in, and starts no turn", async () => {
    const onAction = vi.fn();
    const onContext = vi.fn();
    const quiet = { ...page([{ column: "region", op: "eq", values: ["EU"] }]) };
    // No action on the bar: nothing is sent to the agent, and the note is the only word of what happened.
    quiet.components = quiet.components.map((c) => (c.id === "bar" ? { ...c, action: undefined } : c)).map(({ action, ...rest }) => (action === undefined ? rest : { ...rest, action })) as typeof quiet.components;
    render(
      <DataSourceProvider dataSource={dataSource}>
        <SurfaceView surface={pageSurface(quiet)} catalog={analyticsCatalog} renderers={analyticsRenderers} onAction={onAction} onContext={onContext} />
      </DataSourceProvider>,
    );
    await waitFor(() => expect(cells()).toHaveLength(6));
    fireEvent.click(screen.getByRole("button", { name: "Remove filter Region is EU" }));
    expect(onContext).toHaveBeenLastCalledWith("bar", { kind: "filter.changed", summary: "Cleared every filter.", subject: { filters: [] } });
    fireEvent.change(screen.getByLabelText("Column"), { target: { value: "status" } });
    fireEvent.change(screen.getByLabelText("Value"), { target: { value: "closed" } });
    fireEvent.click(screen.getByRole("button", { name: "Filter", exact: true }));
    fireEvent.click(screen.getByRole("button", { name: "Add filter" }));
    expect(onContext).toHaveBeenLastCalledWith("bar", expect.objectContaining({ kind: "filter.changed", summary: "Filters are now: status contains closed." }));
    expect(onAction).not.toHaveBeenCalled();
  });
});

describe("page-wide filters", () => {
  it("are valid as a list or as a path, with relative ranges, and refused otherwise", () => {
    expect(validatePage(page([]), analyticsCatalog)).toEqual([]);
    const chart = { id: "c", component: "Chart", sourceId: "memory", sql: "SELECT * FROM orders", type: "bar", x: "region", y: [{ column: "amount", aggregate: "sum" }] };
    expect(analyticsCatalog.validateComponent({ ...chart, filters: shared, select: shared })).toEqual([]);
    expect(analyticsCatalog.validateComponent({ ...chart, filters: [{ column: "ordered_at", op: "since", values: ["30d"] }] })).toEqual([]);
    expect(analyticsCatalog.validateComponent({ ...chart, filters: { somewhere: "/filters" } })).not.toEqual([]);
    expect(analyticsCatalog.validateComponent({ ...chart, select: "/filters" })).not.toEqual([]);
    // A filter bar must say where it keeps its list.
    expect(analyticsCatalog.validateComponent({ id: "bar", component: "FilterBar", sourceId: "memory", sql: "SELECT * FROM orders" })).not.toEqual([]);
  });

  it("start from the page's data, and every view bound to the path follows the bar", async () => {
    const onAction = vi.fn();
    render(
      <DataSourceProvider dataSource={dataSource}>
        <SurfaceView surface={pageSurface(page([{ column: "region", op: "eq", values: ["EU"] }]))} catalog={analyticsCatalog} renderers={analyticsRenderers} onAction={onAction} />
      </DataSourceProvider>,
    );
    await waitFor(() => expect(cells()).toEqual(["EU", "open", "5", "EU", "closed", "9"]));
    expect(screen.getByText("Region is EU")).toBeTruthy();
    // Only the columns the page offers can be filtered.
    await waitFor(() => expect(Array.from(screen.getByLabelText("Column").querySelectorAll("option")).map((o) => o.textContent)).toEqual(["Region", "Status"]));

    // Taking the chip off clears the filter for the grid too, and tells the agent the whole list.
    fireEvent.click(screen.getByRole("button", { name: "Remove filter Region is EU" }));
    await waitFor(() => expect(cells()).toHaveLength(9));
    expect(onAction).toHaveBeenLastCalledWith(expect.objectContaining({ name: "filtered", context: { filters: [] } }));

    // Adding one in the bar filters the grid.
    fireEvent.change(screen.getByLabelText("Column"), { target: { value: "status" } });
    fireEvent.change(screen.getByLabelText("Value"), { target: { value: "closed" } });
    fireEvent.click(screen.getByRole("button", { name: "Filter", exact: true }));
    fireEvent.click(screen.getByRole("button", { name: "Add filter" }));
    await waitFor(() => expect(cells()).toEqual(["EU", "closed", "9"]));
    expect(onAction).toHaveBeenLastCalledWith(expect.objectContaining({ context: { filters: [{ column: "status", op: "contains", values: ["closed"] }] } }));
  });

  it("shows a relative range as words and keeps it relative in the page's data", async () => {
    render(
      <DataSourceProvider dataSource={dataSource}>
        <SurfaceView
          surface={pageSurface({ ...page([{ column: "ordered_at", op: "since", values: ["30d"] }]), components: page([]).components.filter((c) => c.id !== "table").map((c) => (c.id === "root" ? { ...c, children: ["bar"] } : c)) })}
          catalog={analyticsCatalog}
          renderers={analyticsRenderers}
        />
      </DataSourceProvider>,
    );
    expect(screen.getByText("Ordered at: last 30 days")).toBeTruthy();
    expect(screen.queryByText(/2026-/)).toBeNull();
  });
});

describe("names read as words", () => {
  const options = () => Array.from(screen.getByLabelText("Column").querySelectorAll("option")).map((o) => [(o as HTMLOptionElement).value, o.textContent]);

  it("accept `labels` on the bar, and refuse them in the wrong shape", () => {
    const bar = { id: "bar", component: "FilterBar", sourceId: "memory", sql: "SELECT * FROM orders", filters: shared };
    expect(analyticsCatalog.validateComponent({ ...bar, labels: { region: "Sales region" } })).toEqual([]);
    expect(analyticsCatalog.validateComponent({ ...bar, labels: ["Sales region"] })).not.toEqual([]);
    expect(analyticsCatalog.validateComponent({ ...bar, labels: { region: 5 } })).not.toEqual([]);
  });

  it("reach the builder: the options, the chips and the remove buttons use them, and the filters keep the column names", async () => {
    const onAction = vi.fn();
    const labelled = page([{ column: "region", op: "eq", values: ["EU"] }]);
    labelled.components = labelled.components.map((c) => (c.id === "bar" ? { ...c, labels: { region: "Sales region" } } : c));
    render(
      <DataSourceProvider dataSource={dataSource}>
        <SurfaceView surface={pageSurface(labelled)} catalog={analyticsCatalog} renderers={analyticsRenderers} onAction={onAction} />
      </DataSourceProvider>,
    );
    await waitFor(() => expect(options()).toEqual([["region", "Sales region"], ["status", "Status"]]));
    expect(screen.getByText("Sales region is EU")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove filter Sales region is EU" }));
    await waitFor(() => expect(onAction).toHaveBeenLastCalledWith(expect.objectContaining({ context: { filters: [] } })));
  });

  it("say a filter left out for a missing column in words, under the view", async () => {
    const lacking = page([{ column: "month_start", op: "eq", values: ["2026-01-01"] }]);
    lacking.components = lacking.components.map((c) => (c.id === "table" ? { ...c, sql: "SELECT * FROM totals" } : c));
    render(
      <DataSourceProvider dataSource={dataSource}>
        <SurfaceView surface={pageSurface(lacking)} catalog={analyticsCatalog} renderers={analyticsRenderers} />
      </DataSourceProvider>,
    );
    await waitFor(() => expect(screen.getByRole("note").textContent).toBe("Not filtered by Month start: these rows have no such column."));
  });
});

describe("FilterSearch and FilterSelect", () => {
  const find = { id: "find", component: "FilterSearch", label: "Search by region", column: "region", filters: shared, placeholder: "Region contains…", action: { event: { name: "searched" } } };
  const tier = { id: "tier", component: "FilterSelect", label: "Status", column: "status", filters: shared, options: ["open", "closed"], action: { event: { name: "chose" } } };
  const withControls = (filters: unknown[]): PageDocument => {
    const base = page(filters);
    return { ...base, components: base.components.map((c) => (c.id === "root" ? { ...c, children: ["find", "tier", "table"] } : c)).filter((c) => c.id !== "bar").concat([find, tier] as never) };
  };

  it("are valid beside a bar, and refused with a way to put it right when they go nowhere", () => {
    expect(validatePage(withControls([]), analyticsCatalog)).toEqual([]);
    expect(analyticsCatalog.validateComponent({ ...find, filters: undefined })).not.toEqual([]);
    const lost = analyticsCatalog.validateComponent({ id: "t", component: "FilterSelect", label: "Tier", column: "tier", options: ["a"] });
    expect(lost).toHaveLength(1);
    expect(lost[0]!.message).toMatch(/Give `filters`.*`value`/);
    expect(analyticsCatalog.validateComponent({ id: "t", component: "FilterSelect", label: "Tier", column: "tier", value: { "@path": "/tier" } })[0]!.message).toMatch(/`options` \(or `values`\), or `sourceId` and `sql`/);
    expect(analyticsCatalog.validateComponent({ id: "t", component: "FilterSelect", label: "Tier", column: "tier", filters: shared, sql: "SELECT 1" })[0]!.message).toMatch(/`sourceId` and `sql` together/);
    expect(analyticsCatalog.validateComponent({ id: "t", component: "FilterSelect", label: "Tier", column: "tier", filters: shared, options: ["a"], display: "tabs" })).not.toEqual([]);
    expect(analyticsCatalog.validateComponent({ id: "t", component: "FilterSelect", label: "Tier", column: "tier", filters: shared, options: [] })).not.toEqual([]);
  });

  it("filter the grid bound to the same path, keep each other's filters and tell the agent", async () => {
    const onAction = vi.fn();
    render(
      <DataSourceProvider dataSource={dataSource}>
        <SurfaceView surface={pageSurface(withControls([]))} catalog={analyticsCatalog} renderers={analyticsRenderers} onAction={onAction} />
      </DataSourceProvider>,
    );
    await waitFor(() => expect(cells()).toHaveLength(9));
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "open" } });
    await waitFor(() => expect(cells()).toEqual(["EU", "open", "5", "NA", "open", "7"]));
    expect(onAction).toHaveBeenLastCalledWith(expect.objectContaining({ name: "chose", context: { filters: [{ column: "status", op: "eq", values: ["open"] }], value: "open" } }));

    // The search adds its own filter and keeps the choice; it ignores case.
    fireEvent.change(screen.getByRole("searchbox", { name: "Search by region" }), { target: { value: "na" } });
    await waitFor(() => expect(cells()).toEqual(["NA", "open", "7"]));
    expect(onAction).toHaveBeenLastCalledWith(expect.objectContaining({ name: "searched", context: { filters: [{ column: "status", op: "eq", values: ["open"] }, { column: "region", op: "contains", values: ["na"] }] } }));

    // All takes the choice off and leaves the search; the clear button takes the search off.
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "" } });
    await waitFor(() => expect(cells()).toEqual(["NA", "open", "7"]));
    fireEvent.click(screen.getByRole("button", { name: "Clear Search by region" }));
    await waitFor(() => expect(cells()).toHaveLength(9));
  });
});
