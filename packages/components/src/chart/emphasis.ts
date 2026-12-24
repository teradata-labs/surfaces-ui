import { label as text, numberFormat } from "../locale/locale.js";

/** The theme colour an emphasised mark takes. A tone says how the page wants the beyond-the-line marks read. */
export type EmphasisTone = "warning" | "danger" | "success" | "info";
export type EmphasisDirection = "above" | "below";

/** The tone an emphasised mark takes when the author names none: the theme's alert colour. A `tone` of `success` says that beyond the line is good. */
export const DEFAULT_EMPHASIS_TONE: EmphasisTone = "danger";

/** What a reference line asks of the marks beyond it. */
export interface EmphasisRule {
  /** Where the line sits on the value axis. */
  value: number;
  /** What the line is: "Limit". */
  label?: string;
  direction: EmphasisDirection;
  tone: EmphasisTone;
  /** The place of this line among the chart's `references`. */
  index: number;
}

/** The theme colours emphasis is drawn with: a colour for each tone, and the outline round a point. */
export interface EmphasisPaint {
  tones: Record<EmphasisTone, string>;
  /** The outline of an emphasised point (the theme's text colour). */
  outline: string;
}

/** The reference lines that ask for emphasis: a number on the value axis with `emphasize` given. */
export function emphasisRules(references: readonly { value: number | string; axis?: "y" | "x"; label?: string; emphasize?: EmphasisDirection; tone?: EmphasisTone }[] | undefined): EmphasisRule[] {
  return (references ?? []).flatMap((reference, index) =>
    reference.emphasize && (reference.axis ?? "y") === "y" && typeof reference.value === "number" && Number.isFinite(reference.value)
      ? [{ value: reference.value, ...(reference.label ? { label: reference.label } : {}), direction: reference.emphasize, tone: reference.tone ?? DEFAULT_EMPHASIS_TONE, index }]
      : [],
  );
}

/**
 * True when a chart can emphasise marks beyond a line: bars, lines, areas or points on the left scale, one measure or
 * several, split or not (each mark that passes the line is marked), and stacked bars, where it is the total of a stack that
 * is compared with the line. Parts of a stacked area, or a measure on the right scale, have no one meaning for "beyond the line",
 * so nothing is emphasised and the author is told.
 */
export function canEmphasise(input: { type: string; splitBy?: string; stacked?: boolean; horizontal?: boolean; series: readonly object[] }): boolean {
  if (input.series.length === 0) return false;
  const many = input.series as { type?: string; axis?: string; stack?: string }[];
  const kinds = many.map((one) => one.type ?? input.type);
  if (many.some((one) => one.axis === "right")) return false;
  if (!kinds.every((kind) => kind === "bar" || kind === "line" || kind === "area" || kind === "scatter")) return false;
  const stacked = !!input.stacked || many.some((one) => one.stack !== undefined);
  // Stacked bars are compared by their totals; anything else stacked has no one value to compare.
  return !stacked || (kinds.every((kind) => kind === "bar") && (input.splitBy !== undefined || many.length > 1));
}

/** Whether a value is beyond a rule's line. A value on the line is not beyond it; a missing or non-numeric one never is. */
export function isBeyond(value: unknown, rule: Pick<EmphasisRule, "value" | "direction">): boolean {
  if (value == null || value === "" || typeof value === "boolean") return false;
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return false;
  return rule.direction === "above" ? number > rule.value : number < rule.value;
}

/** The places in a series' values that are beyond a rule's line, in order. Pure: charts, the key line and the reading all use it. */
export function emphasisedIndexes(values: readonly unknown[], rule: Pick<EmphasisRule, "value" | "direction">): number[] {
  return values.flatMap((value, index) => (isBeyond(value, rule) ? [index] : []));
}

/** What a rule found in a chart's rows: how many marks are beyond its line, of how many, and the first few by name. */
export interface EmphasisFact {
  rule: EmphasisRule;
  count: number;
  total: number;
  names: string[];
  /** How many beyond the line are not in `names`. */
  more: number;
  /** What the marks are when the chart knows ("months"); otherwise they are bars or points, or left unnamed. */
  things?: string;
}

/** The most marks named in a sentence; the rest are counted. */
export const EMPHASIS_NAMES = 6;

