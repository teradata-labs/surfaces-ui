import { type CalendarMonth, type ComparedPeriod, type DataSource, type FilterSpec, type LatestMonths, collect, filtersFromSpec, latestMonths, monthFilters, previousRange } from "@surfaces-ui/data";
import { useEffect, useState } from "react";
import { AGGREGATE_FUNCTIONS, type ChartAggregate } from "../chart/Chart.js";
import { useDataSource } from "../data/DataSourceProvider.js";
import { DataNotes, dataNotes } from "../data/DataNotes.js";
import { type DataMessages, ReportError } from "../data/messages.js";
import { chartValue, numericValue } from "../data/format.js";
import { dateFormat, label as text, numberFormat } from "../locale/locale.js";
import { type FilterInit, type TimeTravelInit, messageOf } from "../data/useRowWindow.js";

export interface MetricProps extends DataMessages {
  /** `false` keeps a named earlier period in the one change line ("+12% from 800 last month"), for a Metric beside one that already shows that figure. */
  earlierFigure?: boolean;
  /** Draws the label and the number as one line of text, with no card, to read among sentences. */
  line?: boolean;
  sourceId: string;
  /** The base SQL. The engine reduces it to the one number. */
  sql: string;
  /** Column to summarise. Optional only for `count`, which then counts rows. */
  column?: string;
  aggregate: ChartAggregate;
  /** For `percentile`: a fraction from 0 to 1. Defaults to 0.9. */
  percentile?: number;
  label: string;
  /** How the number is written. Defaults to "number". */
  format?: "number" | "compact" | "currency" | "percent";
  /** ISO 4217 code for `currency`. Defaults to USD. */
  currency?: string;
  filters?: FilterInit[];
  timeTravel?: TimeTravelInit;
  /** ISO 8601 time of the run this belongs to; see `RowWindowQuery.notBefore`. */
  notBefore?: string;
  /**
   * The same number over other rows, to compare with: the month before, last year, the plan. The engine works it out
   * with these filters in place of `filters`, and the metric says how far the number moved from it.
   */
  compare?: MetricCompare | MetricComparePrevious;
  /**
   * The filters as they were written (`FilterSpec[]`, where `filters` are what the engine takes), for a `compare` that
   * is `previous`: it reads the range on its `column` from these, since a rolling "last 30 days" must stay relative.
   * Without them, or without a range on that column, the change is the latest complete month against the one before.
   */
  ranges?: FilterSpec[];
  /** The day the ranges are worked out from. Defaults to now; a host or test fixes it. */
  now?: Date;
  dataSource?: DataSource;
  className?: string;
}

export interface MetricCompare {
  /**
   * The rows to compare with. They replace the metric's own `filters` on the columns they name and leave its others
   * (a page-wide tier filter) in force, so "this month" against "last month" still follows the page. An empty list
   * compares with every row.
   */
  filters: FilterInit[];
  /**
   * Another query for the number to compare with, over the same column and aggregate, when the rows are not told apart
   * by a filter (this period's and last period's figures are two queries). With it, an empty `filters` means the
   * metric's own `filters` stay in force on it.
   */
  sql?: string;
  /**
   * What they are, after the change: "last month", "plan". It is also the heading of the earlier figure, which is
   * drawn beside the number (with the change as a short element of its own) rather than only inside the change line.
   */
  label: string;
  /** What the metric's own number is, above it: "This month", "2026". Shown only beside an earlier figure. */
  current?: string;
  /** Which way is good, to back the words with a tone: "up" for revenue, "down" for cost. Left out, no tone. */
  better?: "up" | "down";
}

/**
 * The same number over the range just before the one the page's date filter selects. `"period"` is the range of the
 * same length straight before it ("the previous 30 days"); `"year"` the same range a year earlier. It follows the
 * range as it changes. While the filters hold no bounded range on `column` ("All time", or a range open at one end)
 * there is no range to be before, so it reports the latest complete month of the rows against the month before it
 * (`"year"`: the same month a year earlier), "Apr vs Mar", with both months' values; the number itself stays the
 * whole of the rows. The latest month is found from the data (`latestMonths`), and a `label` is not used for it.
 */
export interface MetricComparePrevious {
  previous: "period" | "year";
  /** The date column the range is on, as the page's date filter writes it. */
  column: string;
  /** What the other range is, after the change. Left out, it is worked out in words from the range: "previous 30 days", "Mar 1 – Mar 14". Given, it also heads the earlier figure drawn beside the number. */
  label?: string;
  /** What the metric's own number is, above it: "This month", "2026". Shown only beside an earlier figure. */
  current?: string;
  /** Which way is good, to back the words with a tone. Left out, no tone. */
  better?: "up" | "down";
}

