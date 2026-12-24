import { type DataSource, collect } from "@surfaces-ui/data";
import { AggregateFunction } from "@surfaces-ui/proto";
import { DataType, type Field } from "apache-arrow";
import { useEffect, useState } from "react";
import { type ColumnFormat, isNumeric, numericValue } from "../data/format.js";
import { label as text } from "../locale/locale.js";
import { formatMetric } from "../metric/Metric.js";
import type { FilterInit } from "../data/useRowWindow.js";

/** A list this long or longer says how many rows it has, and what its sorted column adds up to, above the rows. */
export const SUMMARY_FROM = 25;

/** Names of columns whose sum says nothing: an identifier, a rate, a price, an age, a score. */
const NOT_ADDED = /(^|[_\s])(id|ids|key|code|rate|ratio|pct|percent|avg|average|mean|median|score|price|age|days|day|year|month|rank|index|lat|lng|latitude|longitude)($|[_\s])|[a-z]id$/i;

/** Whether the column adds up to something a person asks about: money or a quantity, not a rate, an identifier or a date. */
export function summable(field: Field | undefined, format: ColumnFormat | undefined): boolean {
  if (!field || !isNumeric(field.type) || DataType.isBool(field.type)) return false;
  if (format && format.kind !== "currency" && format.kind !== "number" && format.kind !== "compact") return false;
  return !NOT_ADDED.test(field.name);
}

/** How a sort reads in words: "highest first", "newest first", "A to Z". */
export function sortWords(field: Field | undefined, desc: boolean): string {
  const kind = !field ? "text" : isNumeric(field.type) ? "number" : DataType.isDate(field.type) || DataType.isTimestamp(field.type) ? "date" : "text";
  return text(`grid.order.${kind}.${desc ? "desc" : "asc"}`);
}

/** The total written the way a headline figure is: "$77.3M", "12,400". */
export function totalWords(value: number, format: ColumnFormat | undefined): string {
  return formatMetric(value, format?.kind === "currency" ? "currency" : Math.abs(value) >= 100_000 ? "compact" : "number", format?.currency);
}

/** "value at stake" for the heading "Value at stake"; a word that is all capitals ("PO") stays as it is. */
export function lowerWords(heading: string): string {
  return heading.replace(/\S+/g, (word) => (word.length > 1 && word === word.toUpperCase() ? word : word.toLowerCase()));
}

/** The sum of one column of a query, worked out by the engine; undefined while there is none to show or no column is asked for. */
export function useColumnTotal(dataSource: DataSource, query: { sourceId: string; sql: string; filters?: FilterInit[]; timeTravel?: unknown; notBefore?: string }, column: string | undefined, type: DataType | undefined): number | undefined {
  const [state, setState] = useState<{ key: string; value: number | undefined }>({ key: "", value: undefined });
  const key = column === undefined ? "" : JSON.stringify([query.sourceId, query.sql, query.filters, query.timeTravel, query.notBefore, column], (_, v) => (typeof v === "bigint" ? `${v}n` : v));
  useEffect(() => {
    if (!key || !type) return;
    const controller = new AbortController();
    collect(
      dataSource.execute(
        { sourceId: query.sourceId, timeTravel: query.timeTravel as never, notBefore: query.notBefore, query: { baseSql: query.sql, filters: query.filters, aggregates: [{ function: AggregateFunction.SUM, column: column!, alias: "value", percentile: 0 }] } },
        { signal: controller.signal },
      ),
    ).then(
      (result) => {
        const field = result.table.schema.fields.find((f) => f.name === "value");
        if (!controller.signal.aborted) setState({ key, value: field ? (numericValue(result.table.getChild("value")?.get(0), field.type) ?? undefined) : undefined });
      },
      () => undefined,
    );
    return () => controller.abort();
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return state.key === key ? state.value : undefined;
}
