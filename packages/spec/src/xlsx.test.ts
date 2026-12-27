import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { documentToXlsx, workbookToXlsx } from "./xlsx.js";

const sales = [
  { category: "Footwear", revenue: 1200, margin: 0.497, live: true },
  { category: "Home & <garden>", revenue: 900, margin: 0.449, live: false },
  { category: "Toys", revenue: 880.5, margin: null, live: true },
];
/** The files of a zip written without compression, by name. */
function read(bytes: Uint8Array): Record<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: Record<string, string> = {};
  const decoder = new TextDecoder();
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    const size = view.getUint32(at + 18, true);
    const name = view.getUint16(at + 26, true);
    out[decoder.decode(bytes.subarray(at + 30, at + 30 + name))] = decoder.decode(bytes.subarray(at + 30 + name, at + 30 + name + size));
    at += 30 + name + size;
  }
  return out;
}

describe("a workbook of a document's data", () => {
  it("writes a sheet with a table of Excel's own for each table, and says what each holds on the first sheet", () => {
    const made = workbookToXlsx([{ name: "sales", rows: sales, sql: "SELECT * FROM sales", source: "lake" }, { name: "Sales", rows: [] }, { name: "a/b[c]:d*e?f\\g and a name far longer than a sheet may carry", rows: [{ "": 1, a: 2, A: 3 }] }], [], { title: "Retail 2025", dataAsOf: "2025-12-31T23:59:59Z" });
    expect(made.sheets).toEqual([
      { name: "About", holds: "about", rows: 3 },
      { name: "sales", holds: "table", rows: 3 },
      // Excel tells sheets apart without their case, and refuses some characters and anything over 31.
      { name: "Sales 2", holds: "table", rows: 0 },
      { name: "a b c d e f g and a name far lo", holds: "table", rows: 1 },
    ]);
    const files = read(made.file);
    expect(files["xl/worksheets/sheet2.xml"]).toContain('<c r="B2"><v>1200</v></c>');
    expect(files["xl/worksheets/sheet2.xml"]).toContain("Home &amp; &lt;garden&gt;");
    expect(files["xl/worksheets/sheet2.xml"]).toContain('<c r="D3" t="b"><v>0</v></c>');
    // A cell with nothing in it is not written.
    expect(files["xl/worksheets/sheet2.xml"]).not.toContain('r="C4"');
    expect(files["xl/tables/table1.xml"]).toContain('ref="A1:D4"');
    expect(files["xl/tables/table1.xml"]).toContain('<tableColumn id="1" name="category"/>');
    // No rows, no table: Excel refuses a table of a heading alone.
    expect(files["xl/worksheets/sheet3.xml"]).not.toContain("tablePart");
    // Headings are filled in and told apart, as a table wants.
    expect(files["xl/tables/table2.xml"]).toContain('name="Column 1"');
    expect(files["xl/tables/table2.xml"]).toContain('name="A 2"');
    expect(files["xl/worksheets/sheet1.xml"]).toContain("SELECT * FROM sales");
    expect(files["xl/worksheets/sheet1.xml"]).toContain("Data as of 31 Dec 2025");
  });

  it("reads a document's queries once each, with a chart sheet whose chart reads that sheet", async () => {
    const asked: string[] = [];
    const chart = (id: string, label: string) => ({ id, component: "Chart", sourceId: "page", sql: "SELECT * FROM sales", type: "bar", x: "category", y: [{ column: "revenue" }], label });
    const deck = { title: "Retail 2025", slides: [{ id: "a", layout: "figure", figure: [chart("by-category", "Revenue by category")] }, { id: "b", layout: "free", canvas: { components: [chart("again", "Revenue's shape"), { id: "t", component: "Table", sourceId: "page", sql: "SELECT * FROM missing" }, { id: "g", component: "Grid", sourceId: "page", sql: "SELECT category FROM sales" }] } }] };
    const made = await documentToXlsx(deck, {
      rows: (_source, sql) => {
        asked.push(sql);
        return sql.includes("missing") ? undefined : sql.startsWith("SELECT category") ? sales.map(({ category }) => ({ category })) : sales;
      },
      look: { series: ["0F6E56"], font: "Cambria" },
    });
    expect(asked).toEqual(["SELECT * FROM sales", "SELECT * FROM missing", "SELECT category FROM sales"]);
    expect(made.leftOut).toEqual([{ component: "t", why: "Its query answered with no rows to read." }]);
    expect(made.sheets.map((sheet) => [sheet.name, sheet.holds])).toEqual([["About", "about"], ["sales", "table"], ["g", "table"], ["Revenue by category chart", "chart"], ["Revenue's shape chart", "chart"]]);
    const files = read(made.file);
    expect(files["xl/charts/chart1.xml"]).toContain("'Revenue by category chart'!$A$2:$A$4");
    expect(files["xl/charts/chart2.xml"]).toContain("'Revenue''s shape chart'!$B$2:$B$4");
    expect(files["xl/charts/chart1.xml"]).not.toContain("externalData");
    expect(files["xl/charts/chart1.xml"]).toContain("0F6E56");
    expect(files["xl/styles.xml"]).toContain("Cambria");
    if (process.env.SURFACES_WRITE_XLSX) writeFileSync(process.env.SURFACES_WRITE_XLSX, made.file);
  });
});
