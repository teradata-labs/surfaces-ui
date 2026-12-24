// @vitest-environment jsdom
import { DataSourceProvider } from "@surfaces-ui/components";
import { memoryDataSource } from "@surfaces-ui/data";
import { type PageDocument, pageSurface, validatePage } from "@surfaces-ui/document";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { analyticsCatalog } from "../analytics.js";
import { SurfaceView, analyticsRenderers } from "./index.js";

const ink: Record<string | symbol, unknown> = {};
HTMLCanvasElement.prototype.getContext = (() =>
  new Proxy(ink, {
    get: (target, key) => (key in target ? target[key] : () => ({ width: 0, addColorStop() {} })),
    set: (target, key, value) => ((target[key] = value), true),
  })) as never;

afterEach(cleanup);

// 13 late lines in all, whichever way they are split; 21 lines, of which 9 carry the status "Delayed".
const lines = [
  { scope: "all", country: "UK", late: 8, status: "Delayed" },
  { scope: "all", country: "US", late: 5, status: "Open" },
  { scope: "all", country: "US", late: 0, status: "Delayed" },
];
const dataSource = memoryDataSource({ tables: { lines } });
const sql = "SELECT * FROM lines";

const page = (components: Record<string, unknown>[], data: Record<string, unknown> = {}): PageDocument => ({
  id: "p",
  title: "P",
  catalogId: analyticsCatalog.id,
  components: [{ id: "root", component: "Column", children: components.map((c) => c.id as string) }, ...components] as never,
  data,
});
const draw = (given: PageDocument, onContext?: (id: string, note: { kind: string; summary: string }) => void, valid = true) => {
  if (valid) expect(validatePage(given, analyticsCatalog)).toEqual([]);
  return render(
    <DataSourceProvider dataSource={dataSource}>
      <SurfaceView surface={pageSurface(given)} catalog={analyticsCatalog} renderers={analyticsRenderers} onContext={onContext} />
    </DataSourceProvider>,
  );
};

describe("a measure written once and named three times", () => {
  const measures = { late: { label: "Lines running late", sourceId: "memory", sql, column: "late", aggregate: "sum" } };
  const used = page(
    [
      { id: "figure", component: "Metric", measure: "late" },
      { id: "note", component: "Metric", measure: "late", line: true, label: "late in all" },
      { id: "bars", component: "Chart", sourceId: "memory", sql, type: "bar", x: "scope", y: [{ measure: "late" }], height: 200 },
    ],
    { measures },
  );

  it("shows 13 in the figure, in the line of text and in the bar", async () => {
    const { container } = draw(used);
    await waitFor(() => expect(container.querySelectorAll(".sf-metric .sf-a2-stat-value")).toHaveLength(2));
    await waitFor(() => expect([...container.querySelectorAll(".sf-metric .sf-a2-stat-value")].map((n) => n.textContent)).toEqual(["13", "13"]));
    const [card, line] = [...container.querySelectorAll(".sf-metric")];
    expect(card!.getAttribute("data-line")).toBeNull();
    expect(line!.getAttribute("data-line")).toBe("");
    expect(card!.querySelector(".sf-a2-stat-label")!.textContent).toBe("Lines running late");
    expect(line!.querySelector(".sf-a2-stat-label")!.textContent).toBe("late in all");
    await waitFor(() => expect(container.querySelector("figure[aria-busy='false']")).not.toBeNull());
    // The chart's own table of what it plots, read by a screen reader.
    expect(container.querySelector("figure table")!.textContent).toContain("13");
  });

  it("draws a Metric that spells its definition out exactly as one that names the measure", async () => {
    const spelled = page([{ id: "figure", component: "Metric", sourceId: "memory", sql, column: "late", aggregate: "sum", label: "Lines running late" }]);
    const named = page([{ id: "figure", component: "Metric", measure: "late" }], { measures });
    const [a, b] = [draw(spelled), draw(named)];
    await waitFor(() => expect(a.container.textContent).toContain("13"));
    await waitFor(() => expect(b.container.textContent).toContain("13"));
    expect(a.container.innerHTML).toBe(b.container.innerHTML);
  });

  it("draws a notice for a measure that is not defined, in the place of the figure", async () => {
    const { container } = render(
      <DataSourceProvider dataSource={dataSource}>
        <SurfaceView surface={pageSurface(page([{ id: "figure", component: "Metric", measure: "nope" }]))} catalog={analyticsCatalog} renderers={analyticsRenderers} />
      </DataSourceProvider>,
    );
    expect(container.textContent).toContain('No measure \"nope\"');
  });
});

