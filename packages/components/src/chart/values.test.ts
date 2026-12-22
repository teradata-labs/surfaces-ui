import { Field, Float64, TimestampMillisecond, Utf8 } from "apache-arrow";
import { describe, expect, it } from "vitest";
import { chartValues, chartWords, readValueMap } from "../data/values.js";
import { chartSort } from "./Chart.js";
import { RAW_SPLIT, RAW_X, buildChartOption, chosenPoints } from "./option.js";

const palette = ["#p1", "#p2", "#p3", "#p4", "#p5"];
const tones = { neutral: "#neutral", info: "#info", success: "#success", warning: "#warning", danger: "#danger" };
const { map } = readValueMap({ GOLD: { label: "Gold", tone: "warning" }, SILVER: { label: "Silver", color: 2 }, BRONZE: { label: "Bronze", color: 5 } });
const values = chartValues(map!, palette, tones);

const fields = [new Field("tier", new Utf8()), new Field("day", new TimestampMillisecond()), new Field("total", new Float64())];
const days = ["2026-01-01", "2026-02-01", "2026-03-01"];
// Arrival is BRONZE, SILVER, GOLD; the totals put BRONZE largest.
const rows = ["BRONZE", "SILVER", "GOLD"].flatMap((tier, t) => days.map((day, i) => ({ tier, day: `${day}T00:00:00.000Z`, total: (3 - t) * 10 + i })));
const spec: Record<string, unknown> = { x: "day", splitBy: "tier", stacked: true, series: [{ column: "total", label: "Revenue" }], fields, rows, palette };

type Drawn = { name: string; itemStyle?: { color: string }; areaStyle?: { color: string }; lineStyle?: { color: string } };
const draw = (type: "bar" | "area", extra: Record<string, unknown> = {}) => buildChartOption({ ...spec, type, ...extra } as never) as unknown as { series: Drawn[]; legend: { data?: string[] }; xAxis: { data?: string[] }; dataset: { source: Record<string, unknown>[]; dimensions?: string[] }[] };

describe("readValueMap", () => {
  it("keeps what is usable in the order written and names what is not", () => {
    const read = readValueMap({ A: { label: "a", tone: "success" }, B: { tone: "purple" }, C: { color: 99 }, D: "x", E: { label: "e", tone: "info", color: 2 } });
    expect(Object.keys(read.map!)).toEqual(["A", "B", "C", "E"]);
    expect(read.map!.E).toEqual({ label: "e", tone: "info" });
    expect(read.problems.join(" ")).toMatch(/tone for "B" must be one of neutral, info, success, warning, danger/);
    expect(read.problems.join(" ")).toMatch(/color for "C" must be one of "gray", "red", "orange", "amber", "green", "teal", "blue", "indigo", "purple", "pink", "brown", or a whole number from 1 to 12/);
    expect(read.problems.join(" ")).toMatch(/"D" is not an object/);
  });
  it("never throws on a whole that is not a map", () => {
    expect(readValueMap("GOLD").map).toBeUndefined();
    expect(readValueMap("GOLD").problems).toHaveLength(1);
    expect(readValueMap([1]).map).toBeUndefined();
    expect(readValueMap(undefined)).toEqual({ problems: [] });
  });
});

