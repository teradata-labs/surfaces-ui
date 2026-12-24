import { Field, Float64, Utf8 } from "apache-arrow";
import { describe, expect, it } from "vitest";
import { contrast, presets, resolveColors } from "@surfaces-ui/tokens";
import { colourColumn, fitFlow, flowMinHeight, flowNodes, foldSmallNodes, groupSmallNodes, ribbonOpacity } from "./flow.js";
import { flowCrossings, orderFlow } from "./flowOrder.js";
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
  it("colours one column's nodes and their ribbons from the theme where nothing is mapped, and leaves every other node and ribbon neutral", () => {
    const one = draw().series[0]!;
    // The first column has two nodes and the middle one has one, so the first carries the colour: the largest takes the theme's first.
    const ribbon = (source: string, target: string) => (one.links.find((link) => link.source === source && link.target === target) as unknown as { lineStyle?: { color: string; opacity: number } }).lineStyle;
    expect(ribbon("Search", "Self-serve")!.color).toBe("#C21725");
    expect(ribbon("Email", "Self-serve")!.color).toBe("#217BF4");
    expect(ribbon("Self-serve", "Won")).toBeUndefined();
    expect(one.lineStyle).toMatchObject({ color: "#555555", opacity: 0.14 });
    expect(one.emphasis.focus).toBe("adjacency");
    expect(one.blur).toBeDefined();
    expect(one.data.find((node) => node.name === "Search")!.itemStyle!.color).toBe("#C21725");
    expect(one.data.find((node) => node.name === "Won")!.itemStyle!.color).toBe("#555555");
  });
  it("is neutral when no theme colours are given", () => {
    const one = draw({ palette: undefined }).series[0]!;
    expect(one.links.every((link) => (link as { lineStyle?: unknown }).lineStyle === undefined)).toBe(true);
  });
  it("keeps the colour of a mapped node and gives it to the ribbons that reach it, the later column when both ends are mapped", () => {
    const values = { order: ["Search", "Won", "Lost"], labels: {}, colors: { Search: "#0000FF", Won: "#00AA00", Lost: "#AA0000" } };
    const one = draw({ values }).series[0]!;
    const ribbon = (source: string, target: string) => (one.links.find((link) => link.source === source && link.target === target) as unknown as { lineStyle?: { color: string; opacity: number } }).lineStyle;
    expect(ribbon("Search", "Self-serve")).toEqual({ color: "#0000FF", opacity: ribbonOpacity("#0000FF", "#FFFFFF") });
    expect(ribbon("Self-serve", "Won")).toEqual({ color: "#00AA00", opacity: ribbonOpacity("#00AA00", "#FFFFFF") });
    expect(ribbon("Email", "Self-serve")).toBeUndefined();
    expect(one.data.find((node) => node.name === "Email")!.itemStyle!.color).toBe("#555555");
    expect(one.data.find((node) => node.name === "Lost")!.itemStyle!.color).toBe("#AA0000");
  });
  it("puts the nodes of each column in the order that crosses the fewest ribbons, and never lets two labels overlap", () => {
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
  it("asks for a line and its air for each node of the fullest column", () => {
    const few = { series: [{ links: [link("a", "x"), link("b", "y")] }] };
    expect(flowMinHeight(few)).toBe(2 * 28 + 16);
    const many = { series: [{ links: ["a", "b", "c", "d", "e", "f", "g", "h"].map((name) => link(name, "z")) }] };
    expect(flowMinHeight(many)).toBe(8 * 28 + 16);
  });
});

