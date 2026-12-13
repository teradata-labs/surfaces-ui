// @vitest-environment jsdom
import { AlertsProvider, LineageProvider, PipelinesProvider } from "@surfaces-ui/components";
import { memoryAlerts, memoryDataSource, memoryLineage, memoryPipelines } from "@surfaces-ui/data";
import { AggregateFunction, AlertComparison, ColumnDerivation } from "@surfaces-ui/proto";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { type PageDocument, pageSurface, validatePage } from "@surfaces-ui/document";
import { patterns } from "../patterns.js";
import { SurfaceView, analyticsRenderers } from "./index.js";

afterEach(cleanup);

const page = (components: PageDocument["components"]): PageDocument => ({ id: "p", title: "P", catalogId: analyticsCatalog.id, components: [{ id: "root", component: "Column", children: components.map((c) => c.id) }, ...components] });

function draw(doc: PageDocument, pipelines = memoryPipelines([{ summary: { id: "sales", name: "Sales", sourceId: "lake" }, version: 1, datasets: [{ name: "orders_clean", sql: "SELECT * FROM orders WHERE status IS NOT NULL" }] }])) {
  expect(validatePage(doc, analyticsCatalog)).toEqual([]);
  const onAction = vi.fn();
  const onProblem = vi.fn();
  const onContext = vi.fn();
  render(
    <PipelinesProvider pipelines={pipelines}>
      <SurfaceView surface={pageSurface(doc)} catalog={analyticsCatalog} renderers={analyticsRenderers} onAction={onAction} onProblem={onProblem} onContext={onContext} />
    </PipelinesProvider>,
  );
  return { pipelines, onAction, onProblem, onContext };
}

describe("pipelines in a surface", () => {
  it("draws the catalog's DatasetReview example and saves it only on approval, with an event the catalog declares", async () => {
    const example = analyticsCatalog.components.DatasetReview!.example as PageDocument["components"][number];
    const { pipelines, onAction, onProblem } = draw(page([example]));
    expect(await screen.findByText("Add region_revenue in Sales")).toBeTruthy();
    expect(screen.getByText("region is found in orders_clean.region")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Approved by"), { target: { value: "Ada" } });
    fireEvent.click(screen.getByRole("button", { name: "Approve and save" }));
    await waitFor(() => expect(onAction).toHaveBeenCalled());
    expect(onAction.mock.calls[0]![0]).toMatchObject({ name: "dataset_decided", context: { approved: true, version: 2, approvedBy: "Ada" } });
    expect(onProblem).not.toHaveBeenCalled();
    expect((await pipelines.getPipeline({ id: "sales" })).pipeline!.datasets.map((d) => d.name)).toEqual(["orders_clean", "region_revenue"]);
  });

  it("draws the review-a-transformation pattern", async () => {
    const pattern = patterns.find((p) => p.id === "review-a-transformation")!;
    draw({ id: "p", title: "P", catalogId: analyticsCatalog.id, components: pattern.components as PageDocument["components"] });
    expect(await screen.findByText("Add daily_revenue in Sales")).toBeTruthy();
    expect(screen.getByText("at least 1 rows")).toBeTruthy();
  });

  it("says so when the proposal is not a pipeline", async () => {
    draw(page([{ id: "r", component: "DatasetReview", pipeline: { id: "x", datasets: "nope" }, dataset: "a", expectedVersion: 0 }]));
    expect((await screen.findByRole("note")).textContent).toMatch(/could not be read/);
  });

  it("draws the catalog's QualityScorecard example and sends the check a person opens, with a note", async () => {
    const example = analyticsCatalog.components.QualityScorecard!.example as PageDocument["components"][number];
    const { onAction, onProblem, onContext } = draw(page([{ ...example, action: { event: { name: "open_failing" } } } as never]));
    expect(await screen.findByRole("region", { name: "Data quality, Sales pipeline" })).toBeTruthy();
    expect(screen.getByText(/Began failing in the latest run: orders_clean.unique_order_id/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "See what breaks it: unique_order_id on orders_clean" }));
    expect(onAction.mock.calls[0]![0]).toMatchObject({ name: "open_failing", context: { dataset: "orders_clean", check: "unique_order_id" } });
    expect(onContext.mock.calls[0]![1]).toMatchObject({ kind: "check.opened" });
    expect(onProblem).not.toHaveBeenCalled();
  });

  it("refuses a QualityScorecard result that is not a count", () => {
    const example = analyticsCatalog.components.QualityScorecard!.example as Record<string, unknown>;
    const bad = { ...example, datasets: [{ name: "orders", checks: [{ name: "a", severity: "fail", results: ["passed"] }] }] };
    expect(analyticsCatalog.validateComponent(bad as never)).not.toEqual([]);
  });

  it("draws a PipelineQuality from the backend's runs, and says so without a backend", async () => {
    draw(page([{ id: "q", component: "PipelineQuality", pipelineId: "sales" }]));
    // The memory pipeline has no checks, so there is nothing to score yet.
    expect(await screen.findByText("No checks are defined.")).toBeTruthy();
    cleanup();
    render(<SurfaceView surface={pageSurface(page([{ id: "q", component: "PipelineQuality", pipelineId: "sales" }]))} catalog={analyticsCatalog} renderers={analyticsRenderers} />);
    expect(screen.getByText(/needs a pipeline backend/)).toBeTruthy();
  });

  it("sends a PipelineView run's start and end as declared events", async () => {
    const { onAction, onProblem, onContext } = draw(page([{ id: "view", component: "PipelineView", pipelineId: "sales", action: { event: { name: "pipeline_run" } } }]));
    fireEvent.click(await screen.findByRole("button", { name: "Run" }));
    await waitFor(() => expect(onAction).toHaveBeenCalledTimes(2));
    expect(onAction.mock.calls.map((c) => c[0].context.event)).toEqual(["started", "finished"]);
    expect(onAction.mock.calls[1]![0].context).toMatchObject({ state: "completed", built: 1, failed: [], failedChecks: [] });
    expect(onProblem).not.toHaveBeenCalled();
    expect(onContext.mock.calls.map((c) => c[1].kind)).toEqual(["run.started", "run.finished"]);
  });
});