describe("a values map on the split column", () => {
  it("names the series in words, in the map's colours, in the map's order from the foot up, for bars and areas alike", () => {
    const bars = draw("bar", { values });
    const areas = draw("area", { values });
    for (const option of [bars, areas]) {
      expect(option.series.map((one) => one.name)).toEqual(["Gold", "Silver", "Bronze"]);
    }
    const colour = (one: Drawn) => one.itemStyle?.color;
    expect(bars.series.map(colour)).toEqual(["#warning", "#p2", "#p5"]);
    expect(areas.series.map(colour)).toEqual(bars.series.map(colour));
    expect(areas.series.map((one) => one.areaStyle?.color)).toEqual(["#warning", "#p2", "#p5"]);
  });
  it("puts the words in the rows and keeps the value, so the text reading says the words and a click reports the value", () => {
    const option = draw("bar", { values });
    const gold = option.dataset.find((set) => set.source[0]!.tier === "Gold")!;
    expect(gold.source[0]!.sf_raw_split).toBe("GOLD");
    expect(gold.dimensions).toEqual(["tier", "day", "total"]);
    expect(JSON.stringify(option.dataset.map((set) => set.dimensions))).not.toMatch(/GOLD|sf_raw/);
  });
  it("lists the legend as the bands read, the same for bars and areas", () => {
    const right = (type: "bar" | "area") => draw(type, { values, legend: "right" }).legend.data;
    expect(right("bar")).toEqual(["Bronze", "Silver", "Gold"]);
    expect(right("area")).toEqual(right("bar"));
  });
  it("puts a value the map does not list after the listed ones, in a colour it leaves, whatever else is drawn", () => {
    const partial = chartValues(readValueMap({ GOLD: { label: "Gold", color: 1 } }).map!, palette, tones);
    const one = draw("bar", { values: partial });
    expect(one.series.map((s) => s.name)).toEqual(["Gold", "BRONZE", "SILVER"]);
    // The unlisted take the colours left (not #p1), by their sorted place.
    expect(one.series.map((s) => s.itemStyle?.color)).toEqual(["#p1", "#p2", "#p3"]);
    // The listed value keeps its colour when the others are filtered away, and rows arriving the other way round move nothing.
    const filtered = draw("bar", { values: partial, rows: rows.filter((row) => row.tier !== "BRONZE") });
    expect(filtered.series[0]!.itemStyle?.color).toBe("#p1");
    const flipped = draw("bar", { values: partial, rows: [...rows].reverse() });
    expect(flipped.series.map((s) => [s.name, s.itemStyle?.color])).toEqual(one.series.map((s) => [s.name, s.itemStyle?.color]));
  });
  it("gives the same series the same colour in stacked bars and stacked areas without a map, in one order", () => {
    const bars = draw("bar");
    const areas = draw("area");
    expect(bars.series.map((s) => s.name)).toEqual(["BRONZE", "SILVER", "GOLD"]);
    expect(bars.series.map((s) => s.name)).toEqual(areas.series.map((s) => s.name));
    expect(bars.series.map((s) => [s.name, s.itemStyle?.color])).toEqual(areas.series.map((s) => [s.name, s.itemStyle?.color]));
  });
});

describe("a values map on a category x", () => {
  const categoryFields = [new Field("tier", new Utf8()), new Field("total", new Float64())];
  const bar = [{ tier: "BRONZE", total: 90 }, { tier: "GOLD", total: 10 }, { tier: "SILVER", total: 40 }];
  const draw1 = (extra: Record<string, unknown> = {}) =>
    buildChartOption({ type: "bar", x: "tier", series: [{ column: "total", label: "Revenue" }], fields: categoryFields, rows: bar, palette, sort: "x", ...extra }) as unknown as {
      series: { itemStyle?: { color: (point: { data: Record<string, unknown> }) => string } }[];
      xAxis: { data?: string[] };
      dataset: { source: Record<string, unknown>[] };
    };
  it("writes the words on the axis and in the rows, keeps the value itself, and follows the map's order", () => {
    const ordered = chartValues(readValueMap({ BRONZE: { label: "Bronze" }, SILVER: { label: "Silver" }, GOLD: { label: "Gold" } }).map!, palette, tones);
    const option = draw1({ values: ordered });
    expect(option.xAxis.data).toEqual(["Bronze", "Silver", "Gold"]);
    expect(option.dataset.source.map((row) => [row.tier, row[RAW_X]])).toEqual([["Bronze", "BRONZE"], ["Gold", "GOLD"], ["Silver", "SILVER"]]);
  });
  it("keeps the largest-first order when it is asked for", () => {
    const ordered = chartValues(readValueMap({ GOLD: { label: "Gold" }, SILVER: { label: "Silver" }, BRONZE: { label: "Bronze" } }).map!, palette, tones);
    expect(draw1({ values: ordered, sort: "value" }).xAxis.data).toEqual(["Bronze", "Silver", "Gold"]);
    expect(chartSort({ type: "bar", y: [{ column: "total", aggregate: "sum" }], mapped: true })).toBe("x");
    expect(chartSort({ type: "bar", y: [{ column: "total", aggregate: "sum" }], mapped: true, sort: "value" })).toBe("value");
    expect(chartSort({ type: "bar", y: [{ column: "total", aggregate: "sum" }] })).toBe("value");
  });
  it("colours each bar by its map colour with colorBy category, and the others by what is left", () => {
    const partial = chartValues(readValueMap({ GOLD: { label: "Gold", tone: "warning" }, SILVER: { label: "Silver", color: 3 } }).map!, palette, tones);
    const option = draw1({ values: partial, colorBy: "category" });
    const color = option.series[0]!.itemStyle!.color;
    const colourOf = (tier: string) => color({ data: { tier } });
    expect(colourOf("Gold")).toBe("#warning");
    expect(colourOf("Silver")).toBe("#p3");
    // BRONZE is unlisted: the first free colour.
    expect(colourOf("BRONZE")).toBe("#p1");
  });
  it("finds the chosen bars by their value, not their words", () => {
    const ordered = chartValues(readValueMap({ GOLD: { label: "Gold" } }).map!, palette, tones);
    const option = draw1({ values: ordered, chosenOutline: "#text" });
    expect(chosenPoints(option as unknown as Record<string, unknown>, "tier", ["GOLD"])).toEqual([{ seriesIndex: 0, dataIndex: [1] }]);
  });
});