describe("a figure that names a measure and writes its query as a binding", () => {
  const measures = { late: { label: "Lines running late", sourceId: "memory", sql, column: "late", aggregate: "sum" } };

  it("draws the figure, and says nothing, when the binding holds the measure's own query", async () => {
    const noted: string[] = [];
    const given = page([{ id: "figure", component: "Metric", measure: "late", sourceId: "memory", sql: { "@path": "/sql/lines" } }], { measures, sql: { lines: `${sql} ;` } });
    const { container } = draw(given, (_, note) => noted.push(`${note.kind}: ${note.summary}`));
    await waitFor(() => expect(container.querySelector(".sf-metric .sf-a2-stat-value")?.textContent).toBe("13"));
    expect(container.textContent).not.toContain("already says");
    expect(noted).toEqual([]);
  });
});

describe("a figure that counts a measure its own way", () => {
  const measures = { late: { label: "Lines running late", sourceId: "memory", sql, column: "late", aggregate: "sum" } };
  const given = page([{ id: "figure", component: "Metric", measure: "late", aggregate: "avg" }], { measures });

  it("tells the author, and draws what the measure says: the reader sees the figure, not the fault", async () => {
    const noted: string[] = [];
    // Validation still reports it, for the author and the agent.
    expect(validatePage(given, analyticsCatalog).map((issue) => issue.path)).toEqual(["/figure/aggregate"]);
    const { container } = draw(given, (_, note) => noted.push(`${note.kind}: ${note.summary}`), false);
    await waitFor(() => expect(container.querySelector(".sf-metric .sf-a2-stat-value")?.textContent).toBe("13"));
    expect(container.textContent).not.toContain("already says");
    expect(noted).toHaveLength(1);
    expect(noted[0]).toContain('Metric "figure" (aggregate): Measure "late" already says aggregate another way');
    expect(noted[0]).toContain("the reader does not see it");
  });
});

describe("two figures with one name, worked out differently", () => {
  const split = page(
    [
      { id: "headline", component: "Metric", sourceId: "memory", sql, column: "late", aggregate: "sum", label: "Lines running late" },
      { id: "flow", component: "Chart", sourceId: "memory", sql, type: "bar", x: "status", y: [{ column: "status", aggregate: "count", label: "Lines running late" }], height: 200 },
    ],
    {},
  );

  it("tells the author once and draws what it drew before", async () => {
    const noted: string[] = [];
    const { container, rerender } = draw(split, (_, note) => noted.push(`${note.kind}: ${note.summary}`));
    await waitFor(() => expect(container.textContent).toContain("13"));
    expect(noted.filter((n) => n.startsWith("advice.surface"))).toHaveLength(1);
    const said = noted.find((n) => n.startsWith("advice.surface"))!;
    expect(said).toContain("the reader does not see it");
    expect(said).toContain('"Lines running late" is written as 2 different figures');
    expect(container.textContent).not.toContain("different figures");
    rerender(
      <DataSourceProvider dataSource={dataSource}>
        <SurfaceView surface={pageSurface(split)} catalog={analyticsCatalog} renderers={analyticsRenderers} onContext={(_, note) => noted.push(`${note.kind}: ${note.summary}`)} />
      </DataSourceProvider>,
    );
    expect(noted.filter((n) => n.startsWith("advice.surface"))).toHaveLength(1);
  });
});
