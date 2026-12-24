import { Field, Float64, Utf8 } from "apache-arrow";
import { describe, expect, it } from "vitest";
import { contrast, presets, resolveColors } from "@surfaces-ui/tokens";
import { fitFlow, flowMinHeight, flowNodes, groupSmallNodes } from "./flow.js";
import { buildChartOption } from "./option.js";

const links = [
  { source: "Search", target: "Self-serve", value: 30 },
  { source: "Email", target: "Self-serve", value: 10 },
  { source: "Self-serve", target: "Won", value: 25 },
  { source: "Self-serve", target: "Lost", value: 15 },
];
const fields = [new Field("from", new Utf8()), new Field("to", new Utf8()), new Field("n", new Float64())];
const series = [{ column: "n", label: "Orders" }];
const rows = links.map((link) => ({ from: link.source, to: link.target, n: link.value }));
type Sankey = { series: { type: string; data: { name: string; itemStyle?: { color: string }; label: { position: string; backgroundColor?: string } }[]; links: { source: string; target: string; value: number }[]; lineStyle: { color: string; opacity: number }; label: { formatter(point: { name: string }): string }; emphasis: { focus: string }; blur: unknown }[] };
const ink = { text: "#111111", muted: "#555555", surface: "#FFFFFF", empty: "#EEEEEE", edge: "#999999", series: [] };

describe("flowNodes", () => {
  it("puts each node in the column its longest path reaches, and counts what passes through it", () => {
    const nodes = flowNodes(links);
    expect(nodes.map((node) => [node.key, node.depth, node.value])).toEqual([["Search", 0, 30], ["Self-serve", 1, 40], ["Email", 0, 10], ["Won", 2, 25], ["Lost", 2, 15]]);
  });
  it("colours only the nodes the map lists or the page pinned: every other node has no colour, so none can be mistaken for a status", () => {
    const nodes = flowNodes(links, { order: ["Won"], labels: { Won: "Closed won" }, colors: { Won: "#00AA00" } }, { Email: "#123456" });
    expect(nodes.find((node) => node.key === "Won")).toMatchObject({ name: "Closed won", color: "#00AA00" });
    expect(nodes.map((node) => [node.key, node.color])).toEqual([["Search", undefined], ["Self-serve", undefined], ["Email", "#123456"], ["Won", "#00AA00"], ["Lost", undefined]]);
  });
  it("does not loop on a flow back upstream", () => {
    expect(flowNodes([{ source: "A", target: "B", value: 1 }, { source: "B", target: "A", value: 1 }]).map((node) => node.depth).every((depth) => depth < 2)).toBe(true);
  });
});