/** The facts for each rule over a chart's rows (their names, and the first measure's values in the same order). Rows with no value, and the category with no value, are not counted. */
export function emphasisFacts(rows: readonly { name: string; missing?: boolean }[], values: readonly (number | null)[], rules: readonly EmphasisRule[], things?: string): EmphasisFact[] {
  // The category with no value is not one of the marks counted.
  const counted = values.map((value, index) => (rows[index]?.missing ? null : value));
  const total = counted.filter((value) => value !== null).length;
  return rules.map((rule) => {
    const found = emphasisedIndexes(counted, rule);
    return { rule, count: found.length, total, names: found.slice(0, EMPHASIS_NAMES).map((index) => rows[index]?.name ?? ""), more: Math.max(0, found.length - EMPHASIS_NAMES), ...(things ? { things } : {}) };
  });
}

/** A line's value as the chart writes values elsewhere (the tooltip's way), so "900" and "$900.00" match what the reader sees. */
const number = (value: number, write?: (value: number) => string) => (write ? write(value) : numberFormat({ maximumFractionDigits: 2 }).format(value));

/** True when a line's own words already give its value ("Limit: 900 days"), which is then not written twice. */
const says = (rule: Pick<EmphasisRule, "value" | "label">, write?: (value: number) => string) => !!rule.label && (rule.label.includes(String(rule.value)) || rule.label.includes(number(rule.value, write)));

/** The line's name with its value: "Limit 900", or "900" when it has no name; a name that says the value is left as it is. Written on the line itself. */
export function referenceName(rule: Pick<EmphasisRule, "value" | "label">, write?: (value: number) => string): string {
  return !rule.label ? number(rule.value, write) : says(rule, write) ? rule.label : `${rule.label} ${number(rule.value, write)}`;
}

const DETERMINER = /^(the|an?|our|your|its|their|each|every|this|that)\b/i;
const CALENDAR = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun)[a-z]*$/i;

/**
 * The line as a sentence names it: "the target (800 days a month)" for a line called "Target: 800 days a month", "the limit (900)"
 * for "Limit", the value alone for a line with no name. A name that says the value is not given it twice. The first word is
 * written in lower case when it is one capitalised word on its own (not a title ("Service Level"), an acronym ("SLA"), a
 * month or a day), and "the" goes before a name that has no article of its own.
 */
function lineName(rule: Pick<EmphasisRule, "value" | "label">, write?: (value: number) => string): string {
  if (!rule.label) return number(rule.value, write);
  const colon = rule.label.indexOf(": ");
  const name = (colon > 0 ? rule.label.slice(0, colon) : rule.label).trim();
  const detail = colon > 0 ? rule.label.slice(colon + 2).trim() : "";
  const [first = "", second] = name.split(/\s+/);
  const plain = /^[A-Z][a-z]+$/.test(first) && !CALENDAR.test(first) && !(second && /^[A-Z]/.test(second));
  const words = plain ? first.toLowerCase() + name.slice(first.length) : name;
  const named = DETERMINER.test(words) ? words : `the ${words}`;
  const value = number(rule.value, write);
  const said = says(rule, write);
  return detail ? (said ? `${named} (${detail})` : `${named} (${detail}, ${value})`) : said ? named : `${named} (${value})`;
}

/**
 * A reference line as the text beneath a chart names it: its own words with its value in brackets, the value alone when it
 * has no words, and the words alone when they already say the value ("Limit: 900 days" is not "Limit: 900 days (900)").
 * Works for a value on the x axis too (a date, a category).
 */
export function referenceNote(reference: { value: number | string; label?: string }, write?: (value: number) => string): string {
  if (typeof reference.value === "number") return lineName({ value: reference.value, ...(reference.label ? { label: reference.label } : {}) }, write);
  return !reference.label ? String(reference.value) : reference.label.includes(reference.value) ? reference.label : `${reference.label} (${reference.value})`;
}

const directionWord = (rule: Pick<EmphasisRule, "direction">) => text(rule.direction === "above" ? "chart.emphasis.above" : "chart.emphasis.below");

/** What the marks of a monthly axis are called: "months". Other grains leave them unnamed. */
export const periodThings = (grain: string | undefined): string | undefined => (grain === "month" ? text("chart.emphasis.things.month") : undefined);

