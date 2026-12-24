// @vitest-environment jsdom
import { DataSourceProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { holdsNothing } from "@surfaces-ui/document";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { SurfaceView, analyticsRenderers } from "./index.js";

afterEach(cleanup);

// A list beside a detail panel: the panel says "Choose a line" until one is chosen, and reads the line then.
const components = (container: "Grid" | "Row", extra: Record<string, unknown> = {}) => ({
  root: { id: "root", component: container, children: ["list", "panel"], ...extra },
  list: { id: "list", component: "Text", text: "The list" },
  panel: { id: "panel", component: "Card", child: "panel-body" },
  "panel-body": { id: "panel-body", component: "Column", children: ["title", "hint", "detail"] },
  title: { id: "title", component: "Text", variant: "h4", text: "Line detail" },
  hint: { id: "hint", component: "Text", text: "Choose a line.", visibleWhen: { path: "/chosen", empty: true } },
  detail: { id: "detail", component: "RowList", sourceId: "memory", sql: "SELECT * FROM lines", rowKey: "id", child: "title", pageSize: 1, visibleWhen: { path: "/chosen", empty: false } },
});

const surface = (container: "Grid" | "Row", chosen: string, extra?: Record<string, unknown>) =>
  ({ surfaceId: "s", catalogId: analyticsCatalog.id, components: components(container, extra), data: { chosen } }) as never;

const draw = (container: "Grid" | "Row", chosen = "", extra?: Record<string, unknown>) =>
  render(
    <DataSourceProvider dataSource={memoryDataSource({ tables: { lines: [{ id: 1 }] } })}>
      <SurfaceView surface={surface(container, chosen, extra)} catalog={analyticsCatalog} renderers={analyticsRenderers} />
    </DataSourceProvider>,
  );

describe("a region that holds nothing yet", () => {
  it("is found by what it shows: words, while a component that reads data waits on a choice", () => {
    const parts = components("Row") as never;
    expect(holdsNothing(parts, "panel", { chosen: "" })).toBe(true);
    expect(holdsNothing(parts, "panel", { chosen: "7" })).toBe(false);
    // Text with nothing waiting is a card with something to say, not an empty one.
    const plain = { card: { component: "Card", child: "text" }, text: { component: "Text" } };
    expect(holdsNothing(plain, "card", {})).toBe(false);
    // A visible control or table is content.
    const control = { card: { component: "Card", child: "go" }, go: { component: "Button" }, wait: { component: "DataGrid", sourceId: "a", visibleWhen: { path: "/x" } } };
    expect(holdsNothing({ ...control, card: { component: "Card", children: ["go", "wait"] } }, "card", {})).toBe(false);
  });

  it("counts a hidden card as waiting when a component inside it reads data, beside a line of words", () => {
    const parts = {
      side: { component: "Column", children: ["hint", "detail-card"] },
      hint: { component: "Text" },
      "detail-card": { component: "Card", child: "detail", visibleWhen: { path: "/chosen", empty: false } },
      detail: { component: "Column", children: ["rows"] },
      rows: { component: "RowList", sourceId: "memory" },
    };
    expect(holdsNothing(parts, "side", { chosen: "" })).toBe(true);
    expect(holdsNothing(parts, "side", { chosen: "7" })).toBe(false);
  });

  it("takes no column of its own in a Grid, and its share goes to the others", () => {
    const { container } = draw("Grid", "", { columns: 2, widths: [2, 1] });
    const grid = container.querySelector<HTMLElement>(".sf-a2-grid")!;
    expect(grid.style.getPropertyValue("--sf-grid-template")).toBe("minmax(0, 2fr)");
    expect(grid.querySelector(".sf-a2-card")!.getAttribute("data-idle")).toBe("true");
  });

  it("takes its column when there is something to show", async () => {
    const { container } = draw("Grid", "1", { columns: 2, widths: [2, 1] });
    await waitFor(() => expect(container.querySelector(".sf-a2-card")).toBeTruthy());
    const grid = container.querySelector<HTMLElement>(".sf-a2-grid")!;
    expect(grid.style.getPropertyValue("--sf-grid-template")).toBe("minmax(0, 2fr) minmax(0, 1fr)");
    expect(container.querySelector(".sf-a2-card")!.hasAttribute("data-idle")).toBe(false);
  });

  it("is marked in a Row, for the stylesheet to give its width to the rest", () => {
    const { container } = draw("Row");
    expect(container.querySelector(".sf-a2-card")!.getAttribute("data-idle")).toBe("true");
    expect(screen.queryByText("Choose a line.")).toBeTruthy();
  });

  it("leaves a grid with nothing idle exactly as it was", () => {
    const { container } = draw("Grid", "1", { columns: 2 });
    expect(container.querySelector<HTMLElement>(".sf-a2-grid")!.hasAttribute("data-widths")).toBe(false);
  });
});
