import type { ReportDocument } from "@surfaces-ui/document";
import { describe, expect, it } from "vitest";
import { analyticsCatalog } from "./analytics.js";
import { reportToDocx } from "./docx.js";

function unzip(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Map<string, string>();
  const decoder = new TextDecoder();
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    const size = view.getUint32(at + 18, true);
    const name = view.getUint16(at + 26, true);
    out.set(decoder.decode(bytes.subarray(at + 30, at + 30 + name)), decoder.decode(bytes.subarray(at + 30 + name, at + 30 + name + size)));
    at += 30 + name + size;
  }
  return out;
}

const PNG = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
const report: ReportDocument = {
  id: "r",
  title: "Findings & next steps",
  subtitle: "For the care team",
  author: "Solutions",
  catalogId: analyticsCatalog.id,
  paper: "letter",
  look: { header: "Riverside <Health>", footer: "Confidential", numbers: true, contents: true },
  blocks: [
    { id: "summary", kind: "heading", text: "Summary" },
    { id: "t1", kind: "text", text: "One in five stays ends in a **readmission**.\nIt is *not* evenly spread.\n\n- Medicaid\n- Uninsured\n\n1. First\n\n## Detail" },
    { id: "f1", kind: "figure", component: "chart", caption: "Rates by factor." },
    { id: "f2", kind: "figure", component: "grid" },
    { id: "f3", kind: "figure", component: "shot", width: "half" },
    { id: "f4", kind: "figure", component: "tile" },
    { id: "b", kind: "break" },
    { id: "method", kind: "heading", text: "Method", level: 2 },
  ],
  components: [
    { id: "chart", component: "Chart", sourceId: "page", sql: "SELECT * FROM factors", type: "bar", x: "factor", y: [{ column: "rate", aggregate: "sum" }] },
    { id: "grid", component: "DataGrid", sourceId: "page", sql: "SELECT * FROM factors" },
    { id: "shot", component: "Image", src: "one", alt: "A screen." },
    { id: "tile", component: "Stat", label: "Rate", value: "21.6%" },
  ],
};

describe("reportToDocx", () => {
  it("writes headings, text, a table, pictures and what each page carries", async () => {
    const result = await reportToDocx(report, analyticsCatalog, {
      image: (name) => (name === "one" ? { bytes: PNG, type: "png", width: 400, height: 200 } : undefined),
      snapshot: (_report, component) => (component === "chart" ? { bytes: new Uint8Array([1, 2, 3]), type: "png", width: 720, height: 400 } : undefined),
      rows: () => [
        { factor: "Medicaid", rate: 32.4 },
        { factor: "Uninsured", rate: 30.2 },
      ],
      dataAsOf: "2026-12-23T12:00:00Z",
      charts: "pictures",
    });
    const files = unzip(result.file);
    const doc = files.get("word/document.xml")!;
    expect(doc).toContain('<w:pStyle w:val="Title"/>');
    expect(doc).toContain("Findings &amp; next steps");
    expect(doc).toContain("Solutions \u00B7 Data as of 23 Dec 2026");
    expect(doc).toContain('<w:pStyle w:val="Heading1"/>');
    expect(doc).toContain('<w:pStyle w:val="Heading2"/>');
    // Bold and italic are runs; a line break inside a paragraph is one paragraph; lists are numbered paragraphs.
    expect(doc).toMatch(/<w:b\/><\/w:rPr><w:t xml:space="preserve">readmission<\/w:t>/);
    expect(doc).toContain("It is ");
    expect(doc.match(/<w:numId w:val="1"\/>/g)).toHaveLength(2);
    expect(doc.match(/<w:numId w:val="2"\/>/g)).toHaveLength(1);
    expect(doc).toContain("<w:tbl>");
    expect(doc).toContain("32.4");
    expect(doc.match(/<w:drawing>/g)).toHaveLength(2);
    expect(doc).toContain('<w:br w:type="page"/>');
    expect(doc).toContain('<w:pgSz w:w="12240" w:h="15840"/>');
    expect(doc).toContain("21.6%");
    expect(files.get("word/header1.xml")).toContain("Riverside &lt;Health&gt;");
    expect(files.get("word/footer1.xml")).toContain(" NUMPAGES ");
    const rels = files.get("word/_rels/document.xml.rels")!;
    for (const [, id] of doc.matchAll(/r:(?:embed|id)="(rId\d+)"/g)) expect(rels).toContain(`Id="${id}"`);
    expect([...files.keys()][0]).toBe("[Content_Types].xml");
    expect(result.pictured).toEqual([{ block: "f1", component: "Chart" }]);
    expect(result.tabled).toEqual([{ block: "f2", component: "DataGrid", rows: 2, of: 2 }]);
    expect(result.leftOut).toEqual([]);
  });

  it("says what it could only leave a line for", async () => {
    const result = await reportToDocx(report, analyticsCatalog);
    expect(result.leftOut.map((each) => each.block)).toEqual(["f1", "f2", "f3"]);
    expect(unzip(result.file).get("word/document.xml")).toContain("[Chart, not exported]");
  });

  it("writes a plain chart as a chart of Word's own, with its numbers in a workbook inside the file", async () => {
    const result = await reportToDocx(report, analyticsCatalog, {
      snapshot: () => ({ bytes: new Uint8Array([1, 2, 3]), type: "png", width: 720, height: 400 }),
      rows: () => [
        { factor: "Uninsured", rate: 30.2 },
        { factor: "Medicaid", rate: 32.4 },
        { factor: "Medicaid", rate: 1 },
      ],
    });
    expect(result.charted).toEqual([{ block: "f1", component: "Chart" }]);
    expect(result.pictured).toEqual([]);
    const files = unzip(result.file);
    expect(files.get("word/document.xml")).toContain('<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="rIdChart1"/>');
    expect(files.get("word/_rels/document.xml.rels")).toContain('Id="rIdChart1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="charts/chart1.xml"');
    expect(files.get("[Content_Types].xml")).toContain('<Override PartName="/word/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>');
    expect(files.get("[Content_Types].xml")).toContain('<Default Extension="xlsx"');
    const chart = files.get("word/charts/chart1.xml")!;
    // Summed for each factor, largest first.
    expect(chart).toContain('<c:barChart><c:barDir val="col"/>');
    expect(chart).toContain('<c:pt idx="0"><c:v>Medicaid</c:v></c:pt><c:pt idx="1"><c:v>Uninsured</c:v></c:pt>');
    expect(chart).toContain('<c:pt idx="0"><c:v>33.4</c:v></c:pt><c:pt idx="1"><c:v>30.2</c:v></c:pt>');
    expect(files.get("word/charts/_rels/chart1.xml.rels")).toContain("../embeddings/Microsoft_Excel_Sheet1.xlsx");
    expect(files.has("word/embeddings/Microsoft_Excel_Sheet1.xlsx")).toBe(true);
  });
});