/** A sentence from a template whose `{things}` may be empty ("4 of 12 are above the limit"): the gap it leaves is closed. */
const say = (key: Parameters<typeof text>[0], values: Record<string, string | number>) => text(key, values).replace(/ {2,}/g, " ");

/** The sentence that says what the emphasis is, under the chart: "4 of 12 bars are above the limit (900)." `shape` is what the marks are. */
export function emphasisKey(fact: EmphasisFact, shape: "bar" | "point", write?: (value: number) => string): string {
  const named = { direction: directionWord(fact.rule), line: lineName(fact.rule, write), count: fact.count, total: fact.total, things: fact.things ?? text(shape === "bar" ? "chart.emphasis.things.bar" : "chart.emphasis.things.point") };
  return say(fact.count === 0 ? "chart.emphasis.none" : "chart.emphasis.key", named);
}

/** The sentence the reading adds: "4 of 12 months are above the limit (900): Mar, Apr, Aug, Nov." The list is bounded. */
export function emphasisSentence(fact: EmphasisFact, write?: (value: number) => string): string {
  const named = { direction: directionWord(fact.rule), line: lineName(fact.rule, write), count: fact.count, total: fact.total, things: fact.things ?? "" };
  if (fact.count === 0) return say("chart.emphasis.none", named);
  const list = fact.names.join(", ") + (fact.more > 0 ? `, ${text("chart.reading.more", { count: fact.more })}` : "");
  return say("chart.emphasis.reading", { ...named, list });
}

/** The count alone, for the line under the chart: "2 of 5 are above the limit (900)." The names are for the reading. */
export function emphasisCount(fact: EmphasisFact, write?: (value: number) => string): string {
  const named = { direction: directionWord(fact.rule), line: lineName(fact.rule, write), count: fact.count, total: fact.total, things: fact.things ?? "" };
  return say(fact.count === 0 ? "chart.emphasis.none" : "chart.emphasis.count", named);
}

/** What the hidden table says beside a row's value when that row is beyond a line: "(above Limit (900))". */
export function emphasisCell(rule: EmphasisRule, write?: (value: number) => string): string {
  return text("chart.emphasis.cell", { direction: directionWord(rule), line: lineName(rule, write) });
}

/** The theme's text-safe tone colour of a rule, and the rich-text style name a label beyond its line is written in. */
export const emphasisStyle = (rule: Pick<EmphasisRule, "index">) => `e${rule.index}`;

/** The rule a value is beyond: the first, in the order the lines were given. */
export const beyondRule = (value: unknown, rules: readonly EmphasisRule[]): EmphasisRule | undefined => rules.find((rule) => isBeyond(value, rule));

/** A value's label, written in the tone of the line it is beyond and bold, else as it was. `style` carries each tone's rich text. */
export function emphasisLabel(rules: readonly EmphasisRule[], words: string, value: unknown): string {
  const rule = beyondRule(value, rules);
  return rule && words !== "" ? `{${emphasisStyle(rule)}|${words}}` : words;
}

/** The rich-text styles a label beyond a line is written in: the line's tone, bold. */
export function emphasisRich(rules: readonly EmphasisRule[], paint: EmphasisPaint, fontSize: number): Record<string, Record<string, unknown>> {
  return Object.fromEntries(rules.map((rule) => [emphasisStyle(rule), { color: paint.tones[rule.tone], fontWeight: 700, fontSize }]));
}

type Series = Record<string, unknown>;

/**
 * A bar's fill where it passes a line: the part beyond the line in the line's tone and the rest in the bar's own colour
 * (a gradient with a hard edge at the line, in the bar's own extent, so grouped, split and sideways bars all draw it).
 * A bar wholly beyond the line (below a lower limit, or past a line at or under zero) is the tone throughout.
 */
