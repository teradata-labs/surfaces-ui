// @vitest-environment jsdom
import { memoryDataSource } from "@surfaces-ui/data";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { FilterOperator } from "@surfaces-ui/proto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Chart } from "./Chart.js";

// jsdom has no canvas: the drawing is left out, and what is tested is the words and the table around it.
const drawn: Record<string, unknown>[] = [];
vi.mock("echarts/core", async (original) => ({
  ...(await original<typeof import("echarts/core")>()),
  init: () => ({ setOption: (option: Record<string, unknown>) => drawn.push(option), on() {}, resize() {}, dispose() {}, dispatchAction() {}, getWidth: () => 0, getHeight: () => 0, getModel: () => undefined, getOption: () => ({}) }),
}));

const orders = [
  { region: "North", plan: "A", amount: 120 },
  { region: "South", plan: "A", amount: 30 },
  { region: "East", plan: "B", amount: 90 },
  { region: "North", plan: "B", amount: 15 },
];
const dataSource = memoryDataSource({ tables: { orders } });
const chart = (extra: Record<string, unknown> = {}) => (
  <Chart dataSource={dataSource} sourceId="memory" sql="SELECT * FROM orders" type="bar" x="region" y={[{ column: "amount", aggregate: "sum", label: "Revenue" }]} label="Revenue by region" {...extra} />
);
const table = async () => {
  const found = await screen.findByRole("table");
  return found;
};

afterEach(() => {
  cleanup();
  drawn.length = 0;
});

describe("a chart's reading for assistive technology", () => {
  it("is a labelled graphic: its title, then a sentence made from its data, in place of ECharts' own text", async () => {
    render(chart());
    const image = await screen.findByRole("img");
    await waitFor(() => expect(image.getAttribute("aria-label")).toBe("Revenue by region: bar chart, 3 categories. Highest: North, 135. Lowest: South, 30."));
    // ECharts would write raw codes and epoch times over the label.
    expect((drawn[0]!.aria as { enabled: boolean }).enabled).toBe(false);
  });

  it("has a table with a caption, column headings, a heading for each row, and the rows the chart draws", async () => {
    render(chart({ sort: "value" }));
    const found = await table();
    expect(within(found).getByText("Data for Revenue by region.").tagName).toBe("CAPTION");
    expect(within(found).getAllByRole("columnheader").map((h) => [h.textContent, h.getAttribute("scope")])).toEqual([["Region", "col"], ["Revenue", "col"]]);
    const rows = within(found).getAllByRole("row").slice(1);
    expect(rows.map((row) => [...row.children].map((cell) => cell.textContent))).toEqual([["North", "135"], ["East", "90"], ["South", "30"]]);
    expect(rows[0]!.querySelector("th")!.getAttribute("scope")).toBe("row");
  });

  it("is hidden from sight, not from the accessibility tree, and is not a live region", async () => {
    const { container } = render(chart());
    await table();
    const wrapper = container.querySelector(".sf-chart-reading")!;
    expect(wrapper.classList.contains("sf-visually-hidden")).toBe(true);
    expect(container.querySelector("[hidden], [aria-hidden='true']")).toBeNull();
    expect(container.querySelector("[aria-live], [role='status'], [role='alert']")).toBeNull();
    // The table is not inside the graphic, whose children assistive technology does not read.
    expect(container.querySelector("[role='img'] table")).toBeNull();
  });

  it("is made again from the new rows when the data changes", async () => {
    const { rerender } = render(chart());
    await table();
    rerender(chart({ filters: [{ column: "plan", operator: FilterOperator.EQ, values: [{ kind: { case: "stringValue" as const, value: "B" } }] }] }));
    await waitFor(() => expect(within(screen.getByRole("table")).getAllByRole("row").slice(1).map((row) => row.textContent)).toEqual(["East90", "North15"]));
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("2 categories");
  });

  it("has no buttons for a chart that cannot be clicked", async () => {
    render(chart());
    await table();
    expect(within(screen.getByRole("table")).queryAllByRole("button")).toHaveLength(0);
  });

  it("gives a chart that can be clicked a button for each row that does what a click on its bar does", async () => {
    const onPointClick = vi.fn();
    render(chart({ onPointClick, sort: "value", chosen: ["East"] }));
    const found = await table();
    const buttons = within(found).getAllByRole("button");
    expect(buttons.map((button) => [button.textContent, button.getAttribute("aria-pressed")])).toEqual([["North", "false"], ["East", "true"], ["South", "false"]]);
    fireEvent.click(buttons[0]!);
    expect(onPointClick).toHaveBeenCalledWith({ x: "North", series: "Revenue", value: 135 });
  });

  it("reports the value of a category that a `values` map words, as a click does", async () => {
    const onPointClick = vi.fn();
    render(chart({ onPointClick, values: { North: { label: "Northern region" } }, sort: "value" }));
    const found = await table();
    fireEvent.click(within(found).getByRole("button", { name: "Northern region" }));
    expect(onPointClick).toHaveBeenCalledWith({ x: "North", series: "Revenue", value: 135 });
  });

  it("names a split chart's series by their words", async () => {
    render(chart({ splitBy: "plan", stacked: true, values: { A: { label: "Plan A" }, B: { label: "Plan B" } } }));
    const found = await table();
    expect(within(found).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Region", "Plan A", "Plan B"]);
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("2 series: Plan A, Plan B");
  });
});
