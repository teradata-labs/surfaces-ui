import type { ReportDocument } from "@surfaces-ui/document";
import { describe, expect, it } from "vitest";
import { analyticsCatalog } from "./analytics.js";
import { reportToMarkdown } from "./markdown.js";

const report: ReportDocument = {
  id: "r",
  title: "Findings & next steps",
  subtitle: "For the care team",
  author: "Solutions",
  catalogId: analyticsCatalog.id,
  look: { footer: "Confidential", contents: true },
  blocks: [
    { id: "summary", kind: "heading", text: "Summary" },
    { id: "t1", kind: "text", text: "One in five stays ends in a **readmission**.\n\n## Detail\n\n```sql\n# not a heading\nSELECT 1;\n```" },
    { id: "f1", kind: "figure", component: "chart", caption: "Rates by factor." },
    { id: "f2", kind: "figure", component: "grid" },
    { id: "f3", kind: "figure", component: "shot" },
    { id: "f4", kind: "figure", component: "tile" },
    { id: "b", kind: "break" },
    { id: "method", kind: "heading", text: "Method & data", level: 2 },
  ],
  components: [
    { id: "chart", component: "Chart", sourceId: "page", sql: "SELECT * FROM factors", type: "bar", x: "factor", y: [{ column: "rate", aggregate: "sum" }] },
    { id: "grid", component: "DataGrid", sourceId: "page", sql: "SELECT * FROM factors" },
    { id: "shot", component: "Image", src: "one", alt: "A screen." },
    { id: "tile", component: "Stat", label: "Rate", value: "21.6%" },
  ],
};

describe("reportToMarkdown", () => {
  it("writes headings, text as it is, a table, and pictures as files beside it", async () => {
    const result = await reportToMarkdown(report, analyticsCatalog, {
      image: (name) => (name === "one" ? { bytes: new Uint8Array([1]), type: "jpeg" } : undefined),
      snapshot: (_report, component) => (component === "chart" ? { bytes: new Uint8Array([1, 2, 3]), type: "png" } : undefined),
      rows: () => [
        { factor: "Medicaid | CHIP", rate: 32.4 },
        { factor: "Uninsured", rate: 30.2 },
      ],
      dataAsOf: "2026-12-23T12:00:00Z",
    });
    const text = result.file;
    expect(text.startsWith("# Findings & next steps\n\n_For the care team_\n\nSolutions \u00B7 Data as of 23 Dec 2026\n")).toBe(true);
    expect(text).toContain("- [Summary](#summary)\n  - [Method & data](#method--data)");
    expect(text).toContain("\n## Summary\n");
    expect(text).toContain("\n### Method & data\n");
    // The text's own headings sit under the report's; a line of code that starts with # is left alone.
    expect(text).toContain("\n##### Detail\n");
    expect(text).toContain("```sql\n# not a heading\nSELECT 1;\n```");
    expect(text).toContain("| Factor | Rate |\n| --- | ---: |\n| Medicaid \\| CHIP | 32.4 |\n| Uninsured | 30.2 |");
    expect(text).toContain("![Rates by factor.](images/chart.png)\n\n_Rates by factor._");
    expect(text).toContain("![A screen.](images/one.jpg)");
    expect(text).toContain("**21.6%**  \nRate");
    expect(text).toContain("\n---\n");
    expect(result.pictures.map((each) => each.path)).toEqual(["images/chart.png", "images/one.jpg"]);
    expect(result.pictured).toEqual([{ block: "f1", component: "Chart" }]);
    expect(result.tabled).toEqual([{ block: "f2", component: "DataGrid", rows: 2, of: 2 }]);
    expect(result.leftOut).toEqual([]);
  });

  it("says what it could only leave a line for", async () => {
    const result = await reportToMarkdown(report, analyticsCatalog);
    expect(result.leftOut.map((each) => each.block)).toEqual(["f1", "f2", "f3"]);
    expect(result.file).toContain("_[Chart, not exported]_");
    expect(result.pictures).toEqual([]);
  });
});
