import type { ReportDocument } from "@surfaces-ui/document";
import { describe, expect, it } from "vitest";
import { analyticsCatalog } from "./analytics.js";
import { markdownToHtml, reportToHtml } from "./html.js";

const report: ReportDocument = {
  id: "r",
  title: "Findings & next steps",
  subtitle: "For the care team",
  author: "Solutions",
  catalogId: analyticsCatalog.id,
  look: { header: "Riverside <Health>", footer: "Confidential", contents: true },
  blocks: [
    { id: "summary", kind: "heading", text: "Summary" },
    { id: "t1", kind: "text", text: "One in five stays ends in a **readmission**.\nIt is *not* evenly spread.\n\n- Medicaid\n- Uninsured\n\n1. First\n\n## Detail" },
    { id: "f1", kind: "figure", component: "chart", caption: "Rates by factor." },
    { id: "f2", kind: "figure", component: "grid" },
    { id: "f3", kind: "figure", component: "shot", width: "half" },
    { id: "f4", kind: "figure", component: "tile" },
    { id: "b", kind: "break" },
    { id: "method", kind: "heading", text: "Method", level: 2 },
    { id: "again", kind: "heading", text: "Summary" },
  ],
  components: [
    { id: "chart", component: "Chart", sourceId: "page", sql: "SELECT * FROM factors", type: "bar", x: "factor", y: [{ column: "rate", aggregate: "sum" }] },
    { id: "grid", component: "DataGrid", sourceId: "page", sql: "SELECT * FROM factors" },
    { id: "shot", component: "Image", src: "one", alt: "A screen." },
    { id: "tile", component: "Stat", label: "Rate", value: "21.6%" },
  ],
};

describe("reportToHtml", () => {
  it("writes one file with headings to link to, a table, and pictures inside it", async () => {
    const result = await reportToHtml(report, analyticsCatalog, {
      image: (name) => (name === "one" ? { bytes: new Uint8Array([137, 80, 78, 71]), type: "png", width: 400, height: 200 } : undefined),
      snapshot: (_report, component) => (component === "chart" ? { bytes: new Uint8Array([1, 2, 3]), type: "png", width: 720, height: 400 } : undefined),
      rows: () => [
        { factor: "Medicaid <b>", rate: 32.4 },
        { factor: "Uninsured", rate: 30.2 },
      ],
      maxRows: 1,
      dataAsOf: "2026-12-23T12:00:00Z",
    });
    const page = result.file;
    expect(page.startsWith("<!doctype html>")).toBe(true);
    expect(page).toContain("<title>Findings &amp; next steps</title>");
    expect(page).toContain("Solutions \u00B7 Data as of 23 Dec 2026");
    // The contents link to the headings, and two headings with the same words have addresses of their own.
    expect(page).toContain('<a href="#summary">Summary</a>');
    expect(page).toContain('<h2 id="summary">Summary</h2>');
    expect(page).toContain('<h3 id="method">Method</h3>');
    expect(page).toContain('<h2 id="summary-2">Summary</h2>');
    expect(page).toContain("<strong>readmission</strong>");
    expect(page).toContain("<ul><li>Medicaid</li><li>Uninsured</li></ul>");
    expect(page).toContain("<ol><li>First</li></ol>");
    expect(page).toContain("<h5>Detail</h5>");
    expect(page).toContain('<td>Medicaid &lt;b&gt;</td><td class="n">32.4</td>');
    expect(page).toContain("The first 1 of 2 rows.");
    expect(page).toContain('src="data:image/png;base64,AQID"');
    expect(page).toContain('<figure data-width="half"><img src="data:image/png;base64,iVBORw=="');
    expect(page).toContain("<figcaption>Rates by factor.</figcaption>");
    expect(page).toContain("21.6%");
    expect(page).toContain("Riverside &lt;Health&gt; \u00B7 Confidential");
    // Nothing in the file runs, and nothing is fetched.
    expect(page).not.toMatch(/<script|<link|src="http/);
    expect(result.pictured).toEqual([{ block: "f1", component: "Chart" }]);
    expect(result.tabled).toEqual([{ block: "f2", component: "DataGrid", rows: 1, of: 2 }]);
    expect(result.leftOut).toEqual([]);
  });

  it("says what it could only leave a line for", async () => {
    const result = await reportToHtml(report, analyticsCatalog);
    expect(result.leftOut.map((each) => each.block)).toEqual(["f1", "f2", "f3"]);
    expect(result.file).toContain("[Chart, not exported]");
  });
});

describe("markdownToHtml", () => {
  it("writes what documentation needs: code, tables, quotes and links", () => {
    const made = markdownToHtml("Run it:\n\n```sql\nSELECT a < b FROM t;\n```\n\n| Column | Meaning |\n| --- | --- |\n| `los` | Length of stay |\n\n> Synthetic data.\n\nSee [the guide](https://example.com/a?b=1&c=2) and `code`.");
    expect(made).toContain('<pre data-language="sql"><code>SELECT a &lt; b FROM t;</code></pre>');
    expect(made).toContain("<th>Column</th><th>Meaning</th>");
    expect(made).toContain("<td><code>los</code></td><td>Length of stay</td>");
    expect(made).toContain("<blockquote><p>Synthetic data.</p></blockquote>");
    expect(made).toContain('<a href="https://example.com/a?b=1&amp;c=2">the guide</a>');
  });

  it("never lets what is written run", () => {
    const made = markdownToHtml('<script>alert(1)</script> [x](javascript:alert(1)) <img src=x onerror="a()">');
    expect(made).not.toContain("<script");
    expect(made).not.toContain("<img");
    expect(made).not.toContain("href");
  });
});
