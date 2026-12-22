import type { MessageInitShape } from "@bufbuild/protobuf";
import { FilterOperator, type FilterSchema, type ValueSchema } from "@surfaces-ui/proto";

// The query's own shapes, kept unexported here so that packages re-exporting this module and their own names do not clash.
type FilterInit = MessageInitShape<typeof FilterSchema>;
type ValueInit = MessageInitShape<typeof ValueSchema>;
/** A sort as a grid holds it. */
type GridSort = { column: string; desc: boolean };

/**
 * The state of a view's controls as plain JSON, so that an agent, a URL or
 * a saved page can set exactly what a person can set by hand.
 */
export type FilterOp = "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since";

export interface FilterSpec {
  column: string;
  op: FilterOp;
  /**
   * None for is_null and is_not_null, two for between, one or more for in and not_in, otherwise one.
   * For `since`, one relative range: "7d", "4w", "3m", "1y" (that long ago, from the start of that day)
   * or "week", "month", "quarter", "year" (the start of this one). It is worked out when the query is
   * sent, so "last 30 days" still means the last 30 days tomorrow.
   */
  values?: (string | number | boolean)[];
}

/**
 * Where a relative range starts, in UTC: "30d" is the start of the day 30
 * days ago, "month" the start of this month. Undefined for anything else.
 * It moves once a day at most, so a query built from it is not sent again
 * on every draw.
 */
export function sinceStart(range: string, now: Date = new Date()): Date | undefined {
  const day = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const ago = /^(\d{1,4})([dwmy])$/.exec(range.trim().toLowerCase());
  if (ago) {
    const n = Number(ago[1]);
    if (ago[2] === "d") return new Date(day - n * 86_400_000);
    if (ago[2] === "w") return new Date(day - n * 7 * 86_400_000);
    if (ago[2] === "m") return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - n, now.getUTCDate()));
    return new Date(Date.UTC(now.getUTCFullYear() - n, now.getUTCMonth(), now.getUTCDate()));
  }
  switch (range.trim().toLowerCase()) {
    case "week":
      // Weeks start on Monday.
      return new Date(day - ((new Date(day).getUTCDay() + 6) % 7) * 86_400_000);
    case "month":
      return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    case "quarter":
      return new Date(Date.UTC(now.getUTCFullYear(), Math.floor(now.getUTCMonth() / 3) * 3, 1));
    case "year":
      return new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
    default:
      return undefined;
  }
}

/** A relative range in words: "Last 30 days", "This month". */
export function sinceLabel(range: string): string {
  const ago = /^(\d{1,4})([dwmy])$/.exec(range.trim().toLowerCase());
  if (ago) {
    const unit = { d: "day", w: "week", m: "month", y: "year" }[ago[2] as "d" | "w" | "m" | "y"];
    return `Last ${ago[1] === "1" ? unit : `${ago[1]} ${unit}s`}`;
  }
  return `This ${range.trim().toLowerCase()}`;
}

export interface SortSpec {
  column: string;
  desc?: boolean;
}

export const FILTER_OPS: Record<FilterOp, FilterOperator> = {
  eq: FilterOperator.EQ,
  neq: FilterOperator.NEQ,
  lt: FilterOperator.LT,
  lte: FilterOperator.LTE,
  gt: FilterOperator.GT,
  gte: FilterOperator.GTE,
  in: FilterOperator.IN,
  not_in: FilterOperator.NOT_IN,
  between: FilterOperator.BETWEEN,
  contains: FilterOperator.CONTAINS,
  starts_with: FilterOperator.STARTS_WITH,
  ends_with: FilterOperator.ENDS_WITH,
  is_null: FilterOperator.IS_NULL,
  is_not_null: FilterOperator.IS_NOT_NULL,
  // Sent as "on or after" the start of the range.
  since: FilterOperator.GTE,
};

