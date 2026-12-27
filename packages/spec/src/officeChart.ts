import { marks } from "./marks.js";

/*
 * A chart as PowerPoint and Word keep one: a chart of their own, with its numbers in a small workbook inside the
 * file, so whoever opens the file can restyle it and change its numbers there. This reads a Chart component and
 * the rows its query answers with, works out what it plots, and writes the chart and the workbook.
 *
 * Only the plain forms are written so: bars, lines, areas and pies, with every series on one scale. Anything else
 * (a scatter, a heatmap, two scales, a calculation, dates grouped into buckets) has no faithful form here, and the
 * export pictures it as before.
 */

/** What a chart plots: its categories, and one list of numbers for each series, a number for each category. */
export interface OfficeChartData {
  kind: "bar" | "line" | "area" | "pie";
  title?: string;
  categories: string[];
  series: { name: string; values: (number | null)[]; slot?: number }[];
  stacked?: boolean;
  /** Bars on their side, the first category at the top. */
  horizontal?: boolean;
  xTitle?: string;
  yTitle?: string;
  /** How amounts are written, as the chart's `yFormat` says. Left out, in full under ten thousand and short above (12K, 1.5M). */
  format?: "number" | "compact" | "currency" | "percent";
  /** Whether a few bars carry their amounts, as they do on the page. `false` leaves them off. */
  labels?: boolean;
  /** A second figure written after each bar's amount ("$599K · 49.7%"), one for each category, where the bars are one series. */
  beside?: { values: (number | null)[]; format?: OfficeChartData["format"] };
}

/** The most bars that carry their amounts: more are left to the axis. */
const MOST_LABELLED = 12;
/**
 * A number format an office program reads, for the amounts on an axis and on bars: short above ten thousand, as the
 * page writes them, so a row of axis numbers never runs together.
 */
export function officeNumberFormat(format: OfficeChartData["format"]): string {
  if (format === "percent") return "0.#%";
  const sign = format === "currency" ? "$" : "";
  const short = `[>=1000000]${sign}0.0#,,"M";[>=${format === "compact" || format === "currency" ? 1000 : 10000}]${sign}0.#,"K";`;
  return `${short}${sign}#,##0.##`;
}

const isFormat = (given: unknown): given is NonNullable<OfficeChartData["format"]> => given === "number" || given === "compact" || given === "currency" || given === "percent";

/** An amount as `officeNumberFormat` has an office program write it, for a label written out as words. */
export function officeAmount(value: number, format: OfficeChartData["format"]): string {
  if (format === "percent") return `${Math.round(value * 1000) / 10}%`;
  const sign = format === "currency" ? "$" : "";
  const size = Math.abs(value);
  const short = (n: number, digits: number) => String(Math.round(n * 10 ** digits) / 10 ** digits);
  if (size >= 1_000_000) return `${value < 0 ? "-" : ""}${sign}${short(size / 1_000_000, 2)}M`;
  if (size >= (format === "compact" || format === "currency" ? 1000 : 10000)) return `${value < 0 ? "-" : ""}${sign}${short(size / 1000, 1)}K`;
  return `${value < 0 ? "-" : ""}${sign}${Math.round(size * 100) / 100}`;
}

export interface OfficeChartLook {
  /** Six hexadecimal digits each. */
  text: string;
  muted: string;
  border: string;
  /** The colours of the series, in order. */
  series: readonly string[];
  font: string;
}

/** The colours series take where the host names none: told apart by people who do not see red and green apart. */
export const OFFICE_CHART_SERIES = ["2563EB", "D97706", "059669", "7C3AED", "DB2777", "0891B2", "65A30D", "DC2626", "4B5563", "9333EA", "0D9488", "CA8A04"] as const;

const MOST_CATEGORIES = 400;
const MOST_SERIES = 12;

type Row = Record<string, unknown>;
const blank = (value: unknown) => value === null || value === undefined || value === "";
const numberOf = (value: unknown): number | undefined => {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "bigint") return Number(value);
  if (typeof value !== "string" || value.trim() === "") return undefined;
  const read = Number(value.trim().replace(/,/g, ""));
  return Number.isFinite(read) ? read : undefined;
};
const labelOf = (value: unknown) => (blank(value) ? "(none)" : value instanceof Date ? value.toISOString().slice(0, 10) : String(value));
const words = (column: string) => column.replace(/_/g, " ").replace(/^./, (first) => first.toUpperCase());