function bandedFill(base: unknown, point: { data?: Record<string, unknown>; color?: unknown }, column: string, rules: readonly EmphasisRule[], paint: EmphasisPaint, sideways: boolean): unknown {
  // A series with no colour of its own is drawn in the palette's, which ECharts gives the callback as `color`: a bar must never be left with none.
  const own = (typeof base === "function" ? (base as (point: unknown) => unknown)(point) : base) ?? point.color;
  const value = Number(point.data?.[column]);
  const rule = beyondRule(value, rules);
  if (!rule) return own;
  const tone = paint.tones[rule.tone];
  if (typeof own !== "string" || rule.direction !== "above" || !(rule.value > 0) || !(value > 0)) return tone;
  const edge = (value - rule.value) / value;
  const stops = [{ offset: 0, color: tone }, { offset: edge, color: tone }, { offset: edge, color: own }, { offset: 1, color: own }];
  // The end of a bar is its value: the top of an upright one, the right of one that runs across.
  return sideways ? { type: "linear", x: 1, y: 0, x2: 0, y2: 0, colorStops: stops } : { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: stops };
}

/**
 * Adds the emphasis to a drawn option, and names each emphasised reference line with its value ("Limit 900"). Each
 * bar that passes a line (every series of a split or compound chart) is drawn with the part beyond the line in the line's
 * tone (`bandedFill`) and its value label, where it has one, in that tone and bold (`withBarMarks`); the line itself, the
 * words beneath the chart and the table say it without colour. A point of a line, area or scatter gets a diamond with an outline.
 * Diamonds are silent and out of the tooltip and the text reading, which read the series underneath. Stacked bars are
 * compared by their totals, which carry the tone in their label.
 */
export function withEmphasis(option: Record<string, unknown>, rules: readonly EmphasisRule[], paint: EmphasisPaint | undefined, write?: (value: number) => string, sideways = false): Record<string, unknown> {
  if (rules.length === 0 || !paint) return option;
  const all = option.series as Series[] | undefined;
  if (!all) return option;
  const datasets = (Array.isArray(option.dataset) ? option.dataset : [option.dataset]) as ({ source?: Record<string, unknown>[] } | undefined)[];
  const quiet = (one: Series) => ({ silent: true, animation: false, tooltip: { show: false }, ...(one.xAxisIndex !== undefined ? { xAxisIndex: one.xAxisIndex } : {}), ...(one.yAxisIndex !== undefined ? { yAxisIndex: one.yAxisIndex } : {}) });
  const overlays: Series[] = [];
  const drawn = all.map((one): Series => {
    const encode = one.encode as { x?: string; y?: string } | undefined;
    const source = datasets[(one.datasetIndex as number | undefined) ?? 0]?.source;
    if (one.silent || !encode || !source || one.stack || one.sfMark === "total") return one;
    const [category, column] = sideways ? [encode.y, encode.x] : [encode.x, encode.y];
    if (category === undefined || column === undefined) return one;
    if (one.type === "bar") {
      if (!source.some((row) => beyondRule(row[column], rules))) return one;
      const itemStyle = (one.itemStyle ?? {}) as { color?: unknown };
      // The series' own `color` is what the legend draws its swatch in (a colour that is a function says nothing to it).
      return { ...one, ...(typeof itemStyle.color === "string" ? { color: [itemStyle.color] } : {}), itemStyle: { ...itemStyle, color: (point: { data?: Record<string, unknown>; color?: unknown }) => bandedFill(itemStyle.color, point, column, rules, paint, sideways) } };
    }
    for (const rule of rules) {
      const found = source.filter((row) => isBeyond(row[column], rule));
      if (found.length === 0) continue;
      overlays.push({ ...quiet(one), type: "scatter", name: "", data: found.map((row) => (sideways ? [row[column], row[category]] : [row[category], row[column]])), symbol: "diamond", symbolSize: 13, z: 5, itemStyle: { color: paint.tones[rule.tone], borderColor: paint.outline, borderWidth: 1.5 } });
    }
    return one;
  });
  // The line says what it is and where: "Limit 900". An emphasised reference keeps its place among the others.
  const named = new Map(rules.map((rule) => [rule.index, referenceName(rule, write)]));
  const marked = drawn.map((one) => {
    const line = one.markLine as { data?: Record<string, unknown>[] } | undefined;
    return line?.data ? { ...one, markLine: { ...line, data: line.data.map((item, index) => (named.has(index) ? { ...item, name: named.get(index) } : item)) } } : one;
  });
  return { ...option, series: [...marked, ...overlays] };
}