function toValueInit(value: string | number | boolean): ValueInit {
  if (typeof value === "boolean") return { kind: { case: "boolValue", value } };
  if (typeof value === "number") return Number.isInteger(value) ? { kind: { case: "intValue", value: BigInt(value) } } : { kind: { case: "doubleValue", value } };
  return { kind: { case: "stringValue", value } };
}

/** How many values an operator takes: [fewest, most]. */
const ARITY: Partial<Record<FilterOp, [number, number]>> = { is_null: [0, 0], is_not_null: [0, 0], between: [2, 2], in: [1, 1000], not_in: [1, 1000] };

/**
 * Filters for a query from their plain form. Values are always sent as bound
 * parameters. A filter with the wrong number of values is refused with a
 * message that names it, rather than sent and failed by the engine.
 */
export function filtersFromSpec(specs: FilterSpec[], now: Date = new Date()): FilterInit[] {
  return specs.map((spec) => {
    if (spec.op === "since") {
      const start = spec.values?.length === 1 ? sinceStart(String(spec.values[0]), now) : undefined;
      if (!start) throw new Error(`The filter on ${spec.column} (since) needs one range such as "30d", "3m" or "month", but has ${JSON.stringify(spec.values ?? [])}.`);
      return { column: spec.column, operator: FilterOperator.GTE, values: [{ kind: { case: "temporalValue", value: start.toISOString().slice(0, 10) } }] };
    }
    const [fewest, most] = ARITY[spec.op] ?? [1, 1];
    const given = spec.values?.length ?? 0;
    if (given < fewest || given > most) {
      throw new Error(`The filter on ${spec.column} (${spec.op}) needs ${fewest === most ? fewest : `${fewest} or more`} ${fewest === 1 && most === 1 ? "value" : "values"}, but has ${given}.`);
    }
    return { column: spec.column, operator: FILTER_OPS[spec.op], values: (spec.values ?? []).map(toValueInit) };
  });
}

export function sortsFromSpec(specs: SortSpec[]): GridSort[] {
  return specs.map((spec) => ({ column: spec.column, desc: spec.desc === true }));
}

/** A filter that keeps, or leaves out, one value of a column. A missing value becomes "is missing". */
export function valueFilter(column: string, value: unknown, exclude: boolean): FilterInit {
  if (value == null) return { column, operator: exclude ? FilterOperator.IS_NOT_NULL : FilterOperator.IS_NULL, values: [] };
  const plain = typeof value === "bigint" ? { kind: { case: "intValue" as const, value } } : value instanceof Date ? toValueInit(value.toISOString()) : toValueInit(typeof value === "number" || typeof value === "boolean" ? value : String(value));
  return { column, operator: exclude ? FilterOperator.NEQ : FilterOperator.EQ, values: [plain] };
}

// `since` is sent as "on or after", so a filter read back is "gte".
const OP_NAMES = Object.fromEntries(
  Object.entries(FILTER_OPS)
    .filter(([name]) => name !== "since")
    .map(([name, op]) => [op, name]),
) as Record<FilterOperator, FilterOp>;

function fromValueInit(value: ValueInit): string | number | boolean | undefined {
  const kind = value.kind;
  if (!kind || kind.case === undefined) return undefined;
  const v = kind.value as unknown;
  if (typeof v === "bigint") return Number(v) <= Number.MAX_SAFE_INTEGER && Number(v) >= Number.MIN_SAFE_INTEGER ? Number(v) : String(v);
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
  return v == null ? undefined : String(v);
}

/** Filters in their plain form, the inverse of `filtersFromSpec`, for saving or giving to an agent. */
export function filtersToSpec(filters: FilterInit[]): FilterSpec[] {
  return filters.flatMap((filter) => {
    const op = OP_NAMES[filter.operator ?? FilterOperator.UNSPECIFIED];
    if (!op || !filter.column) return [];
    const values = (filter.values ?? []).map(fromValueInit).filter((v): v is string | number | boolean => v !== undefined);
    return [{ column: filter.column, op, ...(values.length > 0 ? { values } : {}) }];
  });
}

