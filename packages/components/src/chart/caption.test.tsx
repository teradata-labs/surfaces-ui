// @vitest-environment jsdom
import { memoryDataSource } from "@surfaces-ui/data";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Chart } from "./Chart.js";

vi.mock("echarts/core", async (original) => ({
  ...(await original<typeof import("echarts/core")>()),
  init: () => ({ setOption() {}, on() {}, resize() {}, dispose() {}, dispatchAction() {}, getWidth: () => 0, getHeight: () => 0, getModel: () => undefined, getOption: () => ({}) }),
}));

const orders = [
  { region: "North", amount: 1200 },
  { region: "East", amount: 700 },
  { region: "West", amount: 300 },
];
const dataSource = memoryDataSource({ tables: { orders } });
const chart = (extra: Record<string, unknown> = {}) => <Chart dataSource={dataSource} sourceId="memory" sql="SELECT * FROM orders" type="bar" x="region" y={[{ column: "amount", aggregate: "sum", label: "Revenue" }]} {...extra} />;
const loaded = async (container: HTMLElement) => waitFor(() => expect(container.querySelector(".sf-chart-canvas")).not.toBeNull());

afterEach(cleanup);

describe("a chart's caption, summary and heading", () => {
  it("draws nothing extra by default: no caption, no summary, no heading", async () => {
    const { container } = render(chart());
    await loaded(container);
    expect(container.querySelector(".sf-chart-caption, .sf-chart-title, [data-emphasis]")).toBeNull();
    expect(container.querySelector("figure")!.getAttribute("aria-describedby")).toBeNull();
  });

  it("draws the author's caption as real text in the figure, and the figure is described by it, not the image's label", async () => {
    const { container } = render(chart({ caption: "North leads the quarter.", label: "Revenue by region" }));
    await loaded(container);
    const caption = container.querySelector("figcaption.sf-chart-caption")!;
    expect(caption.textContent).toBe("North leads the quarter.");
    const figure = container.querySelector("figure")!;
    expect(figure.getAttribute("aria-describedby")).toBe(caption.id);
    expect(container.querySelector(".sf-chart-canvas")!.getAttribute("aria-label")).not.toContain("North leads the quarter.");
  });

  it("prints the summary only when asked, from the rows drawn, and out of sight where the author wrote a caption", async () => {
    const { container } = render(chart({ caption: "A caption.", summary: true }));
    await loaded(container);
    expect(container.querySelector(".sf-chart-caption")!.textContent).toBe("A caption. Highest: North, 1,200. Lowest: West, 300.");
    // The author's line is what is seen; the factual line stays for a reader who cannot see the chart, so nothing is said twice.
    expect(container.querySelector(".sf-chart-caption > .sf-visually-hidden")!.textContent).toBe(" Highest: North, 1,200. Lowest: West, 300.");
  });

  it("prints the summary alone, and nothing when no rows came back", async () => {
    const { container } = render(chart({ summary: true }));
    await loaded(container);
    expect(container.querySelector(".sf-chart-caption")!.textContent).toBe("Highest: North, 1,200. Lowest: West, 300.");
    cleanup();
    const empty = render(chart({ summary: true, sql: "SELECT * FROM orders WHERE amount < 0" }));
    await waitFor(() => expect(empty.container.querySelector(".sf-chart-message")).not.toBeNull());
    expect(empty.container.querySelector(".sf-chart-caption")).toBeNull();
  });

  it("says a sampled chart is a sample", async () => {
    const { container } = render(chart({ summary: true, limit: 3, y: [{ column: "amount" }] }));
    await loaded(container);
    expect(container.querySelector(".sf-chart-caption")!.textContent).toContain("Showing a random sample of 3 rows.");
  });

  it("draws the title above the chart and names the image by it when there is no label", async () => {
    const { container } = render(chart({ title: "Revenue by region" }));
    await loaded(container);
    expect(container.querySelector("figure")!.firstElementChild!.textContent).toBe("Revenue by region");
    expect(container.querySelector(".sf-chart-canvas")!.getAttribute("aria-label")).toMatch(/^Revenue by region: bar chart, 3 categories\./);
  });

  it("keys the marks beyond an emphasised line in words, with the swatch hidden from assistive technology", async () => {
    const { container } = render(chart({ references: [{ value: 500, label: "Limit", emphasize: "above" }] }));
    await loaded(container);
    const key = container.querySelector("[data-emphasis]")!;
    expect(key.textContent).toBe("2 of 3 bars are above the limit (500).");
    expect(key.querySelector(".sf-chart-key-swatch")!.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector(".sf-chart-canvas")!.getAttribute("aria-label")).toContain("2 of 3 are above the limit (500): North, East.");
  });

  it("emphasises nothing, and keys nothing, where it cannot be drawn (one measure stacked on itself), and tells the author (not the reader) why", async () => {
    const onAdvice = vi.fn();
    const { container } = render(chart({ stacked: true, references: [{ value: 500, emphasize: "above" }], onAdvice }));
    await loaded(container);
    expect(container.querySelector("[data-emphasis]")).toBeNull();
    await waitFor(() => expect(onAdvice).toHaveBeenCalled());
    const notes = onAdvice.mock.calls.flatMap(([given]) => given as { rule: string; message: string }[]);
    expect(notes.find((note) => note.rule === "emphasis-ignored")!.message).toContain("`emphasize` is not drawn");
    expect(container.textContent).not.toContain("is not drawn");
  });

  it("keys the bars past a line of a split or compound chart too, with the sentence in the reading", async () => {
    const onAdvice = vi.fn();
    const { container } = render(chart({ y: [{ column: "amount", aggregate: "sum", label: "Revenue" }, { column: "amount", aggregate: "max", label: "Largest" }], references: [{ value: 500, label: "Limit", emphasize: "above" }], onAdvice }));
    await loaded(container);
    expect(container.querySelector("[data-emphasis]")!.textContent).toBe("4 of 6 bars are above the limit (500).");
    expect(onAdvice.mock.calls.flatMap(([given]) => given as { rule: string }[]).map((note) => note.rule)).not.toContain("emphasis-ignored");
  });

  it("does not tell the author when the emphasis is drawn", async () => {
    const onAdvice = vi.fn();
    const { container } = render(chart({ references: [{ value: 500, emphasize: "above" }], onAdvice }));
    await loaded(container);
    expect(onAdvice.mock.calls.flatMap(([given]) => given as { rule: string }[]).map((note) => note.rule)).not.toContain("emphasis-ignored");
  });
});
