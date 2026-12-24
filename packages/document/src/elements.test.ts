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
