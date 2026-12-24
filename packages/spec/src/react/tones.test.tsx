// @vitest-environment jsdom
import { DataSourceProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { A2UI_VERSION, type SurfaceComponent, applyMessages } from "@surfaces-ui/document";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { SurfaceView, analyticsRenderers } from "./index.js";

afterEach(cleanup);

const dataSource = memoryDataSource({ tables: { orders: [{ state: "LATE", n: 3 }, { state: "DONE", n: 9 }] } });

describe("a values map kept in the page's data", () => {
  it("draws a tone written as a synonym in the catalog's tone", async () => {
    const grid = { id: "table", component: "DataGrid", sourceId: "memory", sql: "SELECT * FROM orders", height: 300, formats: { state: { format: "badge", values: { "@path": "/states" } } } } as SurfaceComponent;
    const components = [{ id: "root", component: "Column", children: ["table"] } as SurfaceComponent, grid];
    const states = { LATE: { label: "Delayed", tone: "negative" }, DONE: { label: "Done", tone: "good" } };
    const surface = applyMessages({}, [{ version: A2UI_VERSION, createSurface: { surfaceId: "main", catalogId: analyticsCatalog.id, components, dataModel: { states } } }]).main!;
    const { container } = render(
      <DataSourceProvider dataSource={dataSource}>
        <SurfaceView surface={surface} catalog={analyticsCatalog} renderers={analyticsRenderers} />
      </DataSourceProvider>,
    );
    await waitFor(() => expect([...container.querySelectorAll(".sf-grid-badge")].length).toBeGreaterThan(0));
    const tone = (text: string) => [...container.querySelectorAll(".sf-grid-badge")].find((el) => el.textContent?.includes(text))?.getAttribute("data-tone");
    expect(tone("Delayed")).toBe("danger");
    expect(tone("Done")).toBe("success");
  });
});
