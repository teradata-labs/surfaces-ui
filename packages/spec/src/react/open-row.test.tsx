// @vitest-environment jsdom
import { DataSourceProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { A2UI_VERSION } from "@surfaces-ui/document";
import { type SurfaceAction, type SurfaceComponent, applyMessages } from "@surfaces-ui/document";
import { SurfaceView, analyticsRenderers } from "./index.js";

afterEach(cleanup);

const orders = [
  { order_id: "A-1", customer: "Ada", amount: 120 },
  { order_id: "B-2", customer: "Grace", amount: 80 },
];
const dataSource = memoryDataSource({ tables: { orders } });
const draw = (components: SurfaceComponent[], data: unknown, onAction = vi.fn<(a: SurfaceAction) => void>()) => {
  const surface = applyMessages({}, [{ version: A2UI_VERSION, createSurface: { surfaceId: "main", catalogId: analyticsCatalog.id, components, dataModel: data as Record<string, unknown> } }]).main!;
  render(
    <DataSourceProvider dataSource={dataSource}>
      <SurfaceView surface={surface} catalog={analyticsCatalog} renderers={analyticsRenderers} onAction={onAction} />
    </DataSourceProvider>,
  );
  return onAction;
};

describe("a grid row that opens a page, and a grid filtered by a bound value", () => {
  it("passes the opened row's key to navigate at /@event/key", async () => {
    const grid: SurfaceComponent = {
      id: "root",
      component: "DataGrid",
      sourceId: "memory",
      sql: "SELECT * FROM orders",
      height: 300,
      rowKey: "order_id",
      action: { functionCall: { "@call": "navigate", args: { to: "/orders/[id]", values: { id: { "@path": "/@event/key" } } } } },
    };
    expect(analyticsCatalog.validateComponent(grid)).toEqual([]);
    const onAction = draw([grid], {});
    fireEvent.click(await screen.findByText("Grace"));
    expect(onAction).toHaveBeenCalledTimes(1);
    expect(onAction.mock.calls[0]![0]).toMatchObject({ name: "navigate", context: { to: "/orders/B-2", route: "/orders/[id]", values: { id: "B-2" } } });
  });

  it("filters by a value in the data model, and waits while it is missing", async () => {
    const detail: SurfaceComponent = {
      id: "root",
      component: "DataGrid",
      sourceId: "memory",
      sql: "SELECT * FROM orders",
      height: 300,
      filters: [{ column: "order_id", op: "eq", values: [{ "@path": "/@route/id" }] }],
    };
    expect(analyticsCatalog.validateComponent(detail)).toEqual([]);
    draw([detail], { "@route": { id: "A-1" } });
    await waitFor(() => expect(screen.getByText("Ada")).toBeTruthy());
    expect(screen.queryByText("Grace")).toBeNull();
    cleanup();

    draw([detail], {});
    expect(screen.getByRole("note").textContent).toBe("Make a choice above to see this.");
    expect(screen.queryByText(/order_id/)).toBeNull();
  });
});
