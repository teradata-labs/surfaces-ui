import { type DataSource, collect } from "@surfaces-ui/data";
import { DataType } from "apache-arrow";
import { SortDirection } from "@surfaces-ui/proto";
import type { CSSProperties } from "react";
import { AGGREGATE_FUNCTIONS, type ChartAggregate, type ChartGrain, TIME_GRAINS } from "../chart/Chart.js";
import type { OnContext } from "../controls/context.js";
import { useDataSource } from "../data/DataSourceProvider.js";
import { chartValue, formatCell, numericValue } from "../data/format.js";
import { type DataMessages, ReportError } from "../data/messages.js";
import type { FilterInit } from "../data/useRowWindow.js";
import { label as text, numberFormat } from "../locale/locale.js";
import { queryKey, useQueryState } from "../profile/useQueryState.js";

export interface CohortGridProps extends DataMessages {
  sourceId: string;
  /** The base SQL: a row for each thing counted (an order, a visit), with the group it belongs to and how many periods after the group began it happened. */
  sql: string;
  /** The column that names each group: the month a customer signed up, the release a user started on. */
  cohort: string;
  /** Group a date or time `cohort` column into buckets of this size. */
  cohortGrain?: ChartGrain;
  /** The column holding how many periods after its group began a row happened: 0, 1, 2 and so on. */
  period: string;
  /** What is counted in each cell. Optional only for `count`, which counts rows. */
  column?: string;
  /** How the engine summarises `column` in each cell. Defaults to "count_distinct" with a column and "count" without. */
  aggregate?: ChartAggregate;
  /** "share" writes each cell as a share of its group's first period (retention); "value" writes the number itself. Defaults to "share". */
  show?: "share" | "value";
  /** What a period is called in the column headings: "Month", "Week". Defaults to "Period". */
  periodLabel?: string;
  /** The most groups drawn, the latest kept. Defaults to 24. */
  maxCohorts?: number;
  /** The most periods drawn, from 0. Defaults to 12. */
  maxPeriods?: number;
  filters?: FilterInit[];
  notBefore?: string;
  /** What the grid shows, as its caption. Defaults to "{column} by {cohort} and {period}". */
  label?: string;
  /** Makes each cell a button. */
  onCellClick?(cell: { cohort: string; period: number; value: number; share: number | undefined }): void;
  /** Told what a person chose (`cell.selected`). */
  onContext?: OnContext;
  dataSource?: DataSource;
  className?: string;
}

/** One group of a cohort grid: its name, the size it began at and its value in each period. */
export interface CohortRow {
  cohort: string;
  /** The value in period 0, which every share is of. Undefined when the group has no period 0. */
  size: number | undefined;
  /** By period, from 0. A period the group has not reached, or has no rows in, is undefined. */
  cells: (number | undefined)[];
}

/**
 * Lays grouped rows out as the triangle: the latest `maxCohorts` groups in the order given, and periods 0 to
 * `maxPeriods`. Says whether groups or periods were left out.
 */
export function cohortRows(
  rows: { cohort: string; period: number; value: number }[],
  limits: { maxCohorts: number; maxPeriods: number },
): { rows: CohortRow[]; periods: number; moreCohorts: boolean; morePeriods: boolean } {
  const groups = new Map<string, Map<number, number>>();
  let morePeriods = false;
  for (const row of rows) {
    if (!Number.isInteger(row.period) || row.period < 0) continue;
    if (row.period > limits.maxPeriods) {
      morePeriods = true;
      continue;
    }
    const group = groups.get(row.cohort) ?? new Map<number, number>();
    group.set(row.period, row.value);
    groups.set(row.cohort, group);
  }
  const names = [...groups.keys()];
  const kept = names.slice(-limits.maxCohorts);
  const periods = Math.max(-1, ...kept.flatMap((name) => [...groups.get(name)!.keys()])) + 1;
  return {
    rows: kept.map((cohort) => {
      const group = groups.get(cohort)!;
      const last = Math.max(...group.keys());
      return { cohort, size: group.get(0), cells: Array.from({ length: last + 1 }, (_, period) => group.get(period)) };
    }),
    periods,
    moreCohorts: names.length > kept.length,
    morePeriods,
  };
}

