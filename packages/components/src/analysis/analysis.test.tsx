// @vitest-environment jsdom
import { filtersFromSpec, memoryDataSource } from "@surfaces-ui/data";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CohortGrid, cohortAverage, cohortRows, cohortShare } from "./CohortGrid.js";
import { MetricTree, placeNodes, treeQueries } from "./MetricTree.js";

afterEach(cleanup);

// Three signup months; each row is one customer active in one month after signing up.
const activity = [
  ...[1, 2, 3, 4].map((customer) => ({ signup: "2026-01", month_number: 0, customer })),
  ...[1, 2].map((customer) => ({ signup: "2026-01", month_number: 1, customer })),
  { signup: "2026-01", month_number: 2, customer: 1 },
  ...[5, 6].map((customer) => ({ signup: "2026-02", month_number: 0, customer })),
  { signup: "2026-02", month_number: 1, customer: 5 },
  // The same customer twice in one month counts once.
  { signup: "2026-02", month_number: 1, customer: 5 },
  ...[7, 8, 9, 10].map((customer) => ({ signup: "2026-03", month_number: 0, customer })),
];

describe("laying out a cohort grid", () => {
  const rows = [
    { cohort: "a", period: 0, value: 10 },
    { cohort: "a", period: 1, value: 5 },
    { cohort: "a", period: 3, value: 2 },
    { cohort: "b", period: 0, value: 1000 },
    { cohort: "b", period: 1, value: 100 },
    { cohort: "c", period: 1, value: 4 },
  ];

  it("makes a row for each group up to the last period it reached, with a gap where a period has no rows", () => {
    const grid = cohortRows(rows, { maxCohorts: 24, maxPeriods: 12 });
    expect(grid.periods).toBe(4);
    expect(grid.rows[0]).toEqual({ cohort: "a", size: 10, cells: [10, 5, undefined, 2] });
    expect(grid.rows[2]).toEqual({ cohort: "c", size: undefined, cells: [undefined, 4] });
    expect(grid.moreCohorts || grid.morePeriods).toBe(false);
  });

  it("keeps the latest groups and the first periods, and says when it left some out", () => {
    const grid = cohortRows(rows, { maxCohorts: 2, maxPeriods: 1 });
    expect(grid.rows.map((row) => row.cohort)).toEqual(["b", "c"]);
    expect(grid.periods).toBe(2);
    expect(grid.moreCohorts).toBe(true);
    expect(grid.morePeriods).toBe(true);
  });

  it("takes a share of the group's own start, and the foot from every group together", () => {
    expect(cohortShare(5, 10)).toBe(0.5);
    expect(cohortShare(5, undefined)).toBeUndefined();
    expect(cohortShare(5, 0)).toBeUndefined();
    const grid = cohortRows(rows, { maxCohorts: 24, maxPeriods: 12 });
    // 105 of 1,010, not the mean of 50% and 10%; the group with no start is left out.
    expect(cohortAverage(grid.rows, 1)).toBeCloseTo(105 / 1010);
    expect(cohortAverage(grid.rows, 2)).toBeUndefined();
  });
});

describe("CohortGrid", () => {
  const dataSource = memoryDataSource({ tables: { activity } });
  const base = { dataSource, sourceId: "memory", sql: "SELECT * FROM activity", cohort: "signup", period: "month_number", column: "customer", periodLabel: "Month" };

  it("counts in the engine and writes each cell as a share of its group's start", async () => {
    render(<CohortGrid {...base} />);
    const table = await screen.findByRole("table", { name: "customer by signup and month_number" });
    const row = (name: string) => within(within(table).getByRole("rowheader", { name }).closest("tr")!).getAllByRole("cell").map((cell) => cell.textContent);
    expect(row("2026-01")).toEqual(["4", "100%", "50%", "25%"]);
    // One customer seen twice is one customer; the months not reached are empty.
    expect(row("2026-02")).toEqual(["2", "100%", "50%", ""]);
    expect(row("2026-03")).toEqual(["4", "100%", "", ""]);
    expect(row("All groups")).toEqual(["10", "100%", "50%", "25%"]);
    expect(within(table).getByTitle("2026-01, Month 1: 2 customer, 50% of where it started")).toBeTruthy();
  });

  it("writes the numbers themselves when asked, and tells what a person chose", async () => {
    const onCellClick = vi.fn();
    const onContext = vi.fn();
    render(<CohortGrid {...base} show="value" onCellClick={onCellClick} onContext={onContext} />);
    fireEvent.click(await screen.findByRole("button", { name: "2026-01, Month 1: 2 customer, 50% of where it started" }));
    expect(onCellClick).toHaveBeenCalledWith({ cohort: "2026-01", period: 1, value: 2, share: 0.5 });
    expect(onContext.mock.calls[0]![0]).toMatchObject({ kind: "cell.selected", subject: { cohort: "2026-01", period: 1, value: 2 } });
    expect(screen.queryByRole("rowheader", { name: "All groups" })).toBeNull();
  });

  it("says so when there is nothing, in the page's words when given", async () => {
    render(<CohortGrid {...base} dataSource={memoryDataSource({ tables: { activity: [] } })} emptyMessage="No signups yet." />);
    expect(await screen.findByText("No signups yet.")).toBeTruthy();
  });
});