/** How far a number moved from the one it is compared with. `share` is undefined when there is nothing to divide by. */
export function metricChange(value: number, previous: number): { direction: "up" | "down" | "same"; difference: number; share: number | undefined } {
  const difference = value - previous;
  return { direction: difference > 0 ? "up" : difference < 0 ? "down" : "same", difference, share: previous === 0 ? undefined : Math.abs(difference / previous) };
}

/** The rows a comparison is worked out over: the metric's own filters, with those on the columns `compare` names swapped for its. */
export function comparedFilters(own: FilterInit[] | undefined, compare: FilterInit[]): FilterInit[] {
  if (compare.length === 0) return compare;
  const named = new Set(compare.map((filter) => filter.column));
  return [...(own ?? []).filter((filter) => !named.has(filter.column)), ...compare];
}

/** Writes a number the way a headline figure is read. */
export function formatMetric(value: number, format: MetricProps["format"] = "number", currency = "USD"): string {
  const options: Intl.NumberFormatOptions =
    format === "currency"
      ? // Cents only under a thousand: "$1,904" sits beside "$498.2K" as one way of writing money.
        Math.abs(value) >= 100_000
        ? { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 }
        : Math.abs(value) >= 1_000
          ? { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 0 }
          : { style: "currency", currency, maximumFractionDigits: 2 }
      : format === "percent"
        ? { style: "percent", maximumFractionDigits: 1 }
        : format === "compact"
          ? { notation: "compact", maximumFractionDigits: 1 }
          : { maximumFractionDigits: Math.abs(value) >= 10 ? 1 : 2 };
  return numberFormat(options).format(value);
}

/**
 * One headline number worked out by the engine from a query: a total, an
 * average, a count. Unlike a number written into a page, it follows the
 * data and any filters applied.
 */