describe("named colours in a values map", () => {
  const hues = { amber: "#amber", gray: "#gray", orange: "#orange", brown: "#brown" };
  it("reads a name or a slot, and refuses the rest naming the names", () => {
    const read = readValueMap({ A: { color: "amber" }, B: { color: 4 }, C: { color: "yellow" }, D: { color: "#d4a017" }, E: { tone: "info", color: "gray" } });
    expect(read.map).toEqual({ A: { color: "amber" }, B: { color: 4 }, C: {}, D: {}, E: { tone: "info" } });
    expect(read.problems.join(" ")).toMatch(/color for "C" must be one of "gray", "red", "orange", "amber", "green", "teal", "blue", "indigo", "purple", "pink", "brown", or a whole number from 1 to 12/);
    expect(read.problems.join(" ")).toMatch(/"E" has a tone and a color; the tone is used/);
  });
  it("draws a named value in the theme's colour for the name, and a slot as before, in bars and areas alike", () => {
    const named = chartValues(readValueMap({ GOLD: { label: "Gold", color: "amber" }, SILVER: { label: "Silver", color: "gray" }, BRONZE: { label: "Bronze", color: 5 } }).map!, palette, tones, hues);
    expect(named.colors).toEqual({ GOLD: "#amber", SILVER: "#gray", BRONZE: "#p5" });
    for (const type of ["bar", "area"] as const) {
      const option = draw(type, { values: named });
      expect(option.series.map((one) => [one.name, one.itemStyle?.color])).toEqual([["Gold", "#amber"], ["Silver", "#gray"], ["Bronze", "#p5"]]);
    }
  });
  it("colours a category x by name with colorBy", () => {
    const named = chartValues(readValueMap({ BRONZE: { color: "brown" }, GOLD: { color: "amber" } }).map!, palette, tones, hues);
    const option = buildChartOption({ type: "bar", x: "tier", series: [{ column: "total", label: "Revenue" }], fields: [new Field("tier", new Utf8()), new Field("total", new Float64())], rows: [{ tier: "BRONZE", total: 9 }, { tier: "GOLD", total: 1 }], palette, colorBy: "category", values: named } as never) as unknown as { series: { itemStyle: { color: (p: { data: Record<string, unknown> }) => string } }[] };
    expect(option.series[0]!.itemStyle.color({ data: { tier: "BRONZE" } })).toBe("#brown");
    expect(option.series[0]!.itemStyle.color({ data: { tier: "GOLD" } })).toBe("#amber");
  });
  it("leaves a name the theme gave no colour without one", () => {
    expect(chartValues(readValueMap({ A: { color: "amber" } }).map!, palette, tones, {}).colors).toEqual({});
  });
});