/** Sorts in their plain form, the inverse of `sortsFromSpec`. */
export function sortsToSpec(sorts: GridSort[]): SortSpec[] {
  return sorts.map((sort) => (sort.desc ? { column: sort.column, desc: true } : { column: sort.column }));
}

/** A filter list split into its fixed filters and its relative date ranges, by column. */
export function splitRelative(specs: FilterSpec[]): { fixed: FilterSpec[]; relative: Record<string, string> } {
  const relative: Record<string, string> = {};
  const fixed: FilterSpec[] = [];
  for (const spec of specs) {
    if (spec.op === "since" && spec.values?.length === 1) relative[spec.column] = String(spec.values[0]);
    else fixed.push(spec);
  }
  return { fixed, relative };
}

/** The inverse of `splitRelative`: one list again, relative ranges last. */
export function joinRelative(fixed: FilterSpec[], relative: Record<string, string>): FilterSpec[] {
  return [...fixed, ...Object.entries(relative).map(([column, range]) => ({ column, op: "since" as const, values: [range] }))];
}

/**
 * Checks a filter list from an untrusted place (storage, the address bar, a
 * saved page) and keeps only the filters that could be sent: a known
 * operator, plain values, the right number of them, and a `since` range that
 * means something. Anything else is left out, never guessed at.
 */
export function parseFilterSpecs(input: unknown): FilterSpec[] {
  if (!Array.isArray(input)) return [];
  const plain = (v: unknown): v is string | number | boolean => typeof v === "string" || (typeof v === "number" && Number.isFinite(v)) || typeof v === "boolean";
  return input.flatMap((item): FilterSpec[] => {
    if (item === null || typeof item !== "object") return [];
    const { column, op, values } = item as { column?: unknown; op?: unknown; values?: unknown };
    if (typeof column !== "string" || column === "" || typeof op !== "string" || !Object.hasOwn(FILTER_OPS, op)) return [];
    if (values !== undefined && !(Array.isArray(values) && values.every(plain))) return [];
    const spec: FilterSpec = { column, op: op as FilterOp, ...(values && values.length > 0 ? { values: [...values] } : {}) };
    try {
      filtersFromSpec([spec]);
    } catch {
      return [];
    }
    return [spec];
  });
}

/** Checks a sort list from an untrusted place, as `parseFilterSpecs` does for filters. */
export function parseSortSpecs(input: unknown): SortSpec[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((item): SortSpec[] => {
    const column = item !== null && typeof item === "object" ? (item as { column?: unknown }).column : undefined;
    if (typeof column !== "string" || column === "") return [];
    return [(item as { desc?: unknown }).desc === true ? { column, desc: true } : { column }];
  });
}

/** The values a column is filtered to by a click or a pick (`eq` or `in`), or none. */
export function chosenValues(specs: FilterSpec[], column: string): (string | number | boolean)[] {
  return specs.filter((spec) => spec.column === column && (spec.op === "eq" || spec.op === "in")).flatMap((spec) => spec.values ?? []);
}

/**
 * What a click on a value does to a shared filter list: a value not chosen
 * is added to the column's choice, and a value already chosen is taken out
 * of it, so clicking two bars shows both and clicking one again clears it.
 * One value is written `eq` and several `in`. Other filters, on this column
 * or any other, are a person's own and are left alone.
 */
export function toggleValueFilter(specs: FilterSpec[], column: string, value: string | number | boolean): FilterSpec[] {
  const current = chosenValues(specs, column);
  const chosen = current.some((v) => String(v) === String(value));
  return selectValues(specs, column, chosen ? current.filter((v) => String(v) !== String(value)) : [...current, value]);
}

/** Replaces a column's choice of values (`eq` for one, `in` for several); an empty list clears it. */
export function selectValues(specs: FilterSpec[], column: string, values: (string | number | boolean)[]): FilterSpec[] {
  const others = specs.filter((spec) => !(spec.column === column && (spec.op === "eq" || spec.op === "in")));
  if (values.length === 0) return others;
  return [...others, values.length === 1 ? { column, op: "eq", values: [values[0]!] } : { column, op: "in", values: [...values] }];
}