export function Metric(props: MetricProps) {
  const { sourceId, sql, column, aggregate, percentile, label, format, currency, filters, timeTravel, notBefore, compare } = props;
  const dataSource = useDataSource(props.dataSource);
  const [state, setState] = useState<{ value?: number | null; previous?: number | null; latest?: number | null; months?: LatestMonths; error?: string; loading: boolean; notes?: string[] }>({ loading: true });
  const now = props.now ?? new Date();
  // Worked out when drawn, from the day, so a range that moves daily is not stale; the query is sent again only when it differs.
  const earlier = compare && "previous" in compare ? previousRange(props.ranges ?? [], compare.column, compare.previous, now) : undefined;
  // No bounded range on the column: the latest complete month of the data against the one before it.
  const recent = compare && "previous" in compare && !earlier ? { column: compare.column, previous: compare.previous } : undefined;
  // A comparison that is another query, not other rows of this one.
  const otherSql = compare && !("previous" in compare) ? compare.sql : undefined;
  const against = compare ? ("previous" in compare ? (earlier ? { filters: earlier.filters, period: earlier.period } : recent) : compare.filters) : undefined;
  const key = JSON.stringify([sourceId, sql, column, aggregate, percentile, filters, timeTravel, notBefore, against, otherSql], (_, v) => (typeof v === "bigint" ? `${v}n` : v));

  useEffect(() => {
    const controller = new AbortController();
    setState((previous) => ({ ...previous, loading: true, error: undefined }));
    const measure = (over: FilterInit[] | undefined, baseSql = sql) =>
      collect(
        dataSource.execute(
          {
            sourceId,
            timeTravel,
            notBefore,
            query: {
              baseSql,
              filters: over,
              aggregates: [{ function: AGGREGATE_FUNCTIONS[aggregate], column: column ?? "", alias: "value", percentile: aggregate === "percentile" ? (percentile ?? 0.9) : 0 }],
            },
          },
          { signal: controller.signal },
        ),
      );
    const read = (result: Awaited<ReturnType<typeof measure>>) => {
      const field = result.table.schema.fields.find((f) => f.name === "value");
      return field ? numericValue(result.table.getChild("value")?.get(0), field.type) : null;
    };
    // The number never waits on its comparison, and a comparison that fails leaves the number standing.
    // Another range's rows are the whole list, worked out from the written filters; a fixed comparison swaps its columns into the metric's own.
    const over = compare ? ("previous" in compare ? (earlier ? safely(() => filtersFromSpec(earlier.filters, now)) : undefined) : otherSql !== undefined && compare.filters.length === 0 ? filters : comparedFilters(filters, compare.filters)) : undefined;
    if (recent) {
      // The number never waits on the months: one lookup of the latest and earliest dates (kept for the next draw), then the two months.
      const lookup = latestDates(dataSource, [sourceId, sql, recent.column, filters, timeTravel, notBefore], () =>
        collect(
          dataSource.execute(
            {
              sourceId,
              timeTravel,
              notBefore,
              query: {
                baseSql: sql,
                filters,
                aggregates: [
                  { function: AGGREGATE_FUNCTIONS.max, column: recent.column, alias: "latest", percentile: 0 },
                  { function: AGGREGATE_FUNCTIONS.min, column: recent.column, alias: "earliest", percentile: 0 },
                ],
              },
            },
            {},
          ),
        ).then((result) => {
          const one = (name: string) => {
            const field = result.table.schema.fields.find((f) => f.name === name);
            return field ? chartValue(result.table.getChild(name)?.get(0), field.type) : null;
          };
          return { latest: one("latest"), earliest: one("earliest") };
        }),
      );
      const inMonth = (months: CalendarMonth) => measure([...(filters ?? []).filter((filter) => filter.column !== recent.column), ...filtersFromSpec(monthFilters([], recent.column, months))]).then(read, () => null);
      Promise.all([
        measure(filters),
        lookup
          .then((dates) => {
            const months = latestMonths(dates.latest, dates.earliest, recent.previous);
            if (!months || controller.signal.aborted) return undefined;
            return Promise.all([inMonth(months.latest), inMonth(months.against)]).then(([latest, previous]) => ({ months, latest, previous }));
          })
          .catch(() => undefined),
      ])
        .then(([result, found]) => {
          if (controller.signal.aborted) return;
          setState({ value: read(result), months: found?.months, latest: found?.latest, previous: found?.previous, loading: false, notes: dataNotes(result.header.notices) });
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) setState({ error: messageOf(error), loading: false });
        });
      return () => controller.abort();
    }
    Promise.all([measure(filters), over || otherSql !== undefined ? measure(over, otherSql ?? sql).then(read, () => null) : undefined])
      .then(([result, previous]) => {
        if (controller.signal.aborted) return;
        setState({ value: read(result), previous, loading: false, notes: dataNotes(result.header.notices) });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setState({ error: messageOf(error), loading: false });
      });
    return () => controller.abort();
  }, [dataSource, key]); // eslint-disable-line react-hooks/exhaustive-deps

  // A named earlier period and its figure are drawn as figures beside the number, not only inside the change line.
  const named = compare?.label;
  const beside = props.earlierFigure !== false && !!named && !recent && !state.error && typeof state.value === "number" && typeof state.previous === "number" && (!("previous" in compare!) || !!earlier);
  if (beside) {
    const write = (n: number) => formatMetric(n, format, currency);
    const then = state.previous as number;
    const now = state.value as number;
    const against = "previous" in compare! ? earlierCompare(compare as MetricComparePrevious, earlier!.period, props.now ?? new Date()) : compare!;
    return (
      <div className={["sf-a2-stat sf-metric", props.className].filter(Boolean).join(" ")} aria-busy={state.loading} data-beside="">
        <span className="sf-a2-stat-label">{label}</span>
        <div className="sf-metric-beside">
          <div className="sf-metric-periods">
            <span className="sf-metric-now">
              {compare.current && <span className="sf-metric-period">{compare.current}</span>}
              <span className="sf-a2-stat-value">{write(now)}</span>
            </span>
            <MetricChange value={now} previous={then} bare compare={against} format={format} write={write} />
            <span className="sf-metric-then">
              <span className="sf-metric-period">{named![0]!.toUpperCase() + named!.slice(1)}</span>
              <span className="sf-metric-figure">{write(then)}</span>
            </span>
          </div>
          {/* In a narrow card the figure and the short move give way to the one line. */}
          <div className="sf-metric-line">
            <MetricChange value={now} previous={then} compare={against} format={format} write={write} />
          </div>
        </div>
        <DataNotes notes={state.notes} />
      </div>
    );
  }
  return (
    <div className={["sf-a2-stat sf-metric", props.className].filter(Boolean).join(" ")} aria-busy={state.loading} data-line={props.line ? "" : undefined}>
      <span className="sf-a2-stat-label">{label}</span>
      {state.error ? (
        <span className="sf-metric-error" role="alert" data-error={state.error}>
          {props.errorMessage ?? state.error}
          <ReportError error={state.error} onError={props.onError} />
        </span>
      ) : (
        <span className="sf-a2-stat-value">{state.value === undefined ? text("metric.loading") : state.value === null ? (props.emptyMessage ?? text("metric.none")) : formatMetric(state.value, format, currency)}</span>
      )}
      {recent && !state.error && state.months && typeof state.latest === "number" && typeof state.previous === "number" && (
        <MetricChange value={state.latest} previous={state.previous} compare={monthsCompare(state.months, (compare as MetricComparePrevious).better, formatMetric(state.latest, format, currency))} format={format} write={(n) => formatMetric(n, format, currency)} />
      )}
      {compare && !recent && !state.error && typeof state.value === "number" && state.previous !== undefined && (!("previous" in compare) || earlier) && (
        <MetricChange value={state.value} previous={state.previous} compare={"previous" in compare ? earlierCompare(compare, earlier!.period, now) : compare} format={format} write={(n) => formatMetric(n, format, currency)} />
      )}
      <DataNotes notes={state.notes} />
    </div>
  );
}