const orders = [
  { region: "EU", month: "2026-02", amount: 100 },
  { region: "EU", month: "2026-02", amount: 200 },
  { region: "NA", month: "2026-02", amount: 300 },
  { region: "EU", month: "2026-01", amount: 150 },
  { region: "NA", month: "2026-01", amount: 350 },
];
const tree = {
  label: "Revenue",
  column: "amount",
  aggregate: "sum" as const,
  better: "up" as const,
  children: [
    { label: "Orders", aggregate: "count" as const, children: [{ label: "Largest order", column: "amount", aggregate: "max" as const }] },
    { label: "Europe", column: "amount", aggregate: "sum" as const, filters: filtersFromSpec([{ column: "region", op: "eq", values: ["EU"] }]) },
  ],
};

describe("the queries a metric tree sends", () => {
  it("gives each node an id and a depth, and shares a query between nodes that read the same rows", () => {
    const placed = placeNodes(tree);
    expect(placed.map((one) => [one.id, one.depth, one.parent])).toEqual([["0", 0, undefined], ["0.0", 1, "0"], ["0.0.0", 2, "0.0"], ["0.1", 1, "0"]]);
    const queries = treeQueries(placed, []);
    expect(queries.map((query) => query.nodes.map((node) => node.id))).toEqual([["0", "0.0", "0.0.0"], ["0.1"]]);
    expect(placeNodes(tree, 2)).toHaveLength(2);
  });
});

describe("MetricTree", () => {
  const dataSource = memoryDataSource({ tables: { orders } });
  const month = (value: string) => filtersFromSpec([{ column: "month", op: "eq", values: [value] }]);
  const base = { dataSource, sourceId: "memory", sql: "SELECT * FROM orders", root: tree, filters: month("2026-02"), compare: { filters: month("2026-01"), label: "in January" } };
  const node = (label: string) => screen.getByText(label).closest(".sf-metric-tree-node") as HTMLElement;

  it("works each number out in the engine, says how far it moved, and opens to the depth asked", async () => {
    render(<MetricTree {...base} additive />);
    await waitFor(() => expect(node("Revenue").textContent).toContain("600"));
    expect(node("Revenue").textContent).toContain("Up 20% from 500 in January");
    expect(node("Revenue").querySelector("[data-tone]")!.getAttribute("data-tone")).toBe("success");
    // A node's own filters narrow it, in the comparison too; its share is of the number above.
    expect(node("Europe").textContent).toContain("300");
    expect(node("Europe").textContent).toContain("Up 100% from 150 in January");
    expect(node("Europe").textContent).toContain("50% of Revenue");
    expect(node("Orders").textContent).toContain("3");
    // Two levels start open; the third is behind its button.
    expect(screen.queryByText("Largest order")).toBeNull();
  });

  it("opens and closes what is under a number, and tells what a person did", async () => {
    const onContext = vi.fn();
    const onNodeClick = vi.fn();
    render(<MetricTree {...base} onContext={onContext} onNodeClick={onNodeClick} />);
    const show = await screen.findByRole("button", { name: "Show the 1 under Orders" });
    expect(show.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(show);
    await waitFor(() => expect(node("Largest order").textContent).toContain("300"));
    expect(onContext).toHaveBeenLastCalledWith(expect.objectContaining({ kind: "node.opened", subject: { id: "0.0", label: "Orders" } }));
    fireEvent.click(screen.getByRole("button", { name: "Hide the 2 under Revenue" }));
    expect(screen.queryByText("Orders")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Revenue: 600" }));
    expect(onNodeClick).toHaveBeenCalledWith({ id: "0", label: "Revenue", value: 600 });
    // No share is claimed unless the page says the parts add up.
    expect(screen.queryByText(/of Revenue/)).toBeNull();
  });

  it("leaves the numbers standing with nothing to compare with, and shows a failure in the page's words", async () => {
    render(<MetricTree {...base} compare={{ filters: month("2020-01"), label: "last year" }} />);
    await waitFor(() => expect(node("Revenue").textContent).toContain("600"));
    expect(node("Revenue").textContent).toContain("Nothing to compare with last year");
    cleanup();
    render(<MetricTree {...base} sql="SELECT * FROM missing" errorMessage="These numbers are not available." />);
    expect((await screen.findByRole("alert")).querySelector(".sf-failure-line")?.textContent).toBe("These numbers are not available.");
  });
});
