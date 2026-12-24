// @vitest-environment jsdom
import { DataSourceProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { type PageDocument, pageSurface } from "@surfaces-ui/document";
import { SurfaceView, analyticsRenderers } from "./index.js";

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
    members: [
      { tier: "Gold", n: 9 },
      { tier: "Silver", n: 5 },
      { tier: "Bronze", n: 2 },
    ],
  },
});
const page = (chart: Record<string, unknown>): PageDocument => ({
  id: "tiers",
  title: "Tiers",
  catalogId: analyticsCatalog.id,
  components: [
    { id: "root", component: "Column", children: ["chart"] },
    { id: "chart", component: "Chart", sourceId: "memory", sql: "SELECT * FROM members", x: "tier", y: [{ column: "n", aggregate: "sum" }], height: 200, ...chart },
  ],
});
const draw = (chart: Record<string, unknown>, authoring = false, onContext?: (id: string, note: { kind: string; summary: string }) => void) =>
  render(
    <DataSourceProvider dataSource={dataSource}>
      <SurfaceView surface={pageSurface(page(chart))} catalog={analyticsCatalog} renderers={analyticsRenderers} authoring={authoring} onContext={onContext} />
    </DataSourceProvider>,
  );

describe("Chart colorBy on a page", () => {
  it("reaches the chart: a bar chart over categories takes it quietly, any other shape is told why it was ignored (to its author, not its reader)", async () => {
    const bars = draw({ type: "bar", colorBy: "category" }, true);
    await waitFor(() => expect(bars.container.querySelector(".sf-chart-canvas")).not.toBeNull());
    await waitFor(() => expect(bars.container.querySelector("figure[aria-busy='false']")).not.toBeNull());
    expect(screen.queryByText(/colorBy/)).toBeNull();
    bars.unmount();
    const line = draw({ type: "line", colorBy: "category" }, true);
    await waitFor(() => expect(screen.getByText(/colorBy "category" colours the bars of one measure/)).toBeTruthy());
    line.unmount();
    // A reader is not told; the agent is, as advice.
    const noted: { id: string; kind: string; summary: string }[] = [];
    const read = draw({ type: "line", colorBy: "category" }, false, (id, note) => noted.push({ id, ...note }));
    await waitFor(() => expect(noted.some((note) => note.summary.includes(`colorBy "category"`))).toBe(true));
    expect(screen.queryByText(/colorBy "category" colours the bars of one measure/, { selector: "figcaption" })).toBeNull();
    const colour = noted.find((note) => note.summary.includes(`colorBy "category"`))!;
    expect(colour).toMatchObject({ id: "chart", kind: "advice.chart" });
    expect(colour.summary).toContain(`colorBy "category" colours the bars of one measure`);
    read.unmount();
  });
});