/** The text a list searches a column for (its `contains` filter), or an empty string. */
export function textOfFilters(specs: FilterSpec[], column: string): string {
  const value = specs.find((spec) => spec.column === column && spec.op === "contains")?.values?.[0];
  return typeof value === "string" ? value : "";
}

/**
 * A filter list with the search on one column replaced: text becomes a `contains` filter (which matches without regard
 * to case), and blank text removes it. The search keeps the place of the one it replaces; every other filter is kept.
 */
export function withTextFilter(specs: FilterSpec[], column: string, text: string): FilterSpec[] {
  const own = (spec: FilterSpec) => spec.column === column && spec.op === "contains";
  const at = specs.findIndex(own);
  const rest = specs.filter((spec) => !own(spec));
  const trimmed = text.trim();
  if (trimmed === "") return rest;
  const filter: FilterSpec = { column, op: "contains", values: [trimmed] };
  return at < 0 ? [...rest, filter] : [...rest.slice(0, at), filter, ...rest.slice(at)];
}

/** A shared filter list without the filters on one column: what a chart reads so that it never filters away the bars a person clicks. */
export function filtersExcept(specs: FilterSpec[], column: string): FilterSpec[] {
  return specs.filter((spec) => spec.column !== column);
}

const OP_WORDS: Record<FilterOp, string> = {
  eq: "is", neq: "is not", lt: "is under", lte: "is at most", gt: "is over", gte: "is at least", in: "is one of", not_in: "is none of", between: "is between",
  contains: "contains", starts_with: "starts with", ends_with: "ends with", is_null: "is empty", is_not_null: "is not empty", since: "since",
};

/** A filter in words, for a note or a label: "region is South", "ordered_at in the last 30 days". */
export function filterWords(spec: FilterSpec): string {
  if (spec.op === "since") return `${spec.column} in ${sinceLabel(String(spec.values?.[0] ?? "")).replace(/^Last /, "the last ").replace(/^This /, "this ")}`;
  const values = (spec.values ?? []).map(String);
  return `${spec.column} ${OP_WORDS[spec.op]}${values.length > 0 ? ` ${spec.op === "between" ? values.join(" and ") : values.join(", ")}` : ""}`;
}

/** What a comparison over "the range before" is against, in parts a host can put into its own words. */
export type ComparedPeriod =
  /** The same number of days, weeks, months or years straight before a rolling range: "previous 30 days". */
  | { kind: "rolling"; count: number; unit: "day" | "week" | "month" | "year" }
  /** The last calendar period up to the same point in it, for a range that starts with this one: "same days last month". */
  | { kind: "calendar"; unit: "week" | "month" | "quarter" | "year" }
  /** The same number of days straight before a range of fixed days (inclusive ISO days): "Mar 1 – Mar 14". Whole months before whole months are this too, written by their dates ("Oct 1 – Dec 31"). */
  | { kind: "custom"; from: string; to: string }
  /** The calendar month before a range of one whole month: "February". `month` is 1 to 12. */
  | { kind: "month"; year: number; month: number }
  /** The calendar year before a range of one whole year: "2025". */
  | { kind: "year"; year: number }
  /** The same range one year earlier. */
  | { kind: "lastYear" };

/** What `previousRange` finds: the filter list to work the comparison over, and what it is against. */
export interface PreviousRange {
  /** The whole list for the comparison: every filter of the range's list, with the ones that held `column` to a range swapped for the earlier range. */
  filters: FilterSpec[];
  period: ComparedPeriod;
  /** `period` in English: "previous 30 days", "same days last month", "same period last year", "Mar 1 – Mar 14". */
  label: string;
}

const DAY = 86_400_000;
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const RANGE_OPS = new Set<FilterOp>(["since", "gte", "gt", "lt", "lte", "between"]);

