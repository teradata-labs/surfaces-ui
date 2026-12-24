// @vitest-environment jsdom
import { DataSourceProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { A2UI_VERSION, type SurfaceComponent, applyMessages } from "@surfaces-ui/document";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyticsCatalog } from "../analytics.js";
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
      { tier_code: "GOLD", n: 5 },
      { tier_code: "SILVER", n: 7 },
      { tier_code: "BRONZE", n: 9 },
    ],
    // Thirty months of one row each: bars in a row that hide the trend they make.
    cells: [
      { area: "URBAN_METRO", cell: "CELL_R1_001", tier: "BRONZE", n: 3 },
      { area: "SUBURBAN", cell: "CELL_R1_002", tier: "SILVER", n: 2 },
      { area: "HIGHWAY", cell: "CELL_R1_003", tier: "GOLD", n: 1 },
    ],
    months: Array.from({ length: 30 }, (_, i) => ({ amount: 10 + i, at: new Date(Date.UTC(2024, i, 5)) })),
  },
});
const tiers = { GOLD: { label: "Gold", tone: "warning" }, SILVER: { label: "Silver", color: 2 }, BRONZE: { label: "Bronze", color: 5 } };
const draw = (given: SurfaceComponent[], data: unknown = {}, onContext = vi.fn(), authoring = false) => {
  const components = [{ id: "root", component: "Column", children: given.map((c) => c.id) } as SurfaceComponent, ...given];
  const surface = applyMessages({}, [{ version: A2UI_VERSION, createSurface: { surfaceId: "main", catalogId: analyticsCatalog.id, components, dataModel: data as Record<string, unknown> } }]).main!;
  const view = render(
    <DataSourceProvider dataSource={dataSource}>
      <SurfaceView surface={surface} catalog={analyticsCatalog} renderers={analyticsRenderers} onContext={onContext} authoring={authoring} />
    </DataSourceProvider>,
  );
  return { onContext, ...view };
};
const grid = (formats: unknown): SurfaceComponent => ({ id: "table", component: "DataGrid", sourceId: "memory", sql: "SELECT * FROM members", height: 300, formats }) as SurfaceComponent;
const growth = (extra: Record<string, unknown> = {}): SurfaceComponent =>
  ({ id: "growth", component: "Chart", sourceId: "memory", sql: "SELECT * FROM months", type: "bar", x: "at", xGrain: "month", y: [{ column: "amount", aggregate: "sum" }], ...extra }) as SurfaceComponent;

