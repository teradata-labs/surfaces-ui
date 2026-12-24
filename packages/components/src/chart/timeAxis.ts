import { dateFormat } from "../locale/locale.js";

/** The buckets a time series can be grouped in (`xGrain`). */
export type TimeAxisGrain = "minute" | "hour" | "day" | "week" | "month" | "quarter" | "year";

/** What a time axis knows about itself: its buckets and where its data starts and ends (milliseconds, UTC). */
export interface TimeAxisContext {
  grain?: TimeAxisGrain;
  start?: number;
  end?: number;
  /** The months of one year compared with other years (a split by year): the axis names months, never a year. */
  yearless?: boolean;
}

const DAY = 86_400_000;
/** Past this span ECharts ticks in years, and a tick at a year start can be the bare year. */
const YEAR_TICKS_FROM = 5 * 365 * DAY;
/** Under this span, with no grain to say, the ticks are days or finer. */
const MONTH_TICKS_FROM = 62 * DAY;

type Unit = "year" | "month" | "day" | "hour" | "minute" | "second";

/** The coarsest unit a moment starts: midnight on 1 January starts a year, on the 1st a month, at midnight a day. */
function startOf(value: number): Unit {
  const date = new Date(value);
  if (date.getUTCMilliseconds() !== 0 || date.getUTCSeconds() !== 0) return "second";
  if (date.getUTCMinutes() !== 0) return "minute";
  if (date.getUTCHours() !== 0) return "hour";
  if (date.getUTCDate() !== 1) return "day";
  return date.getUTCMonth() === 0 ? "year" : "month";
}

/** True when the buckets, or failing that the span, make the axis tick in days or finer. */
function finerThanMonths(context: TimeAxisContext): boolean {
  if (context.grain) return context.grain === "minute" || context.grain === "hour" || context.grain === "day" || context.grain === "week";
  return context.start !== undefined && context.end !== undefined ? context.end - context.start < MONTH_TICKS_FROM : false;
}

/** True when the ticks are whole years, so the bare year says all there is to say. */
function yearsOnly(context: TimeAxisContext): boolean {
  if (context.grain) return context.grain === "year";
  return context.start !== undefined && context.end !== undefined && context.end - context.start >= YEAR_TICKS_FROM;
}

const emphasised = (...lines: string[]) => lines.map((line) => `{primary|${line}}`).join("\n");
/**
 * A time as a person reads it, in the grain it was bucketed by (the engine's buckets are UTC): 2026, Mar 2026 (a
 * month or a quarter), a date, or a date and time. The tooltip, the accessible text and the table use it.
 */
