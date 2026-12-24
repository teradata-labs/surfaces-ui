import { type DataSource, collect } from "@surfaces-ui/data";
import { AggregateFunction, SortDirection } from "@surfaces-ui/proto";
import { useDataSource } from "../data/DataSourceProvider.js";
import { formatCell, numericValue } from "../data/format.js";
import { type DataMessages, ReportError } from "../data/messages.js";
import type { FilterInit } from "../data/useRowWindow.js";
import { label as text, numberFormat } from "../locale/locale.js";
import { queryKey, useQueryState } from "./useQueryState.js";

export interface BoxPlotProps extends DataMessages {
  sourceId: string;
  sql: string;
  /** The number whose spread is shown. */
  column: string;
  /** One box for each value of this column, largest median first. Leave out for one box over every row. */
  groupBy?: string;
  filters?: FilterInit[];
  /** The most groups drawn. Defaults to 20; the plot says when there were more. */
  maxGroups?: number;
  notBefore?: string;
  /** What the plot shows, for assistive technology and its caption. Defaults to "Spread of {column}". */
  label?: string;
  dataSource?: DataSource;
  className?: string;
}

/** One box: the least and greatest value, the quartiles and how many values there were. */
export interface BoxStats {
  group: string;
  count: number;
  min: number;
  q1: number;
  median: number;
  q3: number;
  max: number;
}

/** Where a value sits along a scale, from 0 to 100. */
export function boxPosition(value: number, min: number, max: number): number {
  return max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 50;
}

/**
 * The spread of a number, as a box for each group on one scale: the line runs from the least value to the
 * greatest, the box holds the middle half and the mark is the median. The engine works out the five numbers; the
 * table beside the boxes gives them to read.
 */
export function BoxPlot(props: BoxPlotProps) {
  const { sourceId, sql, column, groupBy, filters, maxGroups = 20, notBefore } = props;
  const dataSource = useDataSource(props.dataSource);
  const state = useQueryState(queryKey(sourceId, sql, column, groupBy, filters, maxGroups, notBefore), async (signal) => {
    const quantile = (alias: string, percentile: number) => ({ function: AggregateFunction.PERCENTILE, column, alias, percentile });
    const result = await collect(
      dataSource.execute(
        {
          sourceId,
          notBefore,
          query: {
            baseSql: sql,
            filters,
            groupBy: groupBy ? [groupBy] : [],
            aggregates: [
              { function: AggregateFunction.COUNT, column, alias: "box_n" },
              { function: AggregateFunction.MIN, column, alias: "box_min" },
              quantile("box_q1", 0.25),
              { function: AggregateFunction.MEDIAN, column, alias: "box_median" },
              quantile("box_q3", 0.75),
              { function: AggregateFunction.MAX, column, alias: "box_max" },
            ],
            sorts: groupBy ? [{ column: "box_median", direction: SortDirection.DESC }] : [],
            page: { limit: maxGroups + 1 },
          },
        },
        { signal },
      ),
    );
    const { table } = result;
    const read = (name: string, row: number) => {
      const field = table.schema.fields.find((f) => f.name === name);
      return field ? numericValue(table.getChild(name)?.get(row), field.type) : null;
    };
    const groupField = groupBy ? table.schema.fields.find((f) => f.name === groupBy) : undefined;
    const boxes: BoxStats[] = [];
    for (let row = 0; row < table.numRows; row++) {
      const [count, min, q1, median, q3, max] = ["box_n", "box_min", "box_q1", "box_median", "box_q3", "box_max"].map((name) => read(name, row));
      if (!count || min == null || q1 == null || median == null || q3 == null || max == null) continue;
      boxes.push({ group: groupField ? formatCell(table.getChild(groupField.name)?.get(row), groupField.type).text : column, count, min, q1, median, q3, max });
    }
    return { boxes: boxes.slice(0, maxGroups), more: table.numRows > maxGroups };
  });

  const title = props.label ?? text("box.label", { column });
  const number = numberFormat({ maximumFractionDigits: 2 });
  const boxes = state.value?.boxes ?? [];
  const low = Math.min(...boxes.map((b) => b.min));
  const high = Math.max(...boxes.map((b) => b.max));
  return (
    <figure className={["sf-box", props.className].filter(Boolean).join(" ")} aria-busy={state.loading}>
      {state.error ? (
        <p className="sf-box-message" role="alert" data-error={state.error}>
          {props.errorMessage ?? state.error}
          <ReportError error={state.error} onError={props.onError} />
        </p>
      ) : !state.value ? (
        <p className="sf-box-message">{text("profile.loading")}</p>
      ) : boxes.length === 0 ? (
        <p className="sf-box-message">{props.emptyMessage ?? text("box.empty", { column })}</p>
      ) : (
        <div className="sf-box-scroll">
          <table className="sf-box-table">
            <caption>{title}</caption>
            <thead>
              <tr>
                <th scope="col">{groupBy ?? text("profile.column")}</th>
                <th scope="col" className="sf-box-plot-head">
                  <span>
                    <span>{number.format(low)}</span>
                    <span>{number.format(high)}</span>
                  </span>
                </th>
                <th scope="col" data-number>{text("box.min")}</th>
                <th scope="col" data-number>{text("box.q1")}</th>
                <th scope="col" data-number>{text("box.median")}</th>
                <th scope="col" data-number>{text("box.q3")}</th>
                <th scope="col" data-number>{text("box.max")}</th>
                <th scope="col" data-number>{text("box.count")}</th>
              </tr>
            </thead>
            <tbody>
              {boxes.map((box) => {
                const at = (value: number) => `${boxPosition(value, low, high)}%`;
                return (
                  <tr key={box.group}>
                    <th scope="row">{box.group}</th>
                    {/* The drawing repeats the numbers in the same row, so it is hidden from a screen reader. */}
                    <td className="sf-box-plot" aria-hidden="true">
                      <span className="sf-box-line" style={{ insetInlineStart: at(box.min), inlineSize: `${boxPosition(box.max, low, high) - boxPosition(box.min, low, high)}%` }} />
                      <span className="sf-box-middle" style={{ insetInlineStart: at(box.q1), inlineSize: `${boxPosition(box.q3, low, high) - boxPosition(box.q1, low, high)}%` }} />
                      <span className="sf-box-median" style={{ insetInlineStart: at(box.median) }} />
                    </td>
                    <td data-number>{number.format(box.min)}</td>
                    <td data-number>{number.format(box.q1)}</td>
                    <td data-number>{number.format(box.median)}</td>
                    <td data-number>{number.format(box.q3)}</td>
                    <td data-number>{number.format(box.max)}</td>
                    <td data-number>{numberFormat().format(box.count)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {state.value?.more && <figcaption className="sf-box-note">{text("box.more", { count: maxGroups })}</figcaption>}
    </figure>
  );
}