const isoDay = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** An ISO day (`2026-03-01`, or a time at midnight UTC) as its UTC start in milliseconds; undefined for anything else. */
function dayMs(value: unknown): number | undefined {
  if (typeof value !== "string") return undefined;
  const found = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]00:00(?::00(?:\.0+)?)?Z?)?$/.exec(value.trim());
  if (!found) return undefined;
  const ms = Date.UTC(Number(found[1]), Number(found[2]) - 1, Number(found[3]));
  return isoDay(ms) === `${found[1]}-${found[2]}-${found[3]}` ? ms : undefined;
}

/** A UTC day moved by whole months, the day of the month kept or, where the month is shorter, its last day. */
function addMonths(ms: number, months: number): number {
  const date = new Date(ms);
  const [year, month] = [date.getUTCFullYear(), date.getUTCMonth() + months];
  const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Date.UTC(year, month, Math.min(date.getUTCDate(), length));
}

/** The range a filter list holds a column to, as its first day and the day after its last (UTC ms), with how it is written. */
function selectedRange(own: FilterSpec[], now: Date): { from: number; to: number; period: ComparedPeriod | "fixed"; today: number } | undefined {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const since = own.find((filter) => filter.op === "since" && filter.values?.length === 1);
  if (since) {
    const range = String(since.values![0]).trim().toLowerCase();
    const start = sinceStart(range, now);
    if (!start) return undefined;
    const ago = /^(\d{1,4})([dwmy])$/.exec(range);
    if (ago) {
      const count = Number(ago[1]);
      if (count === 0) return undefined;
      return { from: start.getTime(), to: today + DAY, today, period: { kind: "rolling", count, unit: { d: "day", w: "week", m: "month", y: "year" }[ago[2] as "d" | "w" | "m" | "y"] as "day" } };
    }
    return { from: start.getTime(), to: today + DAY, today, period: { kind: "calendar", unit: range as "week" } };
  }
  const between = own.find((filter) => filter.op === "between" && filter.values?.length === 2);
  if (between) {
    const [from, last] = [dayMs(between.values![0]), dayMs(between.values![1])];
    return from !== undefined && last !== undefined && last >= from ? { from, to: last + DAY, today, period: "fixed" } : undefined;
  }
  const from = dayMs(own.find((filter) => filter.op === "gte")?.values?.[0]);
  const before = dayMs(own.find((filter) => filter.op === "lt")?.values?.[0]);
  const last = dayMs(own.find((filter) => filter.op === "lte")?.values?.[0]);
  const to = before ?? (last === undefined ? undefined : last + DAY);
  // A range with only one end is no range: there is nothing to be the same length as.
  return from !== undefined && to !== undefined && to > from ? { from, to, today, period: "fixed" } : undefined;
}

/** A range in words with no year ("Mar 1 – Mar 14"), or with it ("Dec 20, 2025 – Jan 2, 2026") when it crosses years or is not in the year of `now`. */
function daysWords(from: string, to: string, now?: Date): string {
  const [a, b] = [new Date(`${from}T00:00:00Z`), new Date(`${to}T00:00:00Z`)];
  const write = (date: Date, year: boolean) => `${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}${year ? `, ${date.getUTCFullYear()}` : ""}`;
  const year = a.getUTCFullYear() !== b.getUTCFullYear() || (now !== undefined && a.getUTCFullYear() !== now.getUTCFullYear());
  return from === to ? write(a, false) : `${write(a, year)} – ${write(b, year)}`;
}

/** `period` in English, the years of a range of days written when it is not within the year of `now`. A host writes its own from the parts. */
export function previousRangeWords(period: ComparedPeriod, now?: Date): string {
  switch (period.kind) {
    case "rolling":
      return `previous ${period.count === 1 ? period.unit : `${period.count} ${period.unit}s`}`;
    case "calendar":
      return `same days last ${period.unit}`;
    case "lastYear":
      return "same period last year";
    case "month":
      return `${MONTH_NAMES[period.month - 1]}${now !== undefined && period.year === now.getUTCFullYear() ? "" : ` ${period.year}`}`;
    case "year":
      return String(period.year);
    case "custom":
      return daysWords(period.from, period.to, now);
  }
}