export function timeLabel(value: number, grain: string | undefined, yearless = false): string {
  if (!Number.isFinite(value)) return String(value);
  if (yearless && (grain === "month" || grain === "quarter")) return dateFormat({ month: "short", timeZone: "UTC" }).format(value);
  if (grain === "year") return String(new Date(value).getUTCFullYear());
  if (grain === "month" || grain === "quarter") return dateFormat({ month: "short", year: "numeric", timeZone: "UTC" }).format(value);
  const day = value % DAY === 0 || grain === "day" || grain === "week";
  return dateFormat(day ? { dateStyle: "medium", timeZone: "UTC" } : { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(value);
}

/**
 * The text of one tick of a time axis (an ECharts template, where `{primary|…}` is the bold the axis gives a tick
 * that starts a bigger unit). Pure.
 *
 * ECharts labels a tick at the start of a year with the year alone, so an axis of months that begins in January
 * read "2026 Feb Mar" and a reader took January for the year. Here a year start reads "Jan 2026", month and year
 * together (the month over the year) and bold, wherever the ticks are months or finer; a bare year stays only where the ticks are years. And
 * the first tick always carries its year ("Mar 2026 Apr May"), so a reader never has to guess it.
 */
export function timeTickLabel(value: number, index: number, context: TimeAxisContext): string {
  const month = dateFormat({ month: "short", timeZone: "UTC" });
  const year = dateFormat({ year: "numeric", timeZone: "UTC" });
  const day = dateFormat({ month: "short", day: "numeric", timeZone: "UTC" });
  const clock = dateFormat({ hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" });
  const unit = startOf(value);
  const first = index === 0;
  if (context.yearless) return unit === "year" || unit === "month" ? month.format(value) : day.format(value);
  // The year goes on a second line: a label "Jan 2026" on one is twice as wide as "Jan", and where the axis is narrow the
  // axis hides labels that touch, which would take the year starts first.
  if (unit === "year") return yearsOnly(context) ? year.format(value) : emphasised(month.format(value), year.format(value));
  if (unit === "month") return first ? `${month.format(value)}\n${year.format(value)}` : finerThanMonths(context) ? emphasised(month.format(value)) : month.format(value);
  if (unit === "day") return first ? `${day.format(value)}\n${year.format(value)}` : String(new Date(value).getUTCDate());
  // Hours and minutes: the time, with the date on the first tick; midnight is a day start and is handled above.
  return first ? `${clock.format(value)}\n${day.format(value)}, ${year.format(value)}` : clock.format(value);
}

/** The extent of a time column's values, in milliseconds. */
export function timeExtent(values: readonly unknown[]): { start?: number; end?: number } {
  let start: number | undefined;
  let end: number | undefined;
  for (const value of values) {
    const at = typeof value === "number" ? value : typeof value === "string" ? Date.parse(value) : NaN;
    if (!Number.isFinite(at)) continue;
    if (start === undefined || at < start) start = at;
    if (end === undefined || at > end) end = at;
  }
  return { ...(start !== undefined ? { start } : {}), ...(end !== undefined ? { end } : {}) };
}

/**
 * What the x axis of a time chart is given (merged into the axis): its tick labels, and the label the tooltip and the
 * pointer give the moment under the cursor ("Jan 2026", never the epoch or a bare year).
 */
export function timeAxisOptions(context: TimeAxisContext): Record<string, unknown> {
  return {
    axisLabel: { formatter: (value: number, index: number) => timeTickLabel(value, index, context) },
    axisPointer: { label: { formatter: (params: { value: number | string }) => timeLabel(typeof params.value === "number" ? params.value : Date.parse(params.value), context.grain, context.yearless) } },
  };
}

/**
 * A month or a quarter written as text ("2026-03", "2026-Q1"), read as the words an axis would give it: its name ("Mar", "Q1")
 * and its year. With `days`, a date ("2026-03-14") too, named by its month and day ("Mar 14"). Undefined for anything else,
 * including a month that is not one.
 */
export function periodParts(label: string, days = false): { name: string; year: string } | undefined {
  const month = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(label);
  if (month) return { name: dateFormat({ month: "short", timeZone: "UTC" }).format(Date.UTC(Number(month[1]), Number(month[2]) - 1, 1)), year: month[1]! };
  const quarter = /^(\d{4})-Q([1-4])$/.exec(label);
  if (quarter) return { name: `Q${quarter[2]}`, year: quarter[1]! };
  const day = days ? /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.exec(label) : null;
  return day ? { name: dateFormat({ month: "short", day: "numeric", timeZone: "UTC" }).format(Date.UTC(Number(day[1]), Number(day[2]) - 1, Number(day[3]))), year: day[1]! } : undefined;
}

/**
 * Whether a time axis holds the months of one year drawn against other years: a chart split by a column of years whose dates
 * all fall in one calendar year. The year then belongs to the series, so the axis does not print one under a month.
 */
export function isYearOverYear(extent: { start?: number; end?: number }, splits: readonly unknown[]): boolean {
  if (extent.start === undefined || extent.end === undefined) return false;
  if (new Date(extent.start).getUTCFullYear() !== new Date(extent.end).getUTCFullYear()) return false;
  const years = new Set(splits.filter((value) => value != null).map(String));
  return years.size > 1 && [...years].every((year) => /^\d{4}$/.test(year));
}
