import { type DataSource, collect } from "@surfaces-ui/data";
import { useEffect, useState } from "react";
import { AGGREGATE_FUNCTIONS, type ChartAggregate } from "../chart/Chart.js";
import { useDataSource } from "../data/DataSourceProvider.js";
import { DataNotes, dataNotes } from "../data/DataNotes.js";
import type { DataMessages } from "../data/messages.js";
import { QueryFailure } from "../data/QueryFailure.js";
import { numericValue } from "../data/format.js";
import { label as text, numberFormat } from "../locale/locale.js";
import { type FilterInit, type TimeTravelInit, messageOf } from "../data/useRowWindow.js";

export interface MetricProps extends DataMessages {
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
  compare?: MetricCompare;
  /** Draws the label and the number alone, with no card around them, for a page that lays its own figures out. */
  plain?: boolean;
  /** `lead` draws the number large: the one figure a page leads with. */
  size?: "lead";
  dataSource?: DataSource;
  className?: string;
}

export interface MetricCompare {
  /** The rows to compare with, in place of the metric's own `filters`. */
  filters: FilterInit[];
  /** What they are, after the change: "last month", "plan". */
  label: string;
  /** Which way is good, to back the words with a tone: "up" for revenue, "down" for cost. Left out, no tone. */
  better?: "up" | "down";
}

/** How far a number moved from the one it is compared with. `share` is undefined when there is nothing to divide by. */
export function metricChange(value: number, previous: number): { direction: "up" | "down" | "same"; difference: number; share: number | undefined } {
  const difference = value - previous;
  return { direction: difference > 0 ? "up" : difference < 0 ? "down" : "same", difference, share: previous === 0 ? undefined : Math.abs(difference / previous) };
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
          : { maximumFractionDigits: 2 };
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
  const [state, setState] = useState<{ value?: number | null; previous?: number | null; error?: string; loading: boolean; notes?: string[] }>({ loading: true });
  // Counted up by "Try again" on a failure, so the same query is asked once more.
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify([sourceId, sql, column, aggregate, percentile, filters, timeTravel, notBefore, compare?.filters], (_, v) => (typeof v === "bigint" ? `${v}n` : v));

  useEffect(() => {
    const controller = new AbortController();
    setState((previous) => ({ ...previous, loading: true, error: undefined }));
    const measure = (over: FilterInit[] | undefined) =>
      collect(
        dataSource.execute(
          {
            sourceId,
            timeTravel,
            notBefore,
            query: {
              baseSql: sql,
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
    Promise.all([measure(filters), compare ? measure(compare.filters).then(read, () => null) : undefined])
      .then(([result, previous]) => {
        if (controller.signal.aborted) return;
        setState({ value: read(result), previous, loading: false, notes: dataNotes(result.header.notices) });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setState({ error: messageOf(error), loading: false });
      });
    return () => controller.abort();
  }, [dataSource, key, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={["sf-a2-stat sf-metric", props.className].filter(Boolean).join(" ")} data-plain={props.plain ? "" : undefined} data-size={props.size} aria-busy={state.loading}>
      <span className="sf-a2-stat-label">{label}</span>
      {state.error ? (
        <QueryFailure error={state.error} message={props.errorMessage} onError={props.onError} onRetry={() => setAttempt((n) => n + 1)} compact />
      ) : (
        <span className="sf-a2-stat-value">{state.value === undefined ? text("metric.loading") : state.value === null ? (props.emptyMessage ?? text("metric.none")) : formatMetric(state.value, format, currency)}</span>
      )}
      {compare && !state.error && typeof state.value === "number" && state.previous !== undefined && <MetricChange value={state.value} previous={state.previous} compare={compare} write={(n) => formatMetric(n, format, currency)} />}
      <DataNotes notes={state.notes} />
    </div>
  );
}

/** How far a number moved from the one it is compared with, in words with an arrow. Shared with `MetricTree`. */
export function MetricChange({ value, previous, compare, write }: { value: number; previous: number | null; compare: MetricCompare; write(value: number): string }) {
  if (previous === null) return <span className="sf-metric-change">{text("metric.noCompare", { label: compare.label })}</span>;
  const { direction, difference, share } = metricChange(value, previous);
  const change = share === undefined ? write(Math.abs(difference)) : numberFormat({ style: "percent", maximumFractionDigits: 1 }).format(share);
  const tone = direction === "same" || !compare.better ? undefined : direction === compare.better ? "success" : "danger";
  return (
    <span className="sf-metric-change" data-direction={direction} data-tone={tone}>
      {/* The arrow says which way; the words say it again, so nothing rests on the colour. */}
      {direction !== "same" && (
        <svg className="sf-metric-arrow" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" fill="currentColor">
          <path d={direction === "up" ? "M6 2l4.5 7h-9z" : "M6 10L1.5 3h9z"} />
        </svg>
      )}
      <span className="sf-metric-moved">{direction === "same" ? text("metric.same") : text(direction === "up" ? "metric.up" : "metric.down", { change })}</span>{" "}
      <span className="sf-metric-against">{text("metric.against", { previous: write(previous), label: compare.label })}</span>
    </span>
  );
}