const SUMMARIES: Record<string, (cells: unknown[]) => number | null> = {
  sum: (cells) => {
    const numbers = cells.flatMap((cell) => numberOf(cell) ?? []);
    return numbers.length > 0 ? numbers.reduce((total, each) => total + each, 0) : null;
  },
  avg: (cells) => {
    const numbers = cells.flatMap((cell) => numberOf(cell) ?? []);
    return numbers.length > 0 ? numbers.reduce((total, each) => total + each, 0) / numbers.length : null;
  },
  min: (cells) => {
    const numbers = cells.flatMap((cell) => numberOf(cell) ?? []);
    return numbers.length > 0 ? numbers.reduce((least, each) => Math.min(least, each)) : null;
  },
  max: (cells) => {
    const numbers = cells.flatMap((cell) => numberOf(cell) ?? []);
    return numbers.length > 0 ? numbers.reduce((most, each) => Math.max(most, each)) : null;
  },
  median: (cells) => {
    const numbers = cells.flatMap((cell) => numberOf(cell) ?? []).sort((a, b) => a - b);
    if (numbers.length === 0) return null;
    const half = Math.floor(numbers.length / 2);
    return numbers.length % 2 ? numbers[half]! : (numbers[half - 1]! + numbers[half]!) / 2;
  },
  count: (cells) => cells.filter((cell) => !blank(cell)).length,
  count_distinct: (cells) => new Set(cells.filter((cell) => !blank(cell)).map((cell) => String(cell))).size,
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (value: number) => String(value).padStart(2, "0");
/** A date or a time as written in rows, read in UTC: a `Date`, or text that starts as a date does. */
function dateOf(value: unknown): Date | undefined {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value;
  if (typeof value !== "string") return undefined;
  const found = /^(\d{4})-(\d{2})(?:-(\d{2}))?/.exec(value.trim());
  if (!found) return undefined;
  const read = new Date(Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3] ?? 1)));
  return Number.isNaN(read.getTime()) ? undefined : read;
}
/** The bucket a date falls in, by grain: a key that sorts in time, and what the axis says. Hours and minutes are the database's. */
const GRAINS: Record<string, (date: Date) => [key: string, label: string]> = {
  day: (date) => [date.toISOString().slice(0, 10), `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`],
  week: (date) => {
    // The Monday of its week.
    const monday = new Date(date.getTime() - ((date.getUTCDay() + 6) % 7) * 86_400_000);
    return [monday.toISOString().slice(0, 10), `${monday.getUTCDate()} ${MONTHS[monday.getUTCMonth()]} ${monday.getUTCFullYear()}`];
  },
  month: (date) => [`${date.getUTCFullYear()}-${two(date.getUTCMonth() + 1)}`, `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`],
  quarter: (date) => [`${date.getUTCFullYear()}-${two(Math.floor(date.getUTCMonth() / 3) * 3 + 1)}`, `Q${Math.floor(date.getUTCMonth() / 3) + 1} ${date.getUTCFullYear()}`],
  year: (date) => [`${date.getUTCFullYear()}-01`, String(date.getUTCFullYear())],
};

/**
 * What a Chart component plots over the rows its query answers with, or why it has no chart of its own in an
 * office file. It summarises as the chart does: one value for each x, by each measure's aggregate, and a series
 * for each measure, or for each value of `splitBy`.
 */