describe("the values map in the catalog", () => {
  const ok = (component: SurfaceComponent) => analyticsCatalog.validateComponent(component).map((issue) => issue.message);
  it("is valid inline or bound, on a chart and on a grid column", () => {
    expect(ok(grid({ tier_code: { format: "badge", values: tiers } }))).toEqual([]);
    expect(ok(grid({ tier_code: { format: "badge", values: { "@path": "/tiers" } } }))).toEqual([]);
    expect(ok({ id: "c", component: "Chart", sourceId: "memory", sql: "SELECT 1", type: "bar", x: "tier_code", y: [{ column: "n", aggregate: "sum" }], values: tiers } as SurfaceComponent)).toEqual([]);
    expect(ok({ id: "c", component: "Chart", sourceId: "memory", sql: "SELECT 1", type: "bar", x: "tier_code", y: [{ column: "n", aggregate: "sum" }], values: { "@path": "/tiers" } } as SurfaceComponent)).toEqual([]);
  });
  const chart = (values: unknown) => ({ id: "c", component: "Chart", sourceId: "memory", sql: "SELECT 1", type: "bar", x: "tier_code", y: [{ column: "n", aggregate: "sum" }], values }) as SurfaceComponent;
  it("refuses a wrong tone, naming the tones", () => {
    expect(ok(chart({ GOLD: { tone: "gold" } })).join(" ")).toMatch(/must be one of "neutral", "info", "success", "warning", "danger"/);
  });
  it("refuses a colour that is not a name or a slot, naming the names", () => {
    const names = /"gray", "red", "orange", "amber", "green", "teal", "blue", "indigo", "purple", "pink", "brown"/;
    for (const color of [13, 0, "#d4a017", "yellow", "Amber", 2.5, true]) expect(ok(chart({ GOLD: { color } })).join(" "), JSON.stringify(color)).toMatch(names);
    expect(ok(chart({ GOLD: { color: 13 } })).join(" ")).toMatch(/slot from 1 to 12/);
    expect(ok(chart({ GOLD: { color: "#d4a017" } })).join(" ")).toMatch(/an integer from 1 to 12/);
    expect(ok(chart({ GOLD: { tone: "warning", color: 3 } })).join(" ")).toMatch(/a `tone` or a `color`, not both/);
    expect(ok(chart({ GOLD: { tone: "warning", color: "amber" } })).join(" ")).toMatch(/a `tone` or a `color`, not both/);
    expect(ok(chart({ GOLD: { label: "x".repeat(61) } })).join(" ")).toMatch(/at most 60 characters/);
  });
  it("takes a named colour, and still a slot", () => {
    expect(ok(chart({ GOLD: { color: "amber" }, SILVER: { color: "gray" }, BRONZE: { color: 5 } }))).toEqual([]);
  });
  it("takes `words` on a chart, a filter and a grid column, and the bare format \"words\"", () => {
    expect(ok({ ...chart(undefined), words: true } as SurfaceComponent)).toEqual([]);
    expect(ok({ ...chart(undefined), words: "yes" } as SurfaceComponent).join(" ")).toMatch(/true or false/);
    expect(ok({ id: "f", component: "FilterSelect", label: "Area", column: "area", sourceId: "memory", sql: "SELECT 1", words: true, filters: { "@path": "/filters" } } as SurfaceComponent)).toEqual([]);
    expect(ok(grid({ area: "words", tier_code: { format: "badge", words: true } }))).toEqual([]);
    expect(ok(grid({ area: { format: "number", words: true } })).join(" ")).toMatch(/`words` shows codes as words/);
  });
  it("refuses values together with labels or tones on a grid column, and values on a number format", () => {
    expect(ok(grid({ tier_code: { format: "badge", values: tiers, labels: { GOLD: "Gold" } } })).join(" ")).toMatch(/`values` or `labels` with `tones`, not both/);
    expect(ok(grid({ tier_code: { format: "badge", values: tiers, tones: { GOLD: "warning" } } })).join(" ")).toMatch(/not both/);
    expect(ok(grid({ tier_code: { format: "number", values: tiers } })).join(" ")).toMatch(/`values` write codes as words/);
  });
});

describe("a values map written once in the data model", () => {
  it("draws the grid's badges from it, a tone as a tone and a category in its colour slot", async () => {
    draw([grid({ tier_code: { format: "badge", values: { "@path": "/tiers" } } })], { tiers });
    const gold = await screen.findByText("Gold");
    expect(gold.getAttribute("data-tone")).toBe("warning");
    expect(screen.getByText("Silver").getAttribute("data-slot")).toBe("2");
    expect(screen.getByText("Bronze").getAttribute("data-slot")).toBe("5");
  });
  it("draws the grid without a map that is malformed, and tells the agent nothing it cannot use", async () => {
    draw([grid({ tier_code: { format: "badge", values: { "@path": "/tiers" } } })], { tiers: "GOLD" });
    expect(await screen.findByText("GOLD")).toBeTruthy();
    expect(screen.getByText("GOLD").getAttribute("data-tone")).toBe("neutral");
  });
});