describe("codes as words in a chart", () => {
  const areaFields = [new Field("area", new Utf8()), new Field("cell", new Utf8()), new Field("total", new Float64())];
  const areas = [{ area: "URBAN_METRO", cell: "CELL_R1_001", total: 9 }, { area: "SUBURBAN", cell: "CELL_R1_002", total: 4 }, { area: "HIGHWAY", cell: "CELL_R1_003", total: 1 }];
  const wording = (map?: Record<string, unknown>) => chartValues(readValueMap(map).map ?? {}, palette, tones, {}, true);
  const bars = (extra: Record<string, unknown>) => buildChartOption({ type: "bar", series: [{ column: "total", label: "Revenue" }], fields: areaFields, rows: areas, palette, ...extra } as never) as unknown as { xAxis: { data?: string[] }; legend: { data?: string[] }; series: { name: string; itemStyle?: { color: string } }[]; dataset: { source: Record<string, unknown>[] } | { source: Record<string, unknown>[] }[] };
  it("says words on the axis and in the rows, and keeps the code for a click", () => {
    const option = bars({ x: "area", values: wording() });
    expect(option.xAxis.data).toEqual(["Urban metro", "Suburban", "Highway"]);
    const rows = (option.dataset as { source: Record<string, unknown>[] }).source;
    expect(rows.map((row) => [row.area, row[RAW_X]])).toEqual([["Urban metro", "URBAN_METRO"], ["Suburban", "SUBURBAN"], ["Highway", "HIGHWAY"]]);
    expect(JSON.stringify(option.xAxis)).not.toMatch(/URBAN_METRO/);
  });
  it("names the split series, the legend and the rows in words, and keeps the code in the raw column", () => {
    const option = bars({ x: "cell", splitBy: "area", stacked: true, legend: "right", values: wording() });
    expect(option.series.map((one) => one.name).sort()).toEqual(["Highway", "Suburban", "Urban metro"]);
    expect([...(option.legend.data ?? [])].sort()).toEqual(["Highway", "Suburban", "Urban metro"]);
    const sets = option.dataset as { source: Record<string, unknown>[] }[];
    expect(sets.flatMap((set) => set.source.map((row) => row[RAW_SPLIT])).filter((raw) => raw !== undefined && !/^[A-Z_]+$/.test(String(raw)))).toEqual([]);
    // Colours are those of the same chart without words: the words only rename.
    const plain = bars({ x: "cell", splitBy: "area", stacked: true, legend: "right" });
    expect(option.series.map((one) => one.itemStyle?.color)).toEqual(plain.series.map((one) => one.itemStyle?.color));
  });
  it("words the category x of a split chart too, and keeps its code for a click", () => {
    const option = bars({ x: "area", splitBy: "cell", stacked: true, values: wording() });
    const rows = (option.dataset as { source: Record<string, unknown>[] }[]).flatMap((set) => set.source);
    expect([...new Set(rows.map((row) => `${row.area}|${row[RAW_X]}`))].sort()).toEqual(["Highway|HIGHWAY", "Suburban|SUBURBAN", "Urban metro|URBAN_METRO"]);
    // The ids that split it stay as they are, and so do the rows' own x values without the option.
    expect(option.series.map((one) => one.name).sort()).toEqual(["CELL_R1_001", "CELL_R1_002", "CELL_R1_003"]);
    expect([...new Set((bars({ x: "area", splitBy: "cell", stacked: true }).dataset as { source: Record<string, unknown>[] }[]).flatMap((set) => set.source).map((row) => String(row.area)))].sort()).toEqual(["HIGHWAY", "SUBURBAN", "URBAN_METRO"]);
  });
  it("leaves an id with a digit as it is on the same axis", () => {
    const option = bars({ x: "cell", values: wording() });
    expect(option.xAxis.data).toEqual(["CELL_R1_001", "CELL_R1_002", "CELL_R1_003"]);
  });
  it("lets a listed label win over the automatic words, and words the values it leaves unlisted", () => {
    const option = bars({ x: "area", values: wording({ HIGHWAY: { label: "Motorway" } }) });
    expect(option.xAxis.data).toEqual(["Motorway", "Urban metro", "Suburban"]);
    expect(chartWords(wording({ HIGHWAY: { color: "teal" } }), "HIGHWAY")).toBe("Highway");
    expect(chartWords(wording({ HIGHWAY: { label: "Motorway" } }), "HIGHWAY")).toBe("Motorway");
    expect(chartWords(chartValues({}, palette, tones), "URBAN_METRO")).toBeUndefined();
  });
  it("finds the chosen bar by its code, not its words", () => {
    const option = bars({ x: "area", values: wording(), chosenOutline: "#text" });
    expect(chosenPoints(option as unknown as Record<string, unknown>, "area", ["SUBURBAN"])).toEqual([{ seriesIndex: 0, dataIndex: [1] }]);
  });
});
