import { describe, expect, it } from "vitest";
import { toElements } from "./markup.js";

describe("toElements", () => {
  it("writes a component as its tag, each prop as an attribute", () => {
    const html = toElements([{ id: "c", component: "DataGrid", sourceId: "page", sql: "SELECT * FROM t", height: 320, plain: true, filters: { "@path": "/filters" }, label: `It's "ours" & theirs` }], { root: "c", width: 400 });
    expect(html).toBe(`<sf-data-grid source-id="page" sql="SELECT * FROM t" height="320" plain filters='{"@path":"/filters"}' label="It's &quot;ours&quot; &amp; theirs"></sf-data-grid>`);
  });

  it("wraps a long tag, and escapes a quote inside JSON", () => {
    const html = toElements([{ id: "root", component: "Chart", y: [{ column: "n", label: "It's" }], sql: "SELECT a_long_column, another_long_column FROM a_long_table_name" }]);
    expect(html.split("\n")[0]).toBe("<sf-chart");
    expect(html).toContain(`y='[{"column":"n","label":"It&#39;s"}]'`);
    expect(html.endsWith("></sf-chart>")).toBe(true);
  });

  it("gives a component that holds others no tag, and writes what it holds", () => {
    const html = toElements([
      { id: "root", component: "Row", children: ["a"] },
      { id: "a", component: "Divider" },
    ]);
    expect(html).toBe("<!-- Row has no element: lay these out with your own HTML and CSS -->\n<div>\n  <sf-divider></sf-divider>\n</div>");
  });
});

describe("toElements, given names no page should hold", () => {
  it("never writes a component's name or an id into the page as markup", () => {
    const html = toElements([
      { id: "root", component: "Row", children: ["a", "b --><script>alert(1)</script>", "c"] },
      { id: "a", component: "x><script>alert(1)</script>" },
      { id: "c", component: "Row --><img src=x onerror=alert(1)>", children: [] },
    ]);
    expect(html.toLowerCase()).not.toContain("<script");
    expect(html.toLowerCase()).not.toContain("<img");
    expect(html).not.toMatch(/--><|-->./);
    expect(html.split("\n").slice(2, 5)).toEqual([
      "  <!-- a is left out: its component's name cannot be an element's -->",
      "  <!-- b -scriptalert(1)/script is not in the surface -->",
      "  <!-- c is left out: its component's name cannot be an element's -->",
    ]);
  });
});
