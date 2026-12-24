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

const listOf = (extra: Record<string, unknown> = {}): SurfaceComponent => ({ id: "parts", component: "RowList", sourceId: "memory", sql: "SELECT * FROM stages", filters: [{ column: "stage", op: "eq", values: [{ "@path": "/chosen" }] }], child: "row", rowKey: "stage", select: { "@path": "/part" }, label: "Parts", ...extra }) as SurfaceComponent;

describe("a list that waits on a choice and is marked required", () => {
  const supplier = { id: "supplier", component: "FilterSelect", label: "Supplier", column: "stage", sourceId: "memory", sql: "SELECT * FROM stages", value: { "@path": "/chosen" }, filters: { "@path": "/filters" } } as SurfaceComponent;
  const page = (heading: string) => [
    { id: "root", component: "Column", children: ["supplier", "heading", "parts", "go", "go-label"] },
    supplier,
    { id: "heading", component: "Text", variant: "h4", text: heading },
    listOf(),
    { id: "row", component: "Text", text: "row" },
    { id: "go", component: "Button", child: "go-label", requires: ["parts"], action: { event: { name: "go" } } },
    { id: "go-label", component: "Text", text: "Go" },
  ] as SurfaceComponent[];
  const drawn = (components: SurfaceComponent[]) => {
    const surface = applyMessages({}, [{ version: A2UI_VERSION, createSurface: { surfaceId: "main", catalogId: analyticsCatalog.id, components, dataModel: { filters: [] } } }]).main!;
    render(
      <DataSourceProvider dataSource={dataSource}>
        <SurfaceView surface={surface} catalog={analyticsCatalog} renderers={analyticsRenderers} />
      </DataSourceProvider>,
    );
  };

  it("names the control it waits on, as a table does", () => {
    drawn(page("Part"));
    expect(screen.getByRole("note").textContent).toBe("Choose supplier first");
  });

  it("is marked once: not again beside a heading that already says it", () => {
    drawn(page("Part from this supplier (required)"));
    const marks = [...document.querySelectorAll(".sf-a2-choice-mark")];
    expect(marks.length).toBe(1);
    expect(marks[0]!.closest(".sf-a2-choice")!.hasAttribute("data-required-above")).toBe(true);
  });

  it("is marked when nothing above says it", () => {
    drawn(page("Part"));
    expect(document.querySelector(".sf-a2-choice[data-choice]:not([data-required-above]) .sf-a2-choice-mark")).not.toBeNull();
  });
});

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

  it("names the control it waits on when that has a label, and never the column or the path", () => {
    const supplier = { id: "supplier", component: "FilterSelect", label: "Supplier (required)", column: "stage", sourceId: "memory", sql: "SELECT * FROM stages", value: { "@path": "/chosen" }, filters: { "@path": "/filters" } } as SurfaceComponent;
    draw([supplier, dependent()], { filters: [] });
    expect(screen.getByRole("note").textContent).toBe("Choose supplier first");
    expect(document.body.textContent).not.toMatch(/\/chosen|\bstage\b/);
  });

  it("names a table whose chosen row it waits on, keeping an acronym's capitals", () => {
    const list = { id: "list", component: "DataGrid", label: "PO lines", sourceId: "memory", sql: "SELECT * FROM stages", rowKey: "stage", select: { "@path": "/chosen" } } as SurfaceComponent;
    draw([list, dependent()]);
    expect(screen.getByRole("note").textContent).toBe("Choose PO lines first");
  });

  it("keeps the page's own words over its own guess", () => {
    const supplier = { id: "supplier", component: "FilterSelect", label: "Supplier", column: "stage", sourceId: "memory", sql: "SELECT * FROM stages", value: { "@path": "/chosen" }, filters: { "@path": "/filters" } } as SurfaceComponent;
    draw([supplier, dependent({ emptyMessage: "Pick a supplier to see its parts." })], { filters: [] });
    expect(screen.getByRole("note").textContent).toBe("Pick a supplier to see its parts.");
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
  const broken = { id: "chart", component: "Chart", sourceId: "memory", sql: "SELECT * FROM nowhere_at_all", type: "bar", x: "stage", y: [{ column: "delay_days", aggregate: "sum" }], title: "Delay" } as SurfaceComponent;

  it("tells the reader one plain sentence, and the agent what the database said", async () => {
    const { onContext } = draw([broken]);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("This could not be shown right now.");
    expect(alert.getAttribute("data-error")).toBeTruthy();
    await waitFor(() => expect(onContext.mock.calls.some(([id, note]) => id === "chart" && note.kind === "advice.query")).toBe(true));
    const note = onContext.mock.calls.find(([, n]) => n.kind === "advice.query")![1];
    expect(note.summary).toContain(alert.getAttribute("data-error")!.slice(0, 20));
  });

  it("holds no room for the drawing it could not make: the line is as tall as the line", async () => {
    draw([broken]);
    const alert = await screen.findByRole("alert");
    expect(alert.getAttribute("style") ?? "").not.toMatch(/min-height/i);
  });

  it("keeps the words an author gave for it", async () => {
    draw([{ ...broken, errorMessage: "The delay figures are not ready." } as SurfaceComponent]);
    expect((await screen.findByRole("alert")).textContent).toBe("The delay figures are not ready.");
  });
});