export function officeChartData(part: Record<string, unknown>, rows: readonly Row[]): OfficeChartData | { why: string } {
  const kind = part.type;
  if (kind !== "bar" && kind !== "line" && kind !== "area" && kind !== "pie") return { why: `A ${String(kind)} chart has no editable form in an office file.` };
  const x = part.x;
  const every = Array.isArray(part.y) ? (part.y as Record<string, unknown>[]) : [];
  // A measure that is only written beside the bars is no series of its own.
  const measures = every.filter((measure) => measure.show !== "label");
  const noted = every.find((measure) => measure.show === "label");
  if (typeof x !== "string" || measures.length === 0) return { why: "The chart does not say what it plots." };
  if (part.xBins !== undefined) return { why: "It groups its x values into buckets, which is worked out by the database." };
  // Dates grouped by the day, week, month, quarter or year are grouped here, as the chart's own query would.
  const bucket = part.xGrain === undefined ? undefined : GRAINS[String(part.xGrain)];
  if (part.xGrain !== undefined && !bucket) return { why: `It groups its x values by the ${String(part.xGrain)}, which is worked out by the database.` };
  if (Array.isArray(part.filters) ? part.filters.length > 0 : part.filters !== undefined) return { why: "It is filtered, which is worked out by the database." };
  if (part.band !== undefined) return { why: "It draws a band, which an office chart has no form for." };
  for (const measure of every) {
    if (measure.expression !== undefined) return { why: "A measure is a calculation, which is worked out by the database." };
    if (measure.show === "label") continue;
    if (measure.type !== undefined && measure.type !== kind) return { why: "Its series are drawn in different forms." };
    if (measure.axis === "right") return { why: "It has two scales." };
    if (measure.aggregate !== undefined && !(String(measure.aggregate) in SUMMARIES)) return { why: `It summarises by ${String(measure.aggregate)}, which is worked out by the database.` };
    if (typeof measure.column !== "string" && measure.aggregate !== "count") return { why: "A measure names no column." };
  }
  const split = typeof part.splitBy === "string" ? part.splitBy : undefined;
  if (split && measures.length > 1) return { why: "It splits more than one measure into series." };
  if (kind === "pie" && (split || measures.length > 1)) return { why: "A pie shows one measure." };
  if (rows.length === 0) return { why: "Its query answered with no rows." };
  if (!(x in rows[0]!)) return { why: `Its rows have no column "${x}".` };

  // The rows of each x, in the order the x values first appear.
  const groups = new Map<string, { value: unknown; rows: Row[]; label: string }>();
  for (const row of rows) {
    let key = labelOf(row[x]);
    let label = key;
    let value = row[x];
    if (bucket) {
      if (blank(row[x])) continue;
      const date = dateOf(row[x]);
      if (!date) return { why: `It groups "${x}" by the ${String(part.xGrain)}, and "${key}" is not a date.` };
      [key, label] = bucket(date);
      value = key;
    }
    const group = groups.get(key);
    if (group) group.rows.push(row);
    else groups.set(key, { value, rows: [row], label });
  }
  if (groups.size === 0) return { why: "It has no dates to plot." };
  if (groups.size > MOST_CATEGORIES) return { why: `It has ${groups.size.toLocaleString("en-US")} x values, more than an office chart is written with.` };
  // Without an aggregate the chart plots rows as they are, which is a chart here only where each x has one row.
  const plain = measures.some((measure) => measure.aggregate === undefined);
  if (plain && !split && [...groups.values()].some((group) => group.rows.length > 1)) return { why: "It plots rows that are not summarised, more than one for an x value." };
  const value = (measure: Record<string, unknown>, of: Row[]): number | null => {
    const cells = typeof measure.column === "string" ? of.map((row) => row[measure.column as string]) : of.map(() => 1);
    if (measure.aggregate === undefined) return of.length === 1 ? (numberOf(cells[0]) ?? null) : of.length === 0 ? null : SUMMARIES.sum!(cells);
    return of.length === 0 ? null : SUMMARIES[String(measure.aggregate)]!(cells);
  };
  const named = (measure: Record<string, unknown>) => (typeof measure.label === "string" && measure.label ? measure.label : typeof measure.column === "string" ? words(measure.column) : "Count");

  let series: OfficeChartData["series"];
  if (split) {
    const parts = [...new Set(rows.map((row) => labelOf(row[split])))];
    if (parts.length > MOST_SERIES) return { why: `It splits into ${parts.length} series, more than an office chart is written with.` };
    if (plain && [...groups.values()].some((group) => new Set(group.rows.map((row) => labelOf(row[split]))).size < group.rows.length)) return { why: "It plots rows that are not summarised, more than one for an x value." };
    series = parts.map((name) => ({ name, values: [...groups.values()].map((group) => value(measures[0]!, group.rows.filter((row) => labelOf(row[split]) === name))) }));
  } else series = measures.map((measure) => ({ name: named(measure), values: [...groups.values()].map((group) => value(measure, group.rows)), ...(typeof measure.slot === "number" ? { slot: measure.slot } : {}) }));

  const beside = noted && kind === "bar" && !split && measures.length === 1 ? [...groups.values()].map((group) => value(noted, group.rows)) : undefined;

  // Bars and slices over categories go largest first, unless asked to keep their x order; numbers and dates keep their own.
  let order = [...groups.values()].map((_, at) => at);
  const xs = [...groups.values()].map((group) => group.value);
  const ordered = xs.every((each) => typeof each === "number") || xs.every((each) => each instanceof Date || (typeof each === "string" && /^\d{4}-\d{2}(-\d{2})?/.test(each)));
  const total = (at: number) => series.reduce((sum, each) => sum + (each.values[at] ?? 0), 0);
  if (ordered) order.sort((a, b) => (typeof xs[a] === "number" ? (xs[a] as number) - (xs[b] as number) : labelOf(xs[a]).localeCompare(labelOf(xs[b]))));
  else if ((kind === "bar" || kind === "pie") && part.sort !== "x") order.sort((a, b) => total(b) - total(a));
  const keys = [...groups.values()].map((group) => group.label);
  order = order.filter((at) => series.some((each) => each.values[at] !== null));
  if (order.length === 0) return { why: "It has no numbers to plot." };
  return {
    kind,
    ...(typeof part.title === "string" && part.title ? { title: part.title } : {}),
    categories: order.map((at) => keys[at]!),
    series: series.map((each) => ({ ...each, values: order.map((at) => each.values[at] ?? null) })),
    ...(part.stacked === true && kind !== "pie" && series.length > 1 ? { stacked: true } : {}),
    ...(part.horizontal === true && kind === "bar" ? { horizontal: true } : {}),
    ...(typeof part.xTitle === "string" && part.xTitle ? { xTitle: part.xTitle } : {}),
    ...(typeof part.yTitle === "string" && part.yTitle ? { yTitle: part.yTitle } : {}),
    ...(part.yFormat === "number" || part.yFormat === "compact" || part.yFormat === "currency" || part.yFormat === "percent" ? { format: part.yFormat } : {}),
    ...(part.valueLabels === "none" || part.valueLabels === false ? { labels: false } : {}),
    ...(beside ? { beside: { values: order.map((at) => beside[at] ?? null), ...(isFormat(noted?.format) ? { format: noted.format } : {}) } } : {}),
  };
}

