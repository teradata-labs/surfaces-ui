// @vitest-environment jsdom
import { DataSourceProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { A2UI_VERSION, type SurfaceComponent, applyMessages } from "@surfaces-ui/document";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { SurfaceView, analyticsRenderers } from "./index.js";

afterEach(cleanup);

const dataSource = memoryDataSource({
  tables: {
    stages: [
      { stage: "Created", delay_days: 10, movements: 5 },
      { stage: "Shipped", delay_days: 9, movements: 3 },
    ],
  },
});
const draw = (given: SurfaceComponent[], data: unknown = {}, onContext = vi.fn()) => {
  const components = [{ id: "root", component: "Column", children: given.map((c) => c.id) } as SurfaceComponent, ...given];
  const surface = applyMessages({}, [{ version: A2UI_VERSION, createSurface: { surfaceId: "main", catalogId: analyticsCatalog.id, components, dataModel: data as Record<string, unknown> } }]).main!;
  render(
    <DataSourceProvider dataSource={dataSource}>
      <SurfaceView surface={surface} catalog={analyticsCatalog} renderers={analyticsRenderers} onContext={onContext} />
    </DataSourceProvider>,
  );
  return { onContext };
};
const dependent = (extra: Record<string, unknown> = {}): SurfaceComponent =>
  ({ id: "parts", component: "DataGrid", sourceId: "memory", sql: "SELECT * FROM stages", filters: [{ column: "stage", op: "eq", values: [{ "@path": "/chosen" }] }], ...extra }) as SurfaceComponent;

describe("a component that waits on a choice nobody has made", () => {
  it("says so in the page's own words, and names no column or path to the reader", () => {
    draw([dependent({ emptyMessage: "Choose a supplier to see its parts." })]);
    expect(screen.getByRole("note").textContent).toBe("Choose a supplier to see its parts.");
    expect(document.body.textContent).not.toMatch(/\bstage\b|no value/i);
  });

  it("has a plain sentence of its own when the page gives none", () => {
    draw([dependent({ id: "chart", component: "Chart", type: "bar", x: "stage", y: [{ column: "delay_days", aggregate: "sum" }] })]);
    expect(screen.getByRole("note").textContent).toBe("Make a choice above to see this.");
  });

  it("tells the agent which filter waits on which path, once", async () => {
    const { onContext } = draw([dependent()]);
    await waitFor(() => expect(onContext).toHaveBeenCalled());
    const notes = onContext.mock.calls.filter(([id, note]) => id === "parts" && note.kind === "advice.filter");
    expect(notes).toHaveLength(1);
    expect(notes[0]![1].summary).toContain("stage");
    expect(notes[0]![1].summary).toContain("not an error");
  });
});

describe("filters that cannot be read", () => {
  it("are a plain line to the reader and the reason to the agent", async () => {
    const { onContext } = draw([dependent({ filters: [{ column: "stage", op: "between", values: [1] }] })]);
    expect(screen.getByRole("note").textContent).toBe("This could not be shown right now.");
    await waitFor(() => expect(onContext).toHaveBeenCalled());
    const note = onContext.mock.calls.find(([id, n]) => id === "parts" && n.kind === "advice.filter")![1];
    expect(note.summary).toContain("needs 2 values, but has 1");
  });
});

describe("a query that fails", () => {
  const broken = { id: "chart", component: "Chart", sourceId: "memory", sql: "SELECT * FROM nowhere_at_all", type: "bar", x: "stage", y: [{ column: "delay_days", aggregate: "sum" }] } as SurfaceComponent;

  it("tells the reader one plain sentence, and the agent what the database said", async () => {
    const { onContext } = draw([broken]);
    const alert = await screen.findByRole("alert");
    expect(alert.querySelector(".sf-failure-line")?.textContent).toBe("This could not be shown right now.");
    // The database's own words are one press away, closed, and the query can be asked again.
    expect(alert.querySelector("details")?.open).toBe(false);
    expect(alert.querySelector("details code")?.textContent).toBe(alert.getAttribute("data-error"));
    expect(alert.querySelector("button")?.textContent).toBe("Try again");
    expect(alert.getAttribute("data-error")).toBeTruthy();
    await waitFor(() => expect(onContext.mock.calls.some(([id, note]) => id === "chart" && note.kind === "advice.query")).toBe(true));
    const note = onContext.mock.calls.find(([, n]) => n.kind === "advice.query")![1];
    expect(note.summary).toContain(alert.getAttribute("data-error")!.slice(0, 20));
  });

  it("keeps the words an author gave for it", async () => {
    draw([{ ...broken, errorMessage: "The delay figures are not ready." } as SurfaceComponent]);
    expect((await screen.findByRole("alert")).querySelector(".sf-failure-line")?.textContent).toBe("The delay figures are not ready.");
  });
});
