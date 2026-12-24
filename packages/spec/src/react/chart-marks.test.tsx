// @vitest-environment jsdom
import { memoryDataSource } from "@surfaces-ui/data";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const seen: Record<string, unknown>[] = [];
vi.mock("@surfaces-ui/components", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  Chart: (props: Record<string, unknown>) => {
    seen.push(props);
    return null;
  },
}));

const { DataSourceProvider } = await import("@surfaces-ui/components");
const { analyticsCatalog } = await import("../analytics.js");
const { pageSurface } = await import("@surfaces-ui/document");
const { SurfaceView, analyticsRenderers } = await import("./index.js");

afterEach(() => {
  cleanup();
  seen.length = 0;
});

const draw = (chart: Record<string, unknown>) =>
  render(
    <DataSourceProvider dataSource={memoryDataSource({ tables: { orders: [{ region: "North", n: 1 }] } })}>
      <SurfaceView
        surface={pageSurface({
          id: "p",
          title: "P",
          catalogId: analyticsCatalog.id,
          components: [
            { id: "root", component: "Column", children: ["chart"] },
            { id: "chart", component: "Chart", sourceId: "memory", sql: "SELECT * FROM orders", type: "bar", x: "region", y: [{ column: "n", aggregate: "sum" }], ...chart },
          ],
        })}
        catalog={analyticsCatalog}
        renderers={analyticsRenderers}
      />
    </DataSourceProvider>,
  );

describe("Chart valueLabels and unit on a page", () => {
  it("reach the chart", () => {
    draw({ valueLabels: "all", unit: "orders" });
    expect(seen.at(-1)).toMatchObject({ valueLabels: "all", unit: "orders" });
  });
  it("are left to the chart's own defaults when the page says nothing", () => {
    draw({});
    expect(seen.at(-1)).toMatchObject({ valueLabels: undefined, unit: undefined });
  });
  it("are refused with the catalog's own words when wrong: the chart is not drawn on a guess", () => {
    const wrong = draw({ valueLabels: "sometimes" });
    expect(seen).toHaveLength(0);
    expect(wrong.container.textContent).toMatch(/valueLabels/);
  });
});