describe("alerts in a surface", () => {
  const data = memoryDataSource({ sourceId: "lake", tables: { orders: [{ status: "refunded", amount: 6000 }] } });
  const drawAlerts = (doc: PageDocument, alerts = memoryAlerts({ dataSource: data })) => {
    expect(validatePage(doc, analyticsCatalog)).toEqual([]);
    const onAction = vi.fn();
    const onContext = vi.fn();
    render(
      <AlertsProvider alerts={alerts}>
        <SurfaceView surface={pageSurface(doc)} catalog={analyticsCatalog} renderers={analyticsRenderers} onAction={onAction} onContext={onContext} />
      </AlertsProvider>,
    );
    return { alerts, onAction, onContext };
  };

  it("draws the catalog's AlertEditor example, tries it, and stores it only when the person saves", async () => {
    const example = analyticsCatalog.components.AlertEditor!.example as PageDocument["components"][number];
    const { alerts, onAction, onContext } = drawAlerts(page([{ ...example, sql: "SELECT * FROM orders", action: { event: { name: "alert_saved" } } }]));
    expect(screen.getByText(/Proposed by Analyst agent/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Check now" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/is 6,000; it fires above 5,000\. It would be firing now\./));
    expect((await alerts.listAlertRules({})).rules).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Save alert" }));
    await waitFor(() => expect(onAction).toHaveBeenCalled());
    expect(onAction.mock.calls[0]![0]).toMatchObject({ name: "alert_saved", context: { alert: "alert-1", name: "Refunds over plan", version: 1 } });
    expect((await alerts.listAlertRules({})).rules).toHaveLength(1);
    expect(onContext.mock.calls.map((c) => c[1].kind)).toEqual(["alert.tried", "alert.created"]);
  });

  it("lists a source's alerts and sends the one a person asks to edit", async () => {
    const alerts = memoryAlerts({ dataSource: data, rules: [{ id: "r", name: "Refunds over plan", sourceId: "lake", sql: "SELECT * FROM orders", measure: { function: AggregateFunction.SUM, column: "amount" }, comparison: AlertComparison.ABOVE, threshold: 5000, every: "1h" }] });
    const { onAction } = drawAlerts(page([{ id: "alerts", component: "AlertList", sourceId: "lake", action: { event: { name: "edit_alert" } } }]), alerts);
    await screen.findByRole("heading", { name: "Refunds over plan" });
    fireEvent.click(screen.getByRole("button", { name: /^Edit/ }));
    expect(onAction.mock.calls[0]![0]).toMatchObject({ name: "edit_alert", context: { alert: "r", name: "Refunds over plan" } });
  });

  it("says what is missing where there is no alerts backend", () => {
    render(<SurfaceView surface={pageSurface(page([analyticsCatalog.components.AlertList!.example as PageDocument["components"][number]]))} catalog={analyticsCatalog} renderers={analyticsRenderers} />);
    expect(screen.getByRole("note").textContent).toBe("This needs an alerts backend: wrap the page in AlertsProvider.");
  });
});

describe("lineage in a surface", () => {
  const example = analyticsCatalog.components.ColumnLineage!.example as PageDocument["components"][number];

  it("draws the catalog's ColumnLineage example with its column chosen, and tells the agent what a person chooses", () => {
    const doc = page([{ ...example, action: { event: { name: "column_chosen" } } }]);
    expect(validatePage(doc, analyticsCatalog)).toEqual([]);
    const onAction = vi.fn();
    const onContext = vi.fn();
    const onControlsChange = vi.fn();
    render(<SurfaceView surface={pageSurface(doc)} catalog={analyticsCatalog} renderers={analyticsRenderers} onAction={onAction} onContext={onContext} onControlsChange={onControlsChange} />);
    expect(screen.getByText(/^orders_clean.revenue is computed from orders_raw.price and orders_raw.quantity \(price \* quantity\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^orders BIGINT/ }));
    expect(onAction.mock.calls[0]![0]).toMatchObject({ name: "column_chosen", context: { table: "daily_sales", column: "orders" } });
    expect(onContext.mock.calls[0]![1]).toMatchObject({ kind: "column.selected", subject: { table: "daily_sales", column: "orders", upstream: 2, downstream: 0 } });
    expect(onControlsChange).toHaveBeenLastCalledWith("revenue-lineage", { selected: { table: "daily_sales", column: "orders" } });
    expect(screen.getByText(/^daily_sales.orders is limited to rows chosen by orders_clean.status/)).toBeTruthy();
  });

  it("reads a column's lineage from the backend, and says what is missing where there is none", async () => {
    const lineage = memoryLineage({
      lineage: {
        lake: {
          tables: [
            { id: "orders_clean", name: "orders_clean", columns: [{ name: "revenue" }] },
            { id: "daily_sales", name: "daily_sales", columns: [{ name: "revenue" }] },
          ],
          edges: [{ fromTable: "orders_clean", fromColumn: "revenue", toTable: "daily_sales", toColumn: "revenue", derivation: ColumnDerivation.AGGREGATED, expression: "sum(revenue)" }],
        },
      },
    });
    const doc = page([analyticsCatalog.components.ColumnLineageView!.example as PageDocument["components"][number]]);
    expect(validatePage(doc, analyticsCatalog)).toEqual([]);
    const { unmount } = render(
      <LineageProvider lineage={lineage}>
        <SurfaceView surface={pageSurface(doc)} catalog={analyticsCatalog} renderers={analyticsRenderers} />
      </LineageProvider>,
    );
    expect(await screen.findByText(/^daily_sales.revenue is summarised from orders_clean.revenue \(sum\(revenue\)\)/)).toBeTruthy();
    unmount();
    render(<SurfaceView surface={pageSurface(doc)} catalog={analyticsCatalog} renderers={analyticsRenderers} />);
    expect(screen.getByRole("note").textContent).toBe("This needs a lineage backend: wrap the page in LineageProvider.");
  });
});
