import { label as text, numberFormat } from "../locale/locale.js";

/** The theme colour an emphasised mark takes. A tone says how the page wants the beyond-the-line marks read, never that they are bad. */
export type EmphasisTone = "warning" | "danger" | "success" | "info";
export type EmphasisDirection = "above" | "below";

/** The tone an emphasised mark takes when the author names none: the theme's attention colour, which says "look here" and not "wrong". */
export const DEFAULT_EMPHASIS_TONE: EmphasisTone = "warning";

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

/** The theme colours emphasis is drawn with: a colour for each tone, the stripe laid over it, and the outline round a point. */
export interface EmphasisPaint {
  tones: Record<EmphasisTone, string>;
  /** The colour of the stripes over an emphasised bar (the theme's surface colour). */
  stripe: string;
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
 * True when a chart can emphasise marks beyond a line: one unsplit, unstacked measure on the left scale, drawn as
 * bars, a line, an area or points. With several series, or parts of a total, "beyond the line" has no one meaning,
 * so nothing is emphasised and the author is told.
 */
export function canEmphasise(input: { type: string; splitBy?: string; stacked?: boolean; horizontal?: boolean; series: readonly object[] }): boolean {
  if (input.splitBy || input.stacked || input.series.length !== 1) return false;
  const only = input.series[0] as { type?: string; axis?: string; stack?: string };
  const kind = only.type ?? input.type;
  return !only.stack && only.axis !== "right" && (kind === "bar" || kind === "line" || kind === "area" || kind === "scatter");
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
}

/** The most marks named in a sentence; the rest are counted. */
export const EMPHASIS_NAMES = 6;

/** The facts for each rule over a chart's rows (their names, and the first measure's values in the same order). Rows with no value are not counted. */
export function emphasisFacts(rows: readonly { name: string }[], values: readonly (number | null)[], rules: readonly EmphasisRule[]): EmphasisFact[] {
  const total = values.filter((value) => value !== null).length;
  return rules.map((rule) => {
    const found = emphasisedIndexes(values, rule);
    return { rule, count: found.length, total, names: found.slice(0, EMPHASIS_NAMES).map((index) => rows[index]?.name ?? ""), more: Math.max(0, found.length - EMPHASIS_NAMES) };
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

/** The line as the key and the reading name it: "Limit (900)", or the value alone; a name that says the value is left as it is. */
function lineName(rule: Pick<EmphasisRule, "value" | "label">, write?: (value: number) => string): string {
  return !rule.label ? number(rule.value, write) : says(rule, write) ? rule.label : `${rule.label} (${number(rule.value, write)})`;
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

/** The sentence that says what the emphasis is, under the chart: "Striped bars are above Limit (900): 4 of 12." `shape` is the cue the marks carry. */
export function emphasisKey(fact: EmphasisFact, shape: "bar" | "point", write?: (value: number) => string): string {
  const named = { direction: directionWord(fact.rule), line: lineName(fact.rule, write), count: fact.count, total: fact.total };
  if (fact.count === 0) return text("chart.emphasis.none", named);
  return text(shape === "bar" ? "chart.emphasis.keyBar" : "chart.emphasis.keyPoint", named);
}

/** The sentence the reading adds: "4 of 12 are above Limit (900): Mar, Apr, Aug, Nov." The list is bounded. */
export function emphasisSentence(fact: EmphasisFact, write?: (value: number) => string): string {
  const named = { direction: directionWord(fact.rule), line: lineName(fact.rule, write), count: fact.count, total: fact.total };
  if (fact.count === 0) return text("chart.emphasis.none", named);
  const list = fact.names.join(", ") + (fact.more > 0 ? `, ${text("chart.reading.more", { count: fact.more })}` : "");
  return text("chart.emphasis.reading", { ...named, list });
}

/** The count alone, for the line under the chart: "2 of 5 are above Limit (900)." The names are for the reading. */
export function emphasisCount(fact: EmphasisFact, write?: (value: number) => string): string {
  const named = { direction: directionWord(fact.rule), line: lineName(fact.rule, write), count: fact.count, total: fact.total };
  return text(fact.count === 0 ? "chart.emphasis.none" : "chart.emphasis.count", named);
}

/** What the hidden table says beside a row's value when that row is beyond a line: "(above Limit (900))". */
export function emphasisCell(rule: EmphasisRule, write?: (value: number) => string): string {
  return text("chart.emphasis.cell", { direction: directionWord(rule), line: lineName(rule, write) });
}

/**
 * Adds the emphasis to a drawn option, and names each emphasised reference line with its value ("Limit 900").
 * Bars beyond a line are overlaid with a striped bar in the tone's colour: stripes are a pattern, so they read
 * without the colour (the tones sit close in lightness to the series colour, and a reader may not see colour at
 * all). Points of a line, area or scatter get a diamond with an outline. Both overlays are silent and out of the
 * tooltip and the text reading, which read the series underneath.
 */
export function withEmphasis(option: Record<string, unknown>, rules: readonly EmphasisRule[], paint: EmphasisPaint | undefined, write?: (value: number) => string, sideways = false): Record<string, unknown> {
  if (rules.length === 0 || !paint) return option;
  const all = option.series as Record<string, unknown>[] | undefined;
  const set = (Array.isArray(option.dataset) ? option.dataset[0] : option.dataset) as { source?: Record<string, unknown>[] } | undefined;
  const at = all?.findIndex((one) => !one.silent && (one.encode as { x?: string; y?: string } | undefined)?.y !== undefined);
  if (!all || !set?.source || at === undefined || at < 0) return option;
  const base = all[at]!;
  const encode = base.encode as { x: string; y: string };
  const [category, value] = sideways ? [encode.y, encode.x] : [encode.x, encode.y];
  const bars = base.type === "bar";
  const overlays = rules.flatMap((rule): Record<string, unknown>[] => {
    const found = set.source!.filter((row) => isBeyond(row[value], rule));
    if (found.length === 0) return [];
    const color = paint.tones[rule.tone];
    const data = found.map((row) => (sideways ? [row[value], row[category]] : [row[category], row[value]]));
    const quiet = { silent: true, animation: false, tooltip: { show: false }, ...(base.xAxisIndex !== undefined ? { xAxisIndex: base.xAxisIndex } : {}), ...(base.yAxisIndex !== undefined ? { yAxisIndex: base.yAxisIndex } : {}) };
    return bars
      ? [{ ...quiet, type: "bar", name: "", data, barGap: "-100%", z: 3, itemStyle: { color, decal: { symbol: "rect", color: paint.stripe, dashArrayX: [1, 0], dashArrayY: [3, 3], rotation: Math.PI / 4 } } }]
      : [{ ...quiet, type: "scatter", name: "", data, symbol: "diamond", symbolSize: 13, z: 5, itemStyle: { color, borderColor: paint.outline, borderWidth: 1.5 } }];
  });
  // The line says what it is and where: "Limit 900". An emphasised reference keeps its place among the others.
  const named = new Map(rules.map((rule) => [rule.index, referenceName(rule, write)]));
  const marked = all.map((one) => {
    const line = one.markLine as { data?: Record<string, unknown>[] } | undefined;
    return line?.data ? { ...one, markLine: { ...line, data: line.data.map((item, index) => (named.has(index) ? { ...item, name: named.get(index) } : item)) } } : one;
  });
  return { ...option, series: [...marked, ...overlays] };
}
