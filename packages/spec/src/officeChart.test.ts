import { describe, expect, it } from "vitest";
import { officeChartData, officeChartWorkbook, officeChartXml, type OfficeChartData } from "./officeChart.js";

const rows = [
  { payer: "Medicare", ward: "A", stays: 10, cost: "1,200" },
  { payer: "Medicaid", ward: "A", stays: 30, cost: "300" },
  { payer: "Medicaid", ward: "B", stays: 5, cost: null },
  { payer: null, ward: "B", stays: 2, cost: "50" },
];
const look = { text: "111111", muted: "666666", border: "DDDDDD", series: ["AA0000", "00AA00"], font: "Arial" };
const chart = (props: Record<string, unknown>) => officeChartData({ component: "Chart", sourceId: "page", sql: "SELECT 1", x: "payer", ...props }, rows);

describe("what a chart plots, for an office file", () => {
  it("summarises each x by each measure's aggregate, largest bar first", () => {
    expect(chart({ type: "bar", title: "Stays", y: [{ column: "stays", aggregate: "sum" }, { column: "cost", aggregate: "avg", label: "Mean cost", slot: 3 }, { aggregate: "count" }] })).toEqual({
      kind: "bar",
      title: "Stays",
      categories: ["Medicare", "Medicaid", "(none)"],
      series: [
        { name: "Stays", values: [10, 35, 2] },
        { name: "Mean cost", values: [1200, 300, 50], slot: 3 },
        { name: "Count", values: [1, 2, 1] },
      ],
    });
    expect(chart({ type: "bar", sort: "x", horizontal: true, y: [{ column: "stays", aggregate: "max" }] })).toMatchObject({ categories: ["Medicare", "Medicaid", "(none)"], series: [{ values: [10, 30, 2] }], horizontal: true });
    expect(chart({ type: "pie", y: [{ column: "ward", aggregate: "count_distinct" }] })).toMatchObject({ kind: "pie", categories: ["Medicaid", "Medicare", "(none)"], series: [{ values: [2, 1, 1] }] });
  });

  it("makes a series of each value of splitBy, and stacks them when asked", () => {
    expect(chart({ type: "area", stacked: true, splitBy: "ward", y: [{ column: "stays", aggregate: "sum" }] })).toEqual({
      kind: "area",
      categories: ["Medicare", "Medicaid", "(none)"],
      series: [
        { name: "A", values: [10, 30, null] },
        { name: "B", values: [null, 5, 2] },
      ],
      stacked: true,
    });
  });

  it("plots rows as they are where each x has one, and numbers in their own order", () => {
    const made = officeChartData({ type: "line", x: "year", y: [{ column: "rate" }] }, [{ year: 2025, rate: 3 }, { year: 2023, rate: 1 }, { year: 2024, rate: "2" }]);
    expect(made).toMatchObject({ categories: ["2023", "2024", "2025"], series: [{ name: "Rate", values: [1, 2, 3] }] });
  });

  it("groups dates by the month, quarter or year itself, in the order of time", () => {
    const sales = [
      { at: "2025-03-14T10:00:00", amount: 5 },
      { at: "2025-01-01", amount: 10 },
      { at: new Date("2025-01-20T00:00:00Z"), amount: 2 },
      { at: "2024-12-31", amount: 7 },
      { at: null, amount: 100 },
    ];
    const by = (xGrain: string, y: Record<string, unknown> = { column: "amount", aggregate: "sum" }) => officeChartData({ type: "line", x: "at", xGrain, y: [y] }, sales);
    expect(by("month")).toMatchObject({ categories: ["Dec 2024", "Jan 2025", "Mar 2025"], series: [{ name: "Amount", values: [7, 12, 5] }] });
    expect(by("quarter")).toMatchObject({ categories: ["Q4 2024", "Q1 2025"], series: [{ values: [7, 17] }] });
    expect(by("year")).toMatchObject({ categories: ["2024", "2025"], series: [{ values: [7, 17] }] });
    expect(by("week")).toMatchObject({ categories: ["30 Dec 2024", "20 Jan 2025", "10 Mar 2025"] });
    // A row for each month already, as a document's own table holds them: plotted as they are.
    expect(officeChartData({ type: "line", x: "month", xGrain: "month", y: [{ column: "revenue" }] }, [{ month: "2025-02-01", revenue: 2 }, { month: "2025-01-01", revenue: 1 }])).toMatchObject({ categories: ["Jan 2025", "Feb 2025"], series: [{ values: [1, 2] }] });
    // More than one row in a month and nothing to summarise them by: still not a chart here.
    expect((by("month", { column: "amount" }) as { why: string }).why).toContain("not summarised");
  });

  it("writes a few bars with their amounts, and axis numbers short above ten thousand", () => {
    const sales = [{ region: "South", revenue: 2_800_000 }, { region: "East", revenue: 1_400_000 }];
    const made = (props: Record<string, unknown> = {}) => officeChartData({ type: "bar", x: "region", y: [{ column: "revenue", aggregate: "sum" }], ...props }, sales) as OfficeChartData;
    const xml = officeChartXml(made(), look, "rId1");
    expect(xml).toContain('<c:showVal val="1"/>');
    expect(xml).toContain("[&gt;=1000000]0.0#,,&quot;M&quot;;[&gt;=10000]0.#,&quot;K&quot;;#,##0.##");
    expect(officeChartXml(made({ yFormat: "currency" }), look, "rId1")).toContain("[&gt;=1000]$0.#,&quot;K&quot;;$#,##0.##");
    expect(officeChartXml(made({ yFormat: "percent" }), look, "rId1")).toContain('formatCode="0.#%"');
    // Asked to go without, stacked, or too many to read: left to the axis.
    expect(officeChartXml(made({ valueLabels: "none" }), look, "rId1")).not.toContain("<c:dLbls>");
    const many = Array.from({ length: 13 }, (_, at) => ({ region: `R${at}`, revenue: at + 1 }));
    expect(officeChartXml(officeChartData({ type: "bar", x: "region", y: [{ column: "revenue", aggregate: "sum" }] }, many) as OfficeChartData, look, "rId1")).not.toContain("<c:dLbls>");
    expect(officeChartXml({ ...made(), kind: "line" }, look, "rId1")).not.toContain("<c:dLbls>");
  });

  it("writes a second figure beside each bar's amount, in the bars' own order", () => {
    const sold = [{ region: "East", revenue: 301_000, margin: 0.412 }, { region: "South", revenue: 599_000, margin: 0.497 }];
    const data = officeChartData({ type: "bar", x: "region", yFormat: "currency", y: [{ column: "revenue", aggregate: "sum" }, { column: "margin", aggregate: "avg", show: "label", format: "percent" }] }, sold) as OfficeChartData;
    // One series: the margin is no bar of its own, and it follows its region when the bars are sorted.
    expect(data.series).toHaveLength(1);
    expect(data.categories).toEqual(["South", "East"]);
    expect(data.beside).toEqual({ values: [0.497, 0.412], format: "percent" });
    const xml = officeChartXml(data, look, "rId1");
    expect(xml).toContain('<c:dLbl><c:idx val="0"/>');
    expect(xml).toContain("<a:t>$599K \u00B7 49.7%</a:t>");
    expect(xml).toContain("<a:t>$301K \u00B7 41.2%</a:t>");
    // Split or stacked bars have no one amount to write it beside.
    expect((officeChartData({ type: "bar", x: "region", splitBy: "region", y: [{ column: "revenue", aggregate: "sum" }, { column: "margin", aggregate: "avg", show: "label" }] }, sold) as OfficeChartData).beside).toBeUndefined();
  });

  it("says why a chart has no editable form", () => {
    const why = (props: Record<string, unknown>) => (chart(props) as { why: string }).why;
    expect(why({ type: "scatter", y: [{ column: "stays" }] })).toContain("scatter");
    expect(why({ type: "bar", y: [{ column: "stays" }] })).toContain("not summarised");
    expect(why({ type: "bar", xBins: 5, y: [{ column: "stays", aggregate: "sum" }] })).toContain("buckets");
    expect(why({ type: "bar", xGrain: "month", y: [{ column: "stays", aggregate: "sum" }] })).toContain('"Medicare" is not a date');
    expect(why({ type: "bar", xGrain: "hour", y: [{ column: "stays", aggregate: "sum" }] })).toContain("by the hour");
    expect(why({ type: "bar", y: [{ expression: "a / b", terms: {} }] })).toContain("calculation");
    expect(why({ type: "bar", y: [{ column: "stays", aggregate: "sum" }, { column: "cost", aggregate: "sum", axis: "right" }] })).toContain("two scales");
    expect(why({ type: "bar", y: [{ column: "stays", aggregate: "sum", type: "line" }] })).toContain("different forms");
    expect(why({ type: "bar", y: [{ column: "stays", aggregate: "percentile" }] })).toContain("percentile");
    expect(why({ type: "bar", filters: [{ column: "ward" }], y: [{ column: "stays", aggregate: "sum" }] })).toContain("filtered");
    expect(why({ type: "bar", x: "nothing", y: [{ column: "stays", aggregate: "sum" }] })).toContain('no column "nothing"');
    expect((officeChartData({ type: "bar", x: "a", y: [{ column: "b", aggregate: "sum" }] }, []) as { why: string }).why).toContain("no rows");
  });
});

