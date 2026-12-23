// @vitest-environment jsdom
import { DataSourceProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { type PageDocument, pageSurface } from "@surfaces-ui/document";
import { SurfaceView, analyticsRenderers } from "./index.js";

const ink: Record<string | symbol, unknown> = {};
HTMLCanvasElement.prototype.getContext = (() =>
  new Proxy(ink, {
    get: (target, key) => (key in target ? target[key] : () => ({ width: 0, addColorStop() {} })),
    set: (target, key, value) => ((target[key] = value), true),
  })) as never;

afterEach(cleanup);

const dataSource = memoryDataSource({ tables: { orders: [{ region: "North", amount: 9 }, { region: "East", amount: 5 }, { region: "West", amount: 2 }] } });
const page = (chart: Record<string, unknown>): PageDocument => ({
  id: "p",
  title: "Orders",
  catalogId: analyticsCatalog.id,
  components: [
    { id: "root", component: "Column", children: ["chart"] },
    { id: "chart", component: "Chart", sourceId: "memory", sql: "SELECT * FROM orders", type: "bar", x: "region", y: [{ column: "amount", aggregate: "sum", label: "Revenue" }], height: 200, ...chart },
  ],
});
const draw = (chart: Record<string, unknown>, onContext?: (id: string, note: { kind: string; summary: string }) => void) =>
  render(
    <DataSourceProvider dataSource={dataSource}>
      <SurfaceView surface={pageSurface(page(chart))} catalog={analyticsCatalog} renderers={analyticsRenderers} onContext={onContext} />
    </DataSourceProvider>,
  );
const ready = (container: HTMLElement) => waitFor(() => expect(container.querySelector("figure[aria-busy='false']")).not.toBeNull());

describe("a chart's heading on a page", () => {
  it("draws the author's title, and says nothing to the author", async () => {
    const noted: { kind: string; summary: string }[] = [];
    const { container } = draw({ title: "Revenue by region" }, (_, note) => noted.push(note));
    await ready(container);
    expect(screen.getByText("Revenue by region", { selector: "figcaption" })).toBeTruthy();
    expect(noted.filter((note) => note.summary.includes("no title"))).toEqual([]);
  });

  it("draws a heading worked out from the columns when there is neither a title nor a label, and tells the author, not the reader", async () => {
    const noted: { kind: string; summary: string }[] = [];
    const { container } = draw({}, (id, note) => noted.push({ ...note, kind: `${id}:${note.kind}` }));
    await ready(container);
    expect(container.querySelector("figcaption.sf-chart-title")!.textContent).toBe("Revenue by region");
    const told = noted.find((note) => note.summary.includes("no title"))!;
    expect(told.kind).toBe("chart:advice.chart");
    expect(told.summary).toContain('It has no title: readers see "Revenue by region"');
    expect(told.summary).toContain("not an error");
    // Never on the page.
    expect(container.textContent).not.toContain("has no title");
  });

  it("tells the author once, however often the host's callback is replaced", async () => {
    const noted: string[] = [];
    const view = (onContext: (id: string, note: { kind: string; summary: string }) => void) => (
      <DataSourceProvider dataSource={dataSource}>
        <SurfaceView surface={pageSurface(page({}))} catalog={analyticsCatalog} renderers={analyticsRenderers} onContext={onContext} />
      </DataSourceProvider>
    );
    const { container, rerender } = render(view((_, note) => noted.push(note.summary)));
    await ready(container);
    for (let again = 0; again < 3; again++) rerender(view((_, note) => noted.push(note.summary)));
    await ready(container);
    expect(noted.filter((summary) => summary.includes("no title"))).toHaveLength(1);
  });

  it("does not repeat a measure's own words in the heading it works out", async () => {
    const { container } = draw({ y: [{ column: "amount", aggregate: "sum", label: "Revenue by region" }] });
    await ready(container);
    expect(container.querySelector("figcaption.sf-chart-title")!.textContent).toBe("Revenue by region");
  });

  it("draws no heading for a chart with a label (the author named it) or with an empty title", async () => {
    const labelled = draw({ label: "Revenue across regions" });
    await ready(labelled.container);
    expect(labelled.container.querySelector(".sf-chart-title")).toBeNull();
    labelled.unmount();
    const none = draw({ title: "" });
    await ready(none.container);
    expect(none.container.querySelector(".sf-chart-title")).toBeNull();
  });

  it("takes a caption and the summary switch from the catalog, and a title bound to the data model", async () => {
    const { container } = draw({ title: "Revenue", caption: "North leads.", summary: true });
    await ready(container);
    expect(container.querySelector(".sf-chart-caption")!.textContent).toBe("North leads. Highest: North, 9. Lowest: West, 2.");
  });
});

describe("a reference line that emphasizes, on a page", () => {
  it("is valid with emphasize and tone, and keys the marks in words", async () => {
    const { container } = draw({ references: [{ value: 4, label: "Limit", emphasize: "above", tone: "danger" }] });
    await ready(container);
    expect(container.querySelector("[data-emphasis]")!.textContent).toBe("Striped bars are above Limit (4): 2 of 3.");
  });
});