const esc = (text: string) =>
  text
    // What XML cannot hold at all is left out.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** A column's letters in a sheet: 0 is A, 26 is AA. */
function columnLetters(at: number): string {
  let out = "";
  for (let n = at + 1; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
  return out;
}

/** The parts of the small workbook a chart's numbers are kept in: the categories down column A, a series in each column after. */
export function officeChartWorkbook(data: OfficeChartData): [name: string, content: string][] {
  const text = (ref: string, value: string) => `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
  const lines = [`<row r="1">${text("A1", " ")}${data.series.map((each, at) => text(`${columnLetters(at + 1)}1`, each.name)).join("")}</row>`];
  data.categories.forEach((category, at) => {
    const r = at + 2;
    lines.push(`<row r="${r}">${text(`A${r}`, category)}${data.series.map((each, column) => (each.values[at] === null || each.values[at] === undefined ? "" : `<c r="${columnLetters(column + 1)}${r}"><v>${each.values[at]}</v></c>`)).join("")}</row>`);
  });
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  return [
    [
      "[Content_Types].xml",
      `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    ],
    ["_rels/.rels", `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${HEAD}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`],
    ["xl/worksheets/sheet1.xml", `${HEAD}<worksheet xmlns="${main}"><sheetData>${lines.join("")}</sheetData></worksheet>`],
  ];
}