describe("a chart as an office file keeps it", () => {
  const data = { kind: "bar" as const, title: "Stays & <more>", categories: ["A & B", "C"], series: [{ name: "Stays", values: [1.5, null] }, { name: "Cost", values: [2, 3], slot: 1 }], stacked: true, horizontal: true, yTitle: "Count" };

  it("is well-formed, names its workbook's cells, and carries the numbers itself", () => {
    const xml = officeChartXml(data, look, "rId1");
    // Every element that opens closes, in order.
    const open: string[] = [];
    for (const [, close, name, rest] of xml.slice(xml.indexOf("\n") + 1).matchAll(/<(\/?)([A-Za-z:0-9]+)([^<>]*)>/g)) {
      if (rest!.endsWith("/")) continue;
      if (close) expect(open.pop()).toBe(name);
      else open.push(name!);
    }
    expect(open).toEqual([]);
    expect(xml).toContain('<c:barDir val="bar"/><c:grouping val="stacked"/>');
    expect(xml).toContain('<c:overlap val="100"/>');
    expect(xml).toContain("<a:t>Stays &amp; &lt;more&gt;</a:t>");
    expect(xml).toContain('<c:f>Sheet1!$A$2:$A$3</c:f><c:strCache><c:ptCount val="2"/><c:pt idx="0"><c:v>A &amp; B</c:v></c:pt>');
    // An empty cell is left out, not written as nothing.
    expect(xml).toContain('<c:f>Sheet1!$B$2:$B$3</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="2"/><c:pt idx="0"><c:v>1.5</c:v></c:pt></c:numCache>');
    // The second series asked for the first colour.
    expect(xml.match(/<c:spPr><a:solidFill><a:srgbClr val="AA0000"\/>/g)).toHaveLength(2);
    expect(xml).toContain('<c:scaling><c:orientation val="maxMin"/></c:scaling>');
    expect(xml).toContain('<c:externalData r:id="rId1">');
    expect(xml).toContain("<c:legend>");
    expect(officeChartXml({ kind: "pie", categories: ["a", "b"], series: [{ name: "n", values: [1, 2] }] }, look, "rId1")).toContain('<c:pieChart><c:varyColors val="1"/>');
    expect(officeChartXml({ kind: "line", categories: ["a"], series: [{ name: "n", values: [1] }] }, look, "rId1")).not.toContain("<c:legend>");
  });

  it("keeps its numbers in a sheet: categories down the first column, a series in each column after", () => {
    const sheet = new Map(officeChartWorkbook(data)).get("xl/worksheets/sheet1.xml")!;
    expect(sheet).toContain('<c r="B1" t="inlineStr"><is><t xml:space="preserve">Stays</t></is></c><c r="C1" t="inlineStr">');
    expect(sheet).toContain('<row r="2"><c r="A2" t="inlineStr"><is><t xml:space="preserve">A &amp; B</t></is></c><c r="B2"><v>1.5</v></c><c r="C2"><v>2</v></c></row>');
    expect(sheet).toContain('<row r="3"><c r="A3" t="inlineStr"><is><t xml:space="preserve">C</t></is></c><c r="C3"><v>3</v></c></row>');
  });
});
