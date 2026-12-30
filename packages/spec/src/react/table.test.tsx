// @vitest-environment jsdom
import { DataSourceProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { A2UI_VERSION, type SurfaceComponent, applyMessages } from "@surfaces-ui/document";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { SurfaceView, analyticsRenderers } from "./index.js";

afterEach(cleanup);

function draw(table: Record<string, unknown>) {
  const surface = applyMessages({}, [
    { version: A2UI_VERSION, createSurface: { surfaceId: "main", catalogId: analyticsCatalog.id } },
    { version: A2UI_VERSION, updateComponents: { surfaceId: "main", components: [{ ...table, id: "root", component: "Table" } as SurfaceComponent] } },
  ]).main!;
  const onProblem = vi.fn();
  const { container } = render(
    <DataSourceProvider dataSource={memoryDataSource({ tables: {} })}>
      <SurfaceView surface={surface} catalog={analyticsCatalog} renderers={analyticsRenderers} onProblem={onProblem} />
    </DataSourceProvider>,
  );
  return { container, onProblem };
}

describe("a Table in a narrow container", () => {
  const wide = {
    columns: ["", "Clean at desktop", "Clean at phone", "Violations"],
    rows: [
      ["Components", "10 of 10", "10 of 10", 0],
      ["Plain HTML", "8 of 10", "6 of 10", 1],
    ],
  };

  it("marks a table of more than three columns to be stacked, with each value beside its heading", () => {
    const { container, onProblem } = draw(wide);
    const region = container.querySelector(".sf-a2-table")!;
    expect(region.hasAttribute("data-stack")).toBe(true);
    const cells = [...container.querySelectorAll("tbody tr")[1]!.querySelectorAll("td")];
    // A column with no heading has no label to show; the others carry theirs.
    expect(cells.map((cell) => cell.querySelector(".sf-a2-table-label")?.textContent ?? null)).toEqual([null, "Clean at desktop", "Clean at phone", "Violations"]);
    expect(cells.map((cell) => cell.querySelector(".sf-a2-table-value")!.textContent)).toEqual(["Plain HTML", "8 of 10", "6 of 10", "1"]);
    expect(cells[3]!.hasAttribute("data-numeric")).toBe(true);
    expect(onProblem).not.toHaveBeenCalled();
  });

  it("keeps the table a table to a screen reader, and reads each heading once", () => {
    const { container } = draw(wide);
    expect(container.querySelector("table")!.getAttribute("role")).toBe("table");
    expect([...container.querySelectorAll("thead, tbody")].map((group) => group.getAttribute("role"))).toEqual(["rowgroup", "rowgroup"]);
    expect([...container.querySelectorAll("tr")].every((row) => row.getAttribute("role") === "row")).toBe(true);
    expect([...container.querySelectorAll("th")].every((heading) => heading.getAttribute("role") === "columnheader")).toBe(true);
    expect([...container.querySelectorAll("td")].every((cell) => cell.getAttribute("role") === "cell")).toBe(true);
    // The copy of a heading beside a value is for the eye only.
    expect([...container.querySelectorAll(".sf-a2-table-label")].every((label) => label.getAttribute("aria-hidden") === "true")).toBe(true);
  });

  it("leaves a table of three columns or fewer as it is", () => {
    const { container } = draw({ columns: ["Region", "Revenue", "Orders"], rows: [["Europe", 1200, 40]] });
    expect(container.querySelector(".sf-a2-table")!.hasAttribute("data-stack")).toBe(false);
    expect(container.querySelector(".sf-a2-table-label")).toBeNull();
    expect(container.querySelector("td")!.textContent).toBe("Europe");
  });
});
