import { type DataSource, collect } from "@surfaces-ui/data";
import type { CSSProperties } from "react";
import { useDataSource } from "../data/DataSourceProvider.js";
import { numericValue } from "../data/format.js";
import { type DataMessages, ReportError } from "../data/messages.js";
import type { FilterInit } from "../data/useRowWindow.js";
import { label as text, numberFormat } from "../locale/locale.js";
import { profileKind } from "./profile.js";
import { queryKey, useQueryState } from "./useQueryState.js";

export interface CorrelationMatrixProps extends DataMessages {
  sourceId: string;
  sql: string;
  /** The number columns to compare, in this order. Leave out for every number column of the result, up to `maxColumns`. */
  columns?: string[];
  filters?: FilterInit[];
  /** How many rows the engine is asked to pick at random. Defaults to 5,000; the matrix says it read a sample. */
  sampleRows?: number;
  /** The most columns compared. Defaults to 12. */
  maxColumns?: number;
  notBefore?: string;
  label?: string;
  /** A pair was pressed: a host draws the two against each other. With it the cells are buttons. */
  onPickPair?(a: string, b: string, r: number): void;
  dataSource?: DataSource;
  className?: string;
}

/** Pearson's r over the pairs where both values are present; undefined with fewer than three pairs or no variation. */
export function correlation(a: readonly (number | null)[], b: readonly (number | null)[]): number | undefined {
  let n = 0;
  let sumA = 0;
  let sumB = 0;
  let sumAA = 0;
  let sumBB = 0;
  let sumAB = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const x = a[i];
    const y = b[i];
    if (x == null || y == null) continue;
    n++;
    sumA += x;
    sumB += y;
    sumAA += x * x;
    sumBB += y * y;
    sumAB += x * y;
  }
  if (n < 3) return undefined;
  const spread = (n * sumAA - sumA * sumA) * (n * sumBB - sumB * sumB);
  if (!(spread > 0)) return undefined;
  const r = Math.max(-1, Math.min(1, (n * sumAB - sumA * sumB) / Math.sqrt(spread)));
  // Never "-0.00": a correlation too small to show has no direction.
  return Math.abs(r) < 0.005 ? 0 : r;
}

/** How strong a correlation is, in the usual words. */
export function correlationStrength(r: number): "none" | "weak" | "moderate" | "strong" {
  const size = Math.abs(r);
  return size < 0.1 ? "none" : size < 0.4 ? "weak" : size < 0.7 ? "moderate" : "strong";
}

const STRENGTH = { none: "correlation.noneWord", weak: "correlation.weak", moderate: "correlation.moderate", strong: "correlation.strong" } as const;

/**
 * How the number columns of a result move together: Pearson's r for every pair, each cell tinted by its strength
 * and holding the number. It reads a random sample the engine picks, and says how many rows that was.
 */
export function CorrelationMatrix(props: CorrelationMatrixProps) {
  const { sourceId, sql, columns, filters, sampleRows = 5000, maxColumns = 12, notBefore, onPickPair } = props;
  const dataSource = useDataSource(props.dataSource);
  const state = useQueryState(queryKey(sourceId, sql, columns, filters, sampleRows, maxColumns, notBefore), async (signal) => {
    const { table } = await collect(dataSource.execute({ sourceId, notBefore, query: { baseSql: sql, filters, columns: columns ?? [], sample: { rows: sampleRows } } }, { signal }));
    const fields = table.schema.fields.filter((f) => profileKind(f.type) === "number" && (!columns || columns.includes(f.name)));
    const ordered = (columns ? columns.map((name) => fields.find((f) => f.name === name)).filter((f) => f !== undefined) : fields).slice(0, maxColumns);
    const values = ordered.map((field) => {
      const vector = table.getChild(field.name);
      return Array.from({ length: table.numRows }, (_, row) => numericValue(vector?.get(row), field.type));
    });
    return { names: ordered.map((f) => f.name), rows: table.numRows, left: fields.length - ordered.length, r: values.map((a) => values.map((b) => correlation(a, b))) };
  });

  const title = props.label ?? text("correlation.label");
  const number = numberFormat({ minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const found = state.value;
  return (
    <figure className={["sf-correlation", props.className].filter(Boolean).join(" ")} aria-busy={state.loading}>
      {state.error ? (
        <p className="sf-box-message" role="alert" data-error={state.error}>
          {props.errorMessage ?? state.error}
          <ReportError error={state.error} onError={props.onError} />
        </p>
      ) : !found ? (
        <p className="sf-box-message">{text("profile.loading")}</p>
      ) : found.names.length < 2 || found.rows === 0 ? (
        <p className="sf-box-message">{props.emptyMessage ?? text("correlation.empty")}</p>
      ) : (
        <div className="sf-box-scroll">
          <table className="sf-correlation-table">
            <caption>{title}</caption>
            <thead>
              <tr>
                <td />
                {found.names.map((name) => (
                  <th key={name} scope="col">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {found.names.map((a, i) => (
                <tr key={a}>
                  <th scope="row">{a}</th>
                  {found.names.map((b, j) => {
                    const r = found.r[i]![j];
                    if (i === j) return <td key={b} data-self aria-label={text("correlation.self")} />;
                    if (r === undefined) return <td key={b} data-none>{text("correlation.none")}</td>;
                    const words = text("correlation.cell", { a, b, r: number.format(r), strength: text(STRENGTH[correlationStrength(r)]) });
                    // The tint grows with the strength; the sign is in the number, so nothing rests on the hue.
                    const style = { "--sf-correlation-share": `${Math.round(Math.abs(r) * 40)}%` } as CSSProperties;
                    return (
                      <td key={b} data-sign={r < 0 ? "negative" : "positive"} style={style} title={words}>
                        {onPickPair ? (
                          <button type="button" className="sf-correlation-pick" aria-label={words} onClick={() => onPickPair(a, b, r)}>
                            {number.format(r)}
                          </button>
                        ) : (
                          number.format(r)
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {found && found.names.length >= 2 && found.rows > 0 && (
        <figcaption className="sf-box-note">
          {text(found.rows < sampleRows ? "correlation.allRows" : "correlation.sample", { count: numberFormat().format(found.rows) })}
          {found.left > 0 ? ` ${text("correlation.left", { count: found.left })}` : ""}
        </figcaption>
      )}
    </figure>
  );
}
