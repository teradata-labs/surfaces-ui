import { Field, Float64, Utf8 } from "apache-arrow";
import { describe, expect, it } from "vitest";
import { contrast, presets, resolveColors } from "@surfaces-ui/tokens";
import { fitFlow, flowNodes } from "./flow.js";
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
  it("takes a node's colour from the map when it lists it, else the next palette colour in the order of the columns and then the names", () => {
    const nodes = flowNodes(links, { order: ["Won"], labels: { Won: "Closed won" }, colors: { Won: "#00AA00" } }, ["#111111", "#222222", "#333333"]);
    expect(nodes.find((node) => node.key === "Won")).toMatchObject({ name: "Closed won", color: "#00AA00" });
    // First column: Email, Search; second: Self-serve; last: Lost (Won is the map's).
    expect(nodes.map((node) => [node.key, node.color])).toEqual([["Search", "#222222"], ["Self-serve", "#333333"], ["Email", "#111111"], ["Won", "#00AA00"], ["Lost", "#111111"]]);
  });
  it("colours the same nodes alike whatever order the rows arrive in, and gives the nodes of one column different colours", () => {
    const palette = ["#111111", "#222222", "#333333", "#444444"];
    const colours = (flows: typeof links) => Object.fromEntries(flowNodes(flows, undefined, palette).map((node) => [node.key, node.color]));
    expect(colours([...links].reverse())).toEqual(colours(links));
    const first = flowNodes(links, undefined, palette).filter((node) => node.depth === 0).map((node) => node.color);
    expect(new Set(first).size).toBe(first.length);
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
  it("colours each ribbon by the node it leaves, solidly enough to be a colour, and not so solid that crossings do not read, and brings one flow forward when pointed at", () => {
    const one = draw().series[0]!;
    expect(one.lineStyle).toMatchObject({ color: "source", opacity: 0.45 });
    expect(one.emphasis.focus).toBe("adjacency");
    expect(one.blur).toBeDefined();
    expect(one.data.find((node) => node.name === "Search")!.itemStyle!.color).toBe("#217BF4");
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