/** The latest and earliest dates of the rows a Metric is over, kept for a while per source, query and filters, so a redraw or a second Metric over the same rows does not ask again. */
const kept = new WeakMap<object, Map<string, { at: number; found: Promise<{ latest: unknown; earliest: unknown }> }>>();
const KEPT_FOR = 60_000;
function latestDates(source: object, key: unknown[], ask: () => Promise<{ latest: unknown; earliest: unknown }>) {
  const known = kept.get(source) ?? new Map<string, { at: number; found: Promise<{ latest: unknown; earliest: unknown }> }>();
  kept.set(source, known);
  const name = JSON.stringify(key, (_, v) => (typeof v === "bigint" ? `${v}n` : v));
  const had = known.get(name);
  if (had && Date.now() - had.at < KEPT_FOR) return had.found;
  const found = ask();
  known.set(name, { at: Date.now(), found });
  // A lookup that fails is not kept.
  found.catch(() => known.delete(name));
  return found;
}

function safely<T>(run: () => T): T | undefined {
  try {
    return run();
  } catch {
    return undefined;
  }
}

/** A range of days in the reader's words: "Mar 1 – Mar 14", with the year when it is not in this one. */
function daysText(from: string, to: string, now: Date): string {
  const [a, b] = [new Date(`${from}T00:00:00Z`), new Date(`${to}T00:00:00Z`)];
  const year = a.getUTCFullYear() !== b.getUTCFullYear() || a.getUTCFullYear() !== now.getUTCFullYear();
  const write = dateFormat({ month: "short", day: "numeric", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
  return from === to ? write.format(a) : `${write.format(a)} – ${write.format(b)}`;
}

const PREVIOUS_ONE = { day: "metric.previousOne.day", week: "metric.previousOne.week", month: "metric.previousOne.month", year: "metric.previousOne.year" } as const;
const PREVIOUS = { day: "metric.previous.day", week: "metric.previous.week", month: "metric.previous.month", year: "metric.previous.year" } as const;
const SAME_DAYS = { week: "metric.sameDays.week", month: "metric.sameDays.month", quarter: "metric.sameDays.quarter", year: "metric.sameDays.year" } as const;

/** What a comparison with the range before is against, in the reader's words, as the line reads it and as it is said. */
function earlierCompare(compare: MetricComparePrevious, period: ComparedPeriod, now: Date): MetricCompare & { words: { shown: string; said: string } } {
  const shown =
    compare.label ??
    (period.kind === "rolling"
      ? period.count === 1
          ? text(PREVIOUS_ONE[period.unit])
          : text(PREVIOUS[period.unit], { count: period.count })
      : period.kind === "calendar"
        ? text(SAME_DAYS[period.unit])
        : period.kind === "lastYear"
          ? text("metric.lastYear")
          : period.kind === "month"
            ? dateFormat({ month: "long", ...(period.year === now.getUTCFullYear() ? {} : { year: "numeric" }), timeZone: "UTC" }).format(new Date(Date.UTC(period.year, period.month - 1, 1)))
            : period.kind === "year"
              ? String(period.year)
              : daysText(period.from, period.to, now));
  // "in February", "in 2025", "in the previous 30 days"; a stretch of dates is "for Mar 1 – Mar 14".
  const said = compare.label !== undefined || period.kind === "custom" ? text("metric.saidFor", { label: shown }) : period.kind === "month" || period.kind === "year" ? text("metric.saidInName", { label: shown }) : text("metric.saidIn", { label: shown });
  return { filters: [], label: shown, better: compare.better, words: { shown, said } };
}

/** The two months a change is between, in the reader's words: "Apr vs Mar" as the line reads, and "April compared with March" as it is said; the year is named where the months differ in it or it is not the data's latest year. */
function monthsCompare(months: LatestMonths, better: "up" | "down" | undefined, value: string): Pick<MetricCompare, "label" | "better"> & { months: { line(previous: string): string; aloud(lead: string, previous: string): string } } {
  const name = (at: CalendarMonth, long: boolean) => dateFormat({ month: long ? "long" : "short", ...(months.years ? { year: "numeric" } : {}), timeZone: "UTC" }).format(new Date(Date.UTC(at.year, at.month - 1, 1)));
  const short = text("metric.months", { latest: name(months.latest, false), against: name(months.against, false) });
  return {
    label: short,
    better,
    months: {
      line: (previous) => text("metric.monthsLine", { months: short, value, previous }),
      aloud: (lead, previous) => text("metric.monthsAloud", { lead, latest: name(months.latest, true), value, against: name(months.against, true), previous }),
    },
  };
}

/** A real minus sign, which is what a screen reader says as "minus" and a hyphen is not. */
const MINUS = "\u2212";

/**
 * How far a number moved from the one it is compared with: an arrow and a signed figure ("+12.4% from 2,000 last
 * month"), with the same said in words for a screen reader ("Up 12.4% from 2,000 last month"). A rate (`format:
 * "percent"`) moves in percentage points, never a percent of a percent; a base of zero has no percent, so the
 * change is the amount. Shared with `MetricTree`.
 */
export function MetricChange({ value, previous, compare, write, format, bare }: { value: number; previous: number | null; compare: Pick<MetricCompare, "label" | "better"> & { filters?: FilterInit[]; words?: { shown: string; said: string }; months?: { line(previous: string): string; aloud(lead: string, previous: string): string } }; write(value: number): string; format?: MetricProps["format"]; /** Only the move (an arrow and a signed figure): the earlier figure is drawn beside it. */ bare?: boolean }) {
  if (previous === null) return <span className="sf-metric-change">{text("metric.noCompare", { label: compare.label })}</span>;
  const { difference, share } = metricChange(value, previous);
  const apart = Math.abs(difference);
  // What the move is, as a number to show and the words to say it.
  const points = format === "percent";
  const one = numberFormat({ maximumFractionDigits: 1 });
  const size = points ? Math.round(apart * 1000) / 10 : share === undefined ? apart : Math.round(share * 1000) / 10;
  const shown = points ? text("metric.pts", { points: one.format(size) }) : share === undefined ? write(apart) : `${one.format(size)}%`;
  const said = points ? text("metric.ptsSaid", { points: one.format(size) }) : shown;
  // A move too small to show in the figure reads as none.
  const direction = size === 0 ? "same" : difference > 0 ? "up" : "down";
  const tone = direction === "same" || !compare.better ? undefined : direction === compare.better ? "success" : "danger";
  // A range found from the page's own is worded as a comparison ("vs previous 30 days ($2,157)") and said in a sentence ("from $2,157 in the previous 30 days").
  const against = compare.months ? compare.months.line(write(previous)) : compare.words ? text("metric.vs", { previous: write(previous), label: compare.words.shown }) : text("metric.against", { previous: write(previous), label: compare.label });
  const aloud = compare.words ? text("metric.from", { previous: write(previous), said: compare.words.said }) : against;
  const sentence = (lead: string) => (compare.months ? compare.months.aloud(lead, write(previous)) : `${lead} ${aloud}`);
  if (direction === "same") {
    return (
      <span className="sf-metric-change" data-direction="same">
        <span className="sf-metric-moved">{text("metric.same")}</span>
        {!bare && <> <span className="sf-metric-against">{against}</span></>}
      </span>
    );
  }
  return (
    <span className="sf-metric-change" data-direction={direction} data-tone={tone}>
      {/* The arrow and the sign say which way, and the words say it again to a screen reader, so nothing rests on the colour. */}
      <svg className="sf-metric-arrow" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" fill="currentColor">
        <path d={direction === "up" ? "M6 2l4.5 7h-9z" : "M6 10L1.5 3h9z"} />
      </svg>
      <span aria-hidden="true">
        <span className="sf-metric-moved">{`${direction === "up" ? "+" : MINUS}${shown}`}</span>
        {!bare && <> <span className="sf-metric-against">{against}</span></>}
      </span>
      <span className="sf-a2-visually-hidden">{sentence(text(direction === "up" ? "metric.up" : "metric.down", { change: said }))}</span>
    </span>
  );
}