/**
 * The filters for a comparison with the range just before the one a filter list holds a column to ("the previous
 * 30 days", "last month so far", "the same days a year ago"), or undefined when the list holds no bounded range on
 * that column: all time, or a range open at one end, has nothing to be compared with.
 *
 * `"period"` is the range of the same length that ends where the selected one starts. A rolling range (`since` "30d",
 * "4w", "3m", "1y") stays relative: the earlier one is worked out from the same UTC day start as `sinceStart`, so it
 * moves once a day and is never stale in a saved page. A `since` that starts a calendar period ("week", "month",
 * "quarter", "year": this one so far) is compared with the last such period up to the same point in it, so the
 * 12th of the month is set against the 1st to the 12th of last month and not against all of it. A range of fixed
 * days (`gte` with `lt` or `lte`, or `between`) is compared with the same number of days straight before it, except
 * that whole calendar months (from the 1st of a month to the last day of a month, one or several) are compared with
 * the same number of whole months before: March with February, a quarter with the quarter before it, a year with the
 * year before, and not with 28 or 90 days that cut into the month before.
 * `"year"` is the same range a year earlier, 29 February becoming the 28th.
 *
 * Every filter of the list is kept except those that hold the column to a range (`since`, `gte`, `gt`, `lt`, `lte`,
 * `between`), which are replaced by the earlier range as `gte` and `lt`; other filters on the column stay. A rolling
 * range counts today, so "30d" covers 31 days and the 30 before it are the "previous 30 days".
 */
export function previousRange(specs: FilterSpec[], column: string, previous: "period" | "year", now: Date = new Date()): PreviousRange | undefined {
  const range = selectedRange(specs.filter((spec) => spec.column === column), now);
  if (!range) return undefined;
  const { from, to, today } = range;
  let [start, end] = [from, from];
  let period: ComparedPeriod;
  if (previous === "year") {
    // The last day moves a year back and the day after it follows, so a 28 February that was a 29th loses no day.
    [start, end, period] = [addMonths(from, -12), addMonths(to - DAY, -12) + DAY, { kind: "lastYear" }];
  } else if (range.period !== "fixed" && range.period.kind === "rolling") {
    const { count, unit } = range.period;
    period = range.period;
    start = unit === "day" ? from - count * DAY : unit === "week" ? from - count * 7 * DAY : addMonths(from, -count * (unit === "month" ? 1 : 12));
    end = from;
  } else if (range.period !== "fixed" && range.period.kind === "calendar") {
    const { unit } = range.period;
    period = range.period;
    const [year, month] = [new Date(from).getUTCFullYear(), new Date(from).getUTCMonth()];
    start = unit === "week" ? from - 7 * DAY : unit === "month" ? Date.UTC(year, month - 1, 1) : unit === "quarter" ? Date.UTC(year, month - 3, 1) : Date.UTC(year - 1, 0, 1);
    // As far into the last period as this one is into its own, and no further than its end.
    end = Math.min(start + (today - from + DAY), from);
  } else {
    const [a, b] = [new Date(from), new Date(to)];
    const months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
    const whole = a.getUTCDate() === 1 && b.getUTCDate() === 1 && months > 0;
    const length = whole ? from - addMonths(from, -months) : to - from;
    [start, end] = [from - length, from];
    const first = new Date(start);
    period =
      whole && months === 1
        ? { kind: "month", year: first.getUTCFullYear(), month: first.getUTCMonth() + 1 }
        : whole && months === 12 && a.getUTCMonth() === 0
          ? { kind: "year", year: first.getUTCFullYear() }
          : { kind: "custom", from: isoDay(start), to: isoDay(from - DAY) };
  }
  const kept = specs.filter((spec) => !(spec.column === column && RANGE_OPS.has(spec.op)));
  const filters: FilterSpec[] = [...kept, { column, op: "gte", values: [isoDay(start)] }, { column, op: "lt", values: [isoDay(end)] }];
  return { filters, period, label: previousRangeWords(period, now) };
}