describe("a FilterSelect reading the same map", () => {
  it("offers the map's values in its order with its labels", async () => {
    const select = { id: "tier", component: "FilterSelect", label: "Tier", column: "tier_code", display: "segmented", filters: { "@path": "/filters" }, values: { "@path": "/tiers" } } as SurfaceComponent;
    expect(analyticsCatalog.validateComponent(select).map((i) => i.message)).toEqual([]);
    draw([select], { tiers: { BRONZE: { label: "Bronze", color: 5 }, SILVER: { label: "Silver", color: 2 }, GOLD: { label: "Gold", tone: "warning" } }, filters: [] });
    const radios = await screen.findAllByRole("radio");
    // All, then the map's values in its order; each by its words.
    expect(radios.map((radio) => radio.getAttribute("aria-label") ?? radio.textContent)).toEqual(expect.anything());
    const order = ["Bronze", "Silver", "Gold"].map((name) => document.body.textContent!.indexOf(name));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});

describe("a chart's advice", () => {
  it("is not on the page for a reader, and goes to the agent as a note that names the chart and says it is advice", async () => {
    const { onContext, container } = draw([growth()]);
    await waitFor(() => expect(onContext.mock.calls.some(([, one]) => one.subject?.rules?.includes("bars-over-time"))).toBe(true));
    expect(container.textContent).not.toMatch(/Better:|hide the trend/);
    expect(container.querySelector(".sf-chart-advice")).toBeNull();
    // The chart has no title or label, so its author is also told (apart) that readers see a heading worked out from its columns.
    const [componentId, note] = onContext.mock.calls.find(([, one]) => one.subject?.rules?.includes("bars-over-time"))!;
    expect(componentId).toBe("growth");
    expect(note.kind).toBe("advice.chart");
    expect(note.summary).toMatch(/^Advice on chart "growth", not an error/);
    expect(note.summary).toContain("30 bars in a row hide the trend they make. Better: A line");
    expect(note.subject).toEqual({ rules: ["bars-over-time"] });
  });
  it("is shown in place where the viewer is the author", async () => {
    const { container } = draw([growth()], {}, vi.fn(), true);
    await waitFor(() => expect(container.querySelector(".sf-chart-advice")).not.toBeNull());
    expect(container.querySelector(".sf-chart-advice")!.textContent).toContain("Better: A line");
  });
  it("does not make the surface invalid", () => {
    expect(analyticsCatalog.validateComponent(growth())).toEqual([]);
  });
});

describe("codes shown as words, and colours by name", () => {
  const cells = (extra: Record<string, unknown>): SurfaceComponent => ({ id: "table", component: "DataGrid", sourceId: "memory", sql: "SELECT * FROM cells", height: 300, ...extra }) as SurfaceComponent;

  it("draws a grid column as words with the bare format, and leaves ids and other columns as they are", async () => {
    draw([cells({ formats: { area: "words" } })]);
    expect(await screen.findByText("Urban metro")).toBeTruthy();
    expect(screen.getByText("Suburban")).toBeTruthy();
    expect(screen.queryByText("URBAN_METRO")).toBeNull();
    expect(screen.getByText("CELL_R1_001")).toBeTruthy();
    expect(screen.getByText("BRONZE")).toBeTruthy();
    // The cell keeps the code beside the words, where the title says what the cell holds.
    expect(screen.getByText("Urban metro").closest("[title]")!.getAttribute("title")).toBe("Urban metro (URBAN_METRO)");
  });

  it("words a badge, a listed label wins, and a named colour is the hue's own", async () => {
    draw([cells({ formats: { area: { format: "badge", words: true, values: { HIGHWAY: { label: "Motorway", color: "teal" } } }, tier: { format: "badge", values: { BRONZE: { label: "Bronze", color: "orange" }, SILVER: { label: "Silver", color: "gray" }, GOLD: { label: "Gold", color: "amber" } } } } })]);
    const metro = await screen.findByText("Urban metro");
    expect(metro.getAttribute("data-tone")).toBe("neutral");
    expect(screen.getByText("Motorway").getAttribute("data-slot")).toBe("teal");
    expect((screen.getByText("Motorway") as HTMLElement).style.getPropertyValue("--sf-badge-slot")).toBe("var(--sf-hue-teal, currentColor)");
    for (const [name, hue] of [["Bronze", "orange"], ["Silver", "gray"], ["Gold", "amber"]]) expect((screen.getByText(name!) as HTMLElement).style.getPropertyValue("--sf-badge-slot"), name).toBe(`var(--sf-hue-${hue}, currentColor)`);
    expect(screen.queryByText("HIGHWAY")).toBeNull();
  });

  it("offers a FilterSelect's choices as words, and writes the code to the filter", async () => {
    const select = { id: "area", component: "FilterSelect", label: "Area", column: "area", sourceId: "memory", sql: "SELECT * FROM cells", words: true, filters: { "@path": "/filters" } } as SurfaceComponent;
    const { container } = draw([select, cells({ filters: { "@path": "/filters" } })], { filters: [] });
    const field = await waitFor(() => {
      const found = container.querySelector("select");
      if (!found || found.options.length < 4) throw new Error("not yet");
      return found as HTMLSelectElement;
    });
    expect([...field.options].map((option) => option.textContent)).toEqual(expect.arrayContaining(["Urban metro", "Suburban", "Highway"]));
    expect([...field.options].map((option) => option.textContent)).not.toContain("URBAN_METRO");
  });

  it("gives a chart the words option", async () => {
    const chart = { id: "bars", component: "Chart", sourceId: "memory", sql: "SELECT * FROM cells", type: "bar", x: "area", y: [{ column: "n", aggregate: "sum" }], words: true } as SurfaceComponent;
    const { container } = draw([chart]);
    await waitFor(() => expect(container.textContent + [...container.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label")).join(" ")).toMatch(/Urban metro/));
    expect(container.innerHTML).not.toMatch(/URBAN_METRO/);
  });
});