/**
 * The chart itself, as the part an office file keeps. `workbook` is the id of its relationship to the workbook
 * that holds its numbers; the numbers are written here too, so the chart draws before the workbook is opened.
 * `size` is the size of its words in points.
 */
export function officeChartXml(data: OfficeChartData, look: OfficeChartLook, workbook: string, size = 10): string {
  const count = data.categories.length;
  const fill = (color: string) => `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>`;
  const colorOf = (at: number, slot?: number) => look.series[((slot ?? at + 1) - 1) % look.series.length] ?? OFFICE_CHART_SERIES[at % OFFICE_CHART_SERIES.length]!;
  const type = (points: number, color = look.muted, bold = false) =>
    `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${Math.round(points * 100)}" b="${bold ? 1 : 0}">${fill(color)}<a:latin typeface="${esc(look.font)}"/><a:cs typeface="${esc(look.font)}"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p></c:txPr>`;
  const said = (text: string, points: number, color: string, bold: boolean) =>
    `<c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${Math.round(points * 100)}" b="${bold ? 1 : 0}">${fill(color)}<a:latin typeface="${esc(look.font)}"/></a:defRPr></a:pPr><a:r><a:rPr lang="en-US" sz="${Math.round(points * 100)}" b="${bold ? 1 : 0}">${fill(color)}<a:latin typeface="${esc(look.font)}"/></a:rPr><a:t>${esc(
      marks(text)
        .map((mark) => mark.text)
        .join(""),
    )}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/>`;
  const line = (color: string, width = 6350) => `<a:ln w="${width}" cap="rnd">${fill(color)}<a:round/></a:ln>`;
  const categories = `<c:cat><c:strRef><c:f>Sheet1!$A$2:$A$${count + 1}</c:f><c:strCache><c:ptCount val="${count}"/>${data.categories.map((each, at) => `<c:pt idx="${at}"><c:v>${esc(each)}</c:v></c:pt>`).join("")}</c:strCache></c:strRef></c:cat>`;
  const numbers = esc(officeNumberFormat(data.format));
  // A few bars carry their amounts, as on the page; stacked and crowded bars are left to the axis.
  const labelled = data.kind === "bar" && data.labels !== false && !data.stacked && count * data.series.length <= MOST_LABELLED;
  // With a second figure, each bar's label is written out: its amount, then the figure beside it.
  const flags = '<c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/>';
  const besides =
    labelled && data.beside && data.series.length === 1
      ? data.series[0]!.values
          .map((amount, at) => {
            const more = data.beside!.values[at];
            if (amount === null || more == null) return "";
            const words = `${officeAmount(amount, data.format)} \u00B7 ${officeAmount(more, data.beside!.format)}`;
            return `<c:dLbl><c:idx val="${at}"/><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="${Math.round(size * 100)}">${fill(look.text)}<a:latin typeface="${esc(look.font)}"/></a:rPr><a:t>${esc(words)}</a:t></a:r></a:p></c:rich></c:tx><c:dLblPos val="outEnd"/>${flags}</c:dLbl>`;
          })
          .join("")
      : "";
  const amounts = labelled
    ? `<c:dLbls>${besides}<c:numFmt formatCode="${numbers}" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${type(size, look.text)}<c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`
    : "";
  const series = data.series
    .map((each, at) => {
      const column = columnLetters(at + 1);
      const color = colorOf(at, each.slot);
      const shape =
        data.kind === "line"
          ? `<c:spPr>${line(color, 22225)}</c:spPr><c:marker><c:symbol val="circle"/><c:size val="5"/><c:spPr>${fill(color)}<a:ln w="9525">${fill(color)}</a:ln></c:spPr></c:marker>`
          : data.kind === "pie"
            ? ""
            : `<c:spPr>${fill(color)}</c:spPr>${data.kind === "bar" ? '<c:invertIfNegative val="0"/>' : ""}`;
      // A pie's slices each take a colour of their own.
      const slices = data.kind === "pie" ? data.categories.map((_, slice) => `<c:dPt><c:idx val="${slice}"/><c:bubble3D val="0"/><c:spPr>${fill(colorOf(slice))}<a:ln w="9525">${fill("FFFFFF")}</a:ln></c:spPr></c:dPt>`).join("") : "";
      const values = `<c:val><c:numRef><c:f>Sheet1!$${column}$2:$${column}$${count + 1}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${count}"/>${each.values.map((value, point) => (value === null ? "" : `<c:pt idx="${point}"><c:v>${value}</c:v></c:pt>`)).join("")}</c:numCache></c:numRef></c:val>`;
      return `<c:ser><c:idx val="${at}"/><c:order val="${at}"/><c:tx><c:strRef><c:f>Sheet1!$${column}$1</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${esc(each.name)}</c:v></c:pt></c:strCache></c:strRef></c:tx>${shape}${slices}${amounts}${categories}${values}${data.kind === "line" ? '<c:smooth val="0"/>' : ""}</c:ser>`;
    })
    .join("");
  const grouping = data.stacked ? "stacked" : data.kind === "bar" ? "clustered" : "standard";
  const AXES = '<c:axId val="2094734552"/><c:axId val="2094734553"/>';
  const plot =
    data.kind === "bar"
      ? `<c:barChart><c:barDir val="${data.horizontal ? "bar" : "col"}"/><c:grouping val="${grouping}"/><c:varyColors val="0"/>${series}<c:gapWidth val="60"/>${data.stacked ? '<c:overlap val="100"/>' : ""}${AXES}</c:barChart>`
      : data.kind === "line"
        ? `<c:lineChart><c:grouping val="${grouping}"/><c:varyColors val="0"/>${series}<c:marker val="1"/>${AXES}</c:lineChart>`
        : data.kind === "area"
          ? `<c:areaChart><c:grouping val="${grouping}"/><c:varyColors val="0"/>${series}${AXES}</c:areaChart>`
          : `<c:pieChart><c:varyColors val="1"/>${series}<c:firstSliceAng val="0"/></c:pieChart>`;
  const axisTitle = (text: string | undefined) => (text ? `<c:title>${said(text, size, look.muted, false)}</c:title>` : "");
  const sideways = data.horizontal === true;
  const axes =
    data.kind === "pie"
      ? ""
      : `<c:catAx><c:axId val="2094734552"/><c:scaling><c:orientation val="${sideways ? "maxMin" : "minMax"}"/></c:scaling><c:delete val="0"/><c:axPos val="${sideways ? "l" : "b"}"/>${axisTitle(data.xTitle)}<c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr>${line(look.border)}</c:spPr>${type(size)}<c:crossAx val="2094734553"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>` +
        `<c:valAx><c:axId val="2094734553"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${sideways ? "b" : "l"}"/><c:majorGridlines><c:spPr>${line(look.border)}</c:spPr></c:majorGridlines>${axisTitle(data.yTitle)}<c:numFmt formatCode="${numbers}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${type(size)}<c:crossAx val="2094734552"/><c:crosses val="${sideways ? "max" : "autoZero"}"/><c:crossBetween val="${data.kind === "area" ? "midCat" : "between"}"/></c:valAx>`;
  const legend = data.series.length > 1 || data.kind === "pie" ? `<c:legend><c:legendPos val="${data.kind === "pie" ? "r" : "b"}"/><c:overlay val="0"/>${type(size)}</c:legend>` : "";
  return `${HEAD}<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:date1904 val="0"/><c:roundedCorners val="0"/><c:chart>${
    data.title ? `<c:title>${said(data.title, size * 1.3, look.text, true)}</c:title><c:autoTitleDeleted val="0"/>` : '<c:autoTitleDeleted val="1"/>'
  }<c:plotArea><c:layout/>${plot}${axes}<c:spPr><a:noFill/></c:spPr></c:plotArea>${legend}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${type(size)}<c:externalData r:id="${workbook}"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>`;
}

/** The kinds of part a chart adds to an office file, for the file's list of what it holds. */
export const OFFICE_CHART_TYPE = "application/vnd.openxmlformats-officedocument.drawingml.chart+xml";
export const OFFICE_WORKBOOK_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