/** A cell as a share of its group's first period. Undefined where there is nothing to divide by. */
export function cohortShare(value: number | undefined, size: number | undefined): number | undefined {
  return value === undefined || size === undefined || size === 0 ? undefined : value / size;
}

/** Every group's cells in one period taken together, as a share of those groups' first periods: the foot of the grid. */
export function cohortAverage(rows: CohortRow[], period: number): number | undefined {
  const reached = rows.filter((row) => row.cells[period] !== undefined && row.size !== undefined && row.size !== 0);
  const size = reached.reduce((sum, row) => sum + row.size!, 0);
  return reached.length === 0 || size === 0 ? undefined : reached.reduce((sum, row) => sum + row.cells[period]!, 0) / size;
}

const GRAIN_LENGTH: Partial<Record<ChartGrain, number>> = { year: 4, quarter: 7, month: 7 };
const ROW_LIMIT = 5000;

/**
 * How groups that began at different times hold up over the periods after: a row for each group, a column for each
 * period since it began, and in each cell what is left of where the group started. The engine does the counting, one
 * grouped query; the page lays the triangle out. Each cell is tinted by its share and says the share in its own text.
 */
export function CohortGrid(props: CohortGridProps) {
  const { sourceId, sql, cohort, cohortGrain, period, column, filters, notBefore, show = "share", maxCohorts = 24, maxPeriods = 12, onCellClick, onContext } = props;
  const aggregate = props.aggregate ?? (column ? "count_distinct" : "count");
  const dataSource = useDataSource(props.dataSource);
  const state = useQueryState(queryKey(sourceId, sql, cohort, cohortGrain, period, column, aggregate, filters, notBefore, maxCohorts, maxPeriods), async (signal) => {
    const result = await collect(
      dataSource.execute(
        {
          sourceId,
          notBefore,
          query: {
            baseSql: sql,
            filters,
            groupBy: cohortGrain ? [period] : [cohort, period],
            buckets: cohortGrain ? [{ column: cohort, by: { case: "grain" as const, value: TIME_GRAINS[cohortGrain] } }] : [],
            aggregates: [{ function: AGGREGATE_FUNCTIONS[aggregate], column: column ?? "", alias: "cohort_value", percentile: aggregate === "percentile" ? 0.9 : 0 }],
            // The latest groups first, so a limit drops the oldest; the page turns them round.
            sorts: [
              { column: cohort, direction: SortDirection.DESC },
              { column: period, direction: SortDirection.ASC },
            ],
            page: { limit: ROW_LIMIT },
          },
        },
        { signal },
      ),
    );
    const { table } = result;
    const field = (name: string) => table.schema.fields.find((f) => f.name === name);
    const cohortField = field(cohort);
    const periodField = field(period);
    const valueField = field("cohort_value");
    if (!cohortField || !periodField || !valueField) return { rows: [], cut: false };
    const dated = DataType.isTimestamp(cohortField.type) || DataType.isDate(cohortField.type);
    const name = (value: unknown) => {
      if (value == null) return "null";
      if (!dated) return formatCell(value, cohortField.type).text;
      const at = chartValue(value, cohortField.type);
      // A bucket is named by its start, cut to what the grain makes of it: "2026-03" for a month.
      return typeof at === "number" ? new Date(at).toISOString().slice(0, (cohortGrain && GRAIN_LENGTH[cohortGrain]) ?? 10) : String(at);
    };
    const rows: { cohort: string; period: number; value: number }[] = [];
    for (let row = 0; row < table.numRows; row++) {
      const at = numericValue(table.getChild(period)?.get(row), periodField.type);
      const value = numericValue(table.getChild("cohort_value")?.get(row), valueField.type);
      if (at == null || value == null) continue;
      rows.push({ cohort: name(table.getChild(cohort)?.get(row)), period: at, value });
    }
    // Asked for latest first; drawn oldest first, as a triangle is read.
    const groups = [...new Set(rows.map((row) => row.cohort))].reverse();
    const order = new Map(groups.map((group, index) => [group, index]));
    rows.sort((a, b) => order.get(a.cohort)! - order.get(b.cohort)!);
    return { rows, cut: table.numRows >= ROW_LIMIT };
  });

  const measured = column ?? text("cohort.rows");
  const title = props.label ?? text("cohort.label", { measure: measured, cohort, period });
  const periodName = props.periodLabel ?? text("cohort.period");
  const grid = cohortRows(state.value?.rows ?? [], { maxCohorts, maxPeriods });
  const number = numberFormat({ maximumFractionDigits: 2 });
  const percent = numberFormat({ style: "percent", maximumFractionDigits: 0 });
  const columns = Array.from({ length: grid.periods }, (_, index) => index);
  const largest = Math.max(0, ...grid.rows.flatMap((row) => row.cells.filter((cell): cell is number => cell !== undefined)));

  const cell = (row: CohortRow, at: number) => {
    const value = row.cells[at];
    if (value === undefined) return <td key={at} data-none />;
    const share = cohortShare(value, row.size);
    // The tint follows what the cell says: its share of the start, or its size against the largest cell.
    const strength = show === "share" ? (share ?? 0) : largest > 0 ? value / largest : 0;
    const style = { "--sf-cohort-share": `${Math.round(Math.max(0, Math.min(1, strength)) * 40)}%` } as CSSProperties;
    const shown = show === "share" ? (share === undefined ? text("cohort.none") : percent.format(share)) : number.format(value);
    const words = text(share === undefined ? "cohort.cellValue" : "cohort.cell", { cohort: row.cohort, period: periodName, at, value: number.format(value), share: share === undefined ? "" : percent.format(share), measure: measured });
    return (
      <td key={at} data-number style={style} title={words}>
        {onCellClick ? (
          <button
            type="button"
            className="sf-cohort-pick"
            aria-label={words}
            onClick={() => {
              onCellClick({ cohort: row.cohort, period: at, value, share });
              onContext?.({ kind: "cell.selected", summary: text("cohort.picked", { words }), subject: { cohort: row.cohort, period: at, value, ...(share === undefined ? {} : { share }) } });
            }}
          >
            {shown}
          </button>
        ) : (
          shown
        )}
      </td>
    );
  };

  return (
    <figure className={["sf-cohort", props.className].filter(Boolean).join(" ")} aria-busy={state.loading}>
      {state.error ? (
        <p className="sf-box-message" role="alert" data-error={state.error}>
          {props.errorMessage ?? state.error}
          <ReportError error={state.error} onError={props.onError} />
        </p>
      ) : !state.value ? (
        <p className="sf-box-message">{text("profile.loading")}</p>
      ) : grid.rows.length === 0 ? (
        <p className="sf-box-message">{props.emptyMessage ?? text("cohort.empty")}</p>
      ) : (
        <>
          <div className="sf-box-scroll" tabIndex={0} role="group" aria-label={title}>
            <table className="sf-cohort-table">
              <caption>{title}</caption>
              <thead>
                <tr>
                  <th scope="col">{cohort}</th>
                  <th scope="col" data-number>
                    {text("cohort.size")}
                  </th>
                  {columns.map((at) => (
                    <th key={at} scope="col" data-number>
                      {text("cohort.periodHead", { period: periodName, at })}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grid.rows.map((row) => (
                  <tr key={row.cohort}>
                    <th scope="row">{row.cohort}</th>
                    <td data-number>{row.size === undefined ? text("cohort.none") : number.format(row.size)}</td>
                    {columns.map((at) => cell(row, at))}
                  </tr>
                ))}
              </tbody>
              {show === "share" && grid.rows.length > 1 && (
                <tfoot>
                  <tr>
                    <th scope="row">{text("cohort.all")}</th>
                    <td data-number>{number.format(grid.rows.reduce((sum, row) => sum + (row.size ?? 0), 0))}</td>
                    {columns.map((at) => {
                      const average = cohortAverage(grid.rows, at);
                      return (
                        <td key={at} data-number>
                          {average === undefined ? text("cohort.none") : percent.format(average)}
                        </td>
                      );
                    })}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <figcaption className="sf-box-note">{text(show === "share" ? "cohort.reading" : "cohort.readingValue", { measure: measured, period: periodName.toLowerCase() })}</figcaption>
          {(grid.moreCohorts || state.value.cut) && <figcaption className="sf-box-note">{text("cohort.moreCohorts", { count: grid.rows.length })}</figcaption>}
          {grid.morePeriods && <figcaption className="sf-box-note">{text("cohort.morePeriods", { count: maxPeriods, period: periodName.toLowerCase() })}</figcaption>}
        </>
      )}
    </figure>
  );
}