/** A calendar month: `month` is 1 to 12. */
export interface CalendarMonth {
  year: number;
  month: number;
}

/** The two months a Metric compares when the page's date filter holds no bounded range. */
export interface LatestMonths {
  /** The latest complete month in the data. */
  latest: CalendarMonth;
  /** What it is compared with: the month before it, or the same month a year earlier. */
  against: CalendarMonth;
  /** Whether the labels name the years: the two months are not in one year, or not in the year of the latest date. */
  years: boolean;
}

/** A date or timestamp written as ISO text (or a `Date`), as its UTC year, month and day; undefined for anything else, which then has no latest month. */
function dateParts(value: unknown): { year: number; month: number; day: number } | undefined {
  const text = value instanceof Date ? (Number.isNaN(value.getTime()) ? "" : value.toISOString()) : typeof value === "string" ? value.trim() : "";
  const found = /^(\d{4})-(\d{2})(?:-(\d{2}))?(?![\d])/.exec(text);
  if (!found) return undefined;
  const [year, month, day] = [Number(found[1]), Number(found[2]), found[3] === undefined ? 1 : Number(found[3])];
  return month >= 1 && month <= 12 && day >= 1 && day <= new Date(Date.UTC(year, month, 0)).getUTCDate() ? { year, month, day } : undefined;
}

const monthNumber = (at: CalendarMonth) => at.year * 12 + at.month - 1;
const monthOf = (number: number): CalendarMonth => ({ year: Math.floor(number / 12), month: (number % 12) + 1 });

/**
 * The month a Metric reports on when the page holds no bounded date range ("All time", or a range open at one end), from
 * the latest and earliest dates of the rows it is over, which the engine finds (`max` and `min` of the column): never from
 * today's date, so a page over data that ended months ago still has a latest month.
 *
 * The latest month is that of the latest date when that date is the first or the last day of its month (a column of
 * month starts reads its own last month; a daily column that has reached the end of its month is complete) and the month
 * before it otherwise, since the latest month is still filling. It is compared with the month before it (`"period"`) or
 * with the same month a year earlier (`"year"`). There is no comparison, and the answer is undefined, when either date
 * is not a date (a missing value, a number, text), when the earliest date is not before the start of the latest month
 * (one month of data) and, for `"year"`, when it is not before the end of the month a year earlier.
 */
export function latestMonths(latest: unknown, earliest: unknown, previous: "period" | "year"): LatestMonths | undefined {
  const last = dateParts(latest);
  const first = dateParts(earliest);
  if (!last || !first) return undefined;
  const filled = last.day === 1 || last.day === new Date(Date.UTC(last.year, last.month, 0)).getUTCDate();
  const current = monthOf(monthNumber(last) - (filled ? 0 : 1));
  const against = monthOf(monthNumber(current) - (previous === "year" ? 12 : 1));
  // Nothing in the data before the end of the month it is compared with: there is nothing to say.
  if (monthNumber(first) > monthNumber(against)) return undefined;
  return { latest: current, against, years: current.year !== against.year || current.year !== last.year };
}

/** The filters for one whole month of a column: `specs` without any filter on the column (a month is compared whole), with the month as `gte` and `lt`. */
export function monthFilters(specs: FilterSpec[], column: string, at: CalendarMonth): FilterSpec[] {
  const day = (month: CalendarMonth) => `${String(month.year).padStart(4, "0")}-${String(month.month).padStart(2, "0")}-01`;
  return [...specs.filter((spec) => spec.column !== column), { column, op: "gte", values: [day(at)] }, { column, op: "lt", values: [day(monthOf(monthNumber(at) + 1))] }];
}