describe("a Message whose side comes from data", () => {
  it("is validated with a path for `side`, and with `you`", () => {
    expect(analyticsCatalog.validateComponent({ id: "t", component: "Message", speaker: "A", text: "x", side: { "@path": "side" } })).toEqual([]);
    expect(analyticsCatalog.validateComponent({ id: "t", component: "Message", speaker: "A", text: "x", you: "You" })).toEqual([]);
    expect(analyticsCatalog.validateComponent({ id: "t", component: "Message", speaker: "A", text: "x", side: "sideways" })).toEqual([]);
  });

  it("is on the end side when the path holds end, and on the start side for anything else", () => {
    const sideOf = () => document.querySelector(".sf-a2-message")!.getAttribute("data-side");
    draw([{ id: "t", component: "Message", speaker: "You", text: "Hi", side: { "@path": "/s" } } as SurfaceComponent], { s: "end" });
    expect(sideOf()).toBe("end");
    cleanup();
    draw([{ id: "t", component: "Message", speaker: "You", text: "Hi", side: { "@path": "/s" } } as SurfaceComponent], { s: "sideways" });
    expect(sideOf()).toBe("start");
    cleanup();
    draw([{ id: "t", component: "Message", speaker: "You", text: "Hi", you: "You" } as SurfaceComponent]);
    expect(sideOf()).toBe("end");
    cleanup();
    draw([{ id: "t", component: "Message", speaker: "Assistant", text: "Hi", you: "You" } as SurfaceComponent]);
    expect(sideOf()).toBe("start");
  });
});

describe("a createSurface whose reply contract is a condition", () => {
  const make = (contract: unknown) => ({ version: A2UI_VERSION, createSurface: { surfaceId: "s", catalogId: analyticsCatalog.id, components: [{ id: "root", component: "Text", text: "Hi" }], metadata: { extensions: { surfaces_expects: { approve: contract } } } } });

  it("is accepted with if, then and else", () => {
    expect(analyticsCatalog.validateMessage(make({ type: "object", properties: { critical: { type: "boolean" }, ticked: { type: "boolean" } }, if: { properties: { critical: { const: true } } }, then: { required: ["ticked"] } }))).toEqual([]);
  });

  it("names the keywords it takes when it cannot be read, and says the contract alone is left out", () => {
    const issues = analyticsCatalog.validateMessage(make({ type: "object", dependentRequired: { a: ["b"] } }));
    expect(issues).toHaveLength(1);
    expect(issues[0]!.dropped).toBe(true);
    expect(issues[0]!.message).toMatch(/use type, properties, required/);
  });
});

describe("a surface whose theme asks for something that cannot be applied", () => {
  it("draws with the rest of the look, shows the reader nothing, and tells the agent what was left out", async () => {
    const components = [{ id: "root", component: "Text", text: "Quarterly report", variant: "h1" } as SurfaceComponent];
    const surface = applyMessages({}, [
      { version: A2UI_VERSION, createSurface: { surfaceId: "t", catalogId: analyticsCatalog.id, components, metadata: { extensions: { surfaces_theme: { preset: "Sand", typeface: "Papyrus", layout: "editorial", neutral: "#808080" } } } } },
    ]).t!;
    const onContext = vi.fn();
    render(<SurfaceView surface={surface} catalog={analyticsCatalog} renderers={analyticsRenderers} onContext={onContext} />);
    expect(screen.getByText("Quarterly report")).toBeTruthy();
    expect(document.querySelector(".sf-surface-notice")).toBeNull();
    expect(document.querySelector('[data-layout="editorial"]')).toBeTruthy();
    await waitFor(() => expect(onContext).toHaveBeenCalled());
    const [, note] = onContext.mock.calls.find(([, n]) => n.kind === "advice.theme")!;
    expect(note.summary).toMatch(/typeface/);
    expect(note.summary).toMatch(/#808080/);
  });
});