describe("a sankey's labels", () => {
  it("read at AA on the chip they sit on, in every preset and mode: the name in the text colour, the value in the muted one, both on the surface colour", () => {
    for (const preset of presets) {
      for (const mode of ["light", "dark"] as const) {
        const c = resolveColors(preset[mode], preset.charts[mode]);
        expect(contrast(c.text, c.surface), `${preset.name} ${mode} name`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(c.muted, c.surface), `${preset.name} ${mode} value`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe("a sankey as drawn", () => {
  const draw = (extra = {}) => buildChartOption({ type: "sankey", x: "from", splitBy: "to", series, fields, rows, palette: ["#C21725", "#217BF4", "#079390"], marks: { ink }, ...extra }) as unknown as Sankey;
  it("draws nodes and ribbons in a quiet neutral where nothing is mapped, and lets ribbons that cross be seen and one flow come forward when pointed at", () => {
    const one = draw().series[0]!;
    expect(one.lineStyle).toMatchObject({ color: "#555555", opacity: 0.14 });
    expect(one.emphasis.focus).toBe("adjacency");
    expect(one.blur).toBeDefined();
    expect(one.data.every((node) => node.itemStyle!.color === "#555555")).toBe(true);
    expect(one.links.every((link) => (link as { lineStyle?: unknown }).lineStyle === undefined)).toBe(true);
  });
  it("keeps the colour of a mapped node and gives it to the ribbons that reach it, the later column when both ends are mapped", () => {
    const values = { order: ["Search", "Won", "Lost"], labels: {}, colors: { Search: "#0000FF", Won: "#00AA00", Lost: "#AA0000" } };
    const one = draw({ values }).series[0]!;
    const ribbon = (source: string, target: string) => (one.links.find((link) => link.source === source && link.target === target) as unknown as { lineStyle?: { color: string; opacity: number } }).lineStyle;
    expect(ribbon("Search", "Self-serve")).toEqual({ color: "#0000FF", opacity: 0.38 });
    expect(ribbon("Self-serve", "Won")).toEqual({ color: "#00AA00", opacity: 0.38 });
    expect(ribbon("Email", "Self-serve")).toBeUndefined();
    expect(one.data.find((node) => node.name === "Email")!.itemStyle!.color).toBe("#555555");
    expect(one.data.find((node) => node.name === "Lost")!.itemStyle!.color).toBe("#AA0000");
  });
  it("puts the nodes of each column in one order, largest first, and never lets two labels overlap", () => {
    const one = draw().series[0]!;
    expect(one.data.map((node) => node.name)).toEqual(["Search", "Email", "Self-serve", "Won", "Lost"]);
    expect((one as unknown as { labelLayout: (p: { dataIndex: number }) => Record<string, boolean | string> }).labelLayout({ dataIndex: 2 }).hideOverlap).toBe(true);
  });
  it("names the first column to its left and the last to its right, outside the plot, and the columns between on a chip of the surface colour", () => {
    const positions = Object.fromEntries(draw().series[0]!.data.map((node) => [node.name, node.label]));
    expect(positions.Search).toEqual({ position: "left" });
    expect(positions.Won).toEqual({ position: "right" });
    expect(positions["Self-serve"]).toMatchObject({ position: "right", backgroundColor: "#FFFFFF" });
  });
  it("says what passes through each node beside its name", () => {
    const label = draw().series[0]!.label.formatter;
    expect(label({ name: "Self-serve" })).toBe("{n|Self-serve} {v|40}");
    expect(draw({ unit: "orders", marks: { ink, unit: "orders" } }).series[0]!.label.formatter({ name: "Won" })).toBe("{n|Won} {v|25 orders}");
  });
  it("words and colours nodes by a `values` map, and leaves out flows to themselves", () => {
    const values = { order: ["Won"], labels: { Won: "Closed won" }, colors: { Won: "#00AA00" } };
    const option = draw({ values, rows: [...rows, { from: "Won", to: "Won", n: 9 }] }).series[0]!;
    expect(option.links.map((link) => link.target)).toContain("Closed won");
    expect(option.data.find((node) => node.name === "Closed won")!.itemStyle!.color).toBe("#00AA00");
    expect(option.links).toHaveLength(4);
  });
});

describe("a long tail of small nodes", () => {
  const sources = Array.from({ length: 14 }, (_, i) => `Source ${String(i + 1).padStart(2, "0")}`);
  const tail = sources.flatMap((source, i) => [
    { source, target: "Middle A", value: i === 0 ? 900 : 40 - i },
    { source, target: "Middle B", value: i === 0 ? 300 : 3 },
  ]);
  it("gathers the smallest of a column into one Other, whose flows are the sums of theirs, and keeps the rest and the total", () => {
    const grouped = groupSmallNodes(tail, "Other");
    const names = new Set(grouped.map((link) => link.source));
    expect(names.size).toBeLessThanOrEqual(8);
    expect([...names].some((name) => name.startsWith("Other"))).toBe(true);
    expect(grouped.reduce((sum, link) => sum + link.value, 0)).toBe(tail.reduce((sum, link) => sum + link.value, 0));
    expect(names.has("Source 01")).toBe(true);
  });
  it("leaves a column that has few nodes, and the nodes a map lists, as they are", () => {
    expect(groupSmallNodes(links, "Other")).toBe(links);
    const kept = groupSmallNodes(tail, "Other", (key) => key === "Source 14");
    expect(kept.some((link) => link.source === "Source 14")).toBe(true);
  });
  it("keeps the Other of one column apart from the Other of another", () => {
    const wide = [...tail, ...["C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M"].map((letter) => `End ${letter}`).map((target) => ({ source: "Middle A", target, value: 1 }))];
    const others = new Set(groupSmallNodes(wide, "Other").flatMap((link) => [link.source, link.target]).filter((name) => name.startsWith("Other")));
    expect(others.size).toBe(2);
  });
  it("is how a sankey with 14 sources is drawn: at most eight nodes in a column, every one named", () => {
    const rows = tail.map((link) => ({ from: link.source, to: link.target, n: link.value }));
    const option = buildChartOption({ type: "sankey", x: "from", splitBy: "to", series, fields, rows, marks: { ink } }) as unknown as Sankey;
    expect(option.series[0]!.data.filter((node) => /^Source|^Other/.test(node.name)).length).toBeLessThanOrEqual(8);
    expect(option.series[0]!.data.some((node) => node.name.startsWith("Other"))).toBe(true);
  });
});

describe("fitFlow", () => {
  const stand = (width: number) => {
    const calls: Record<string, unknown>[] = [];
    return { calls, chart: { getOption: () => ({}), convertToPixel: () => 0, getWidth: () => width, setOption: (option: unknown) => calls.push(option as Record<string, unknown>) } };
  };
  const built = buildChartOption({ type: "sankey", x: "from", splitBy: "to", series, fields, rows: [...rows, { from: "Partner referral programme", to: "Self-serve", n: 8 }], marks: { ink } }) as unknown as Record<string, unknown>;
  const measure = (text: string) => text.length * 6;
  const patch = (calls: Record<string, unknown>[]) => (calls[0]!.series as { left: number; right: number; nodeWidth: number; label: { formatter(point: { name: string }): string } }[])[0]!;

  it("keeps whole names on one line where there is room, with the margins the first and last columns need", () => {
    const wide = stand(1200);
    fitFlow(wide.chart, built, { settings: { ink }, measure });
    expect(patch(wide.calls).label.formatter({ name: "Self-serve" })).toBe("{n|Self-serve} {v|48}");
    expect(patch(wide.calls).left).toBeGreaterThan(60);
  });
  it("cuts a long name to its room, and puts the value under the name in a narrow chart, with thinner nodes", () => {
    const narrow = stand(320);
    fitFlow(narrow.chart, built, { settings: { ink }, measure });
    const text = patch(narrow.calls).label.formatter({ name: "Partner referral programme" });
    expect(text).toContain("…");
    expect(text).toContain("\n");
    expect(patch(narrow.calls).nodeWidth).toBe(10);
    expect(patch(narrow.calls).left).toBeLessThanOrEqual(320 * 0.22 + 8 + 12);
  });
});

describe("flowMinHeight", () => {
  const link = (source: string, target: string) => ({ source, target, value: 1 });
  it("asks for no more than the usual height until a column holds more than six nodes, then a line and its air for each", () => {
    const few = { series: [{ links: [link("a", "x"), link("b", "y")] }] };
    expect(flowMinHeight(few)).toBe(0);
    const many = { series: [{ links: ["a", "b", "c", "d", "e", "f", "g", "h"].map((name) => link(name, "z")) }] };
    expect(flowMinHeight(many)).toBe(8 * 28 + 16);
  });
});