describe("the order of a flow's nodes", () => {
  // Three columns whose natural (largest first) order tangles: each source feeds the middle node that is last in size order.
  const nodes = (spec: Record<string, [number, number]>) => Object.entries(spec).map(([key, [depth, value]]) => ({ key, depth, value }));
  const tangled = {
    nodes: nodes({ A: [0, 50], B: [0, 40], C: [0, 30], X: [1, 60], Y: [1, 40], Z: [1, 20], P: [2, 70], Q: [2, 50] }),
    links: [
      { source: "A", target: "Z", value: 20 },
      { source: "A", target: "X", value: 30 },
      { source: "B", target: "Y", value: 40 },
      { source: "C", target: "X", value: 30 },
      { source: "X", target: "Q", value: 50 },
      { source: "X", target: "P", value: 10 },
      { source: "Y", target: "P", value: 40 },
      { source: "Z", target: "P", value: 20 },
    ],
  };
  it("crosses fewer ribbons than the largest-first order", () => {
    const start = new Map(tangled.nodes.map((node) => [node.key, [...tangled.nodes].filter((other) => other.depth === node.depth).sort((a, b) => b.value - a.value).indexOf(node)]));
    const before = flowCrossings(tangled.nodes, tangled.links, start);
    const after = flowCrossings(tangled.nodes, tangled.links, orderFlow(tangled.nodes, tangled.links));
    expect(before).toBeGreaterThan(0);
    expect(after).toBeLessThan(before);
  });
  it("finds an order with no crossing where one exists, and gives the same order for the same flows", () => {
    const flows = [
      { source: "a", target: "y", value: 5 },
      { source: "b", target: "x", value: 9 },
      { source: "c", target: "z", value: 4 },
    ];
    const list = nodes({ a: [0, 5], b: [0, 9], c: [0, 4], x: [1, 9], y: [1, 5], z: [1, 4] });
    const order = orderFlow(list, flows);
    expect(flowCrossings(list, flows, order)).toBe(0);
    expect([...orderFlow(list, flows)]).toEqual([...order]);
  });
  it("counts a ribbon that passes over a column against the nodes there", () => {
    const list = nodes({ a: [0, 5], b: [0, 5], m: [1, 5], z: [2, 5], y: [2, 5] });
    // a reaches z across the middle column while b goes through m to y: ordering z above y puts them in step.
    const flows = [{ source: "a", target: "z", value: 5 }, { source: "b", target: "m", value: 5 }, { source: "m", target: "y", value: 5 }];
    expect(flowCrossings(list, flows, orderFlow(list, flows))).toBe(0);
  });
  it("draws a sankey with its nodes in that order", () => {
    const rowsOf = tangled.links.map((link) => ({ from: link.source, to: link.target, n: link.value }));
    const option = buildChartOption({ type: "sankey", x: "from", splitBy: "to", series, fields, rows: rowsOf, marks: { ink } }) as unknown as Sankey;
    const names = option.series[0]!.data.map((node) => node.name);
    const place = new Map(names.map((name, index) => [name, index]));
    const drawn = flowCrossings(tangled.nodes, tangled.links, place);
    expect(drawn).toBe(flowCrossings(tangled.nodes, tangled.links, orderFlow(tangled.nodes, tangled.links)));
  });
});

describe("ribbon colour", () => {
  it("is made solid enough to reach 3:1 against the ground, never past the most that leaves overlaps legible", () => {
    for (const color of ["#C21725", "#217BF4", "#079390", "#E8B100"]) {
      const opacity = ribbonOpacity(color, "#FFFFFF");
      expect(opacity).toBeGreaterThanOrEqual(0.38);
      expect(opacity).toBeLessThanOrEqual(0.62);
    }
    expect(ribbonOpacity("#C21725", "#FFFFFF")).toBeLessThan(ribbonOpacity("#E8B100", "#FFFFFF"));
    expect(ribbonOpacity("#C21725")).toBe(0.38);
  });
  it("is carried by the middle column of three when it has a colour for each node, else the column with fewest nodes", () => {
    const list = (counts: number[]) => counts.flatMap((count, depth) => Array.from({ length: count }, (_, i) => ({ key: `${depth}-${i}`, name: `${depth}-${i}`, depth, value: 1 })));
    expect(colourColumn(list([5, 6, 4]), 8)).toBe(1);
    expect(colourColumn(list([5, 12, 4]), 8)).toBe(2);
    expect(colourColumn(list([6, 3]), 8)).toBe(1);
    expect(colourColumn(list([12, 14]), 8)).toBeUndefined();
    expect(colourColumn(list([4]), 8)).toBeUndefined();
  });
});

describe("folding small nodes", () => {
  it("says how many nodes were gathered", () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ source: `S${i}`, target: "T", value: i === 0 ? 900 : 3 }));
    expect(foldSmallNodes(many, "Other").folded).toBeGreaterThan(1);
    expect(foldSmallNodes(links, "Other").folded).toBe(0);
  });
});
