import { type DataSource, collect } from "@surfaces-ui/data";
import { SortDirection } from "@surfaces-ui/proto";
import { useDataSource } from "../data/DataSourceProvider.js";
import { formatCell } from "../data/format.js";
import { type DataMessages, ReportError } from "../data/messages.js";
import { label as text, numberFormat } from "../locale/locale.js";
import { queryKey, useQueryState } from "./useQueryState.js";

export interface TableCompareProps extends DataMessages {
  sourceId: string;
  /** The rows as they were: a query, a table, yesterday's snapshot. */
  before: string;
  /** The rows as they are now. */
  after: string;
  /** The columns that say which row is which. Rows are matched on them. */
  keys: string[];
  /** Compare only these columns. Leave out for every column the two share. */
  columns?: string[];
  /** The most rows read from each side, in key order. Defaults to 500; the comparison says when a side had more. */
  limit?: number;
  /** Show the rows that did not change as well. Off by default. */
  showSame?: boolean;
  notBefore?: string;
  label?: string;
  dataSource?: DataSource;
  className?: string;
}

export interface ComparedRow {
  key: string;
  change: "added" | "removed" | "changed" | "same";
  /** Each compared column's text before and after; one side is missing for a row added or removed. */
  cells: Record<string, { before?: string; after?: string; changed: boolean }>;
}

type TextRow = Record<string, string>;

/** Matches two lists of rows on their key columns and says what happened to each: added, removed, changed or the same. */
export function compareRows(before: TextRow[], after: TextRow[], keys: string[], columns: string[]): ComparedRow[] {
  // A key's parts are joined with a character no cell's text holds.
  const keyOf = (row: TextRow) => keys.map((k) => row[k] ?? "").join("\u001f");
  const was = new Map(before.map((row) => [keyOf(row), row]));
  const seen = new Set<string>();
  const out: ComparedRow[] = [];
  for (const row of after) {
    const key = keyOf(row);
    seen.add(key);
    const old = was.get(key);
    const cells = Object.fromEntries(columns.map((c) => [c, { before: old?.[c], after: row[c], changed: old !== undefined && old[c] !== row[c] }]));
    out.push({ key: keys.map((k) => row[k]).join(", "), change: !old ? "added" : columns.some((c) => cells[c]!.changed) ? "changed" : "same", cells });
  }
  for (const row of before) {
    if (seen.has(keyOf(row))) continue;
    out.push({ key: keys.map((k) => row[k]).join(", "), change: "removed", cells: Object.fromEntries(columns.map((c) => [c, { before: row[c], changed: false }])) });
  }
  return out;
}

const MARK = { added: "+", removed: "−", changed: "~", same: "" } as const;

/**
 * What changed between two sets of rows: which were added, which removed, and for the ones that changed, each
 * value as it was and as it is. Rows are matched on `keys`. It reads up to `limit` rows from each side in key
 * order, so it is for a reviewable change, not a whole warehouse table.
 */
export function TableCompare(props: TableCompareProps) {
  const { sourceId, before, after, keys, limit = 500, showSame = false, notBefore } = props;
  const dataSource = useDataSource(props.dataSource);
  const state = useQueryState(queryKey(sourceId, before, after, keys, props.columns, limit, notBefore), async (signal) => {
    const read = async (sql: string) => {
      const { table } = await collect(
        dataSource.execute({ sourceId, notBefore, query: { baseSql: sql, sorts: keys.map((column) => ({ column, direction: SortDirection.ASC })), page: { limit: limit + 1 } } }, { signal }),
      );
      const fields = table.schema.fields;
      const rows: TextRow[] = [];
      for (let row = 0; row < Math.min(table.numRows, limit); row++) rows.push(Object.fromEntries(fields.map((f) => [f.name, formatCell(table.getChild(f.name)?.get(row), f.type).text])));
      return { names: fields.map((f) => f.name), rows, cut: table.numRows > limit };
    };
    const [was, now] = await Promise.all([read(before), read(after)]);
    const missing = keys.filter((k) => !was.names.includes(k) || !now.names.includes(k));
    if (missing.length > 0) throw new Error(text("compare.noKey", { columns: missing.join(", ") }));
    const shared = now.names.filter((name) => was.names.includes(name) && !keys.includes(name) && (!props.columns || props.columns.includes(name)));
    return { columns: shared, rows: compareRows(was.rows, now.rows, keys, shared), cut: was.cut || now.cut, onlyBefore: was.names.filter((n) => !now.names.includes(n)), onlyAfter: now.names.filter((n) => !was.names.includes(n)) };
  });

  const found = state.value;
  const count = (change: ComparedRow["change"]) => found?.rows.filter((row) => row.change === change).length ?? 0;
  const shown = found?.rows.filter((row) => showSame || row.change !== "same") ?? [];
  const n = numberFormat();
  return (
    <section className={["sf-compare", props.className].filter(Boolean).join(" ")} aria-label={props.label ?? text("compare.label")} aria-busy={state.loading}>
      {state.error ? (
        <p className="sf-box-message" role="alert" data-error={state.error}>
          {props.errorMessage ?? state.error}
          <ReportError error={state.error} onError={props.onError} />
        </p>
      ) : !found ? (
        <p className="sf-box-message">{text("profile.loading")}</p>
      ) : (
        <>
          <p className="sf-compare-summary" role="status">
            {text("compare.summary", { added: n.format(count("added")), removed: n.format(count("removed")), changed: n.format(count("changed")), same: n.format(count("same")) })}
          </p>
          {(found.onlyAfter.length > 0 || found.onlyBefore.length > 0) && (
            <p className="sf-box-note">
              {[found.onlyAfter.length > 0 && text("compare.newColumns", { columns: found.onlyAfter.join(", ") }), found.onlyBefore.length > 0 && text("compare.goneColumns", { columns: found.onlyBefore.join(", ") })].filter(Boolean).join(" ")}
            </p>
          )}
          {shown.length === 0 ? (
            <p className="sf-box-message">{props.emptyMessage ?? text("compare.none")}</p>
          ) : (
            <div className="sf-box-scroll">
              <table className="sf-compare-table">
                <thead>
                  <tr>
                    <th scope="col">{text("compare.change")}</th>
                    <th scope="col">{keys.join(", ")}</th>
                    {found.columns.map((column) => (
                      <th key={column} scope="col">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((row) => (
                    <tr key={`${row.change}:${row.key}`} data-change={row.change}>
                      <td className="sf-compare-kind">
                        <span aria-hidden="true">{MARK[row.change]}</span> {text(`compare.${row.change}`)}
                      </td>
                      <th scope="row">{row.key}</th>
                      {found.columns.map((column) => {
                        const cell = row.cells[column]!;
                        return (
                          <td key={column} data-changed={cell.changed || undefined}>
                            {cell.changed ? (
                              <>
                                <del>
                                  <span className="sf-visually-hidden">{text("compare.was")} </span>
                                  {cell.before}
                                </del>{" "}
                                <ins>
                                  <span className="sf-visually-hidden">{text("compare.now")} </span>
                                  {cell.after}
                                </ins>
                              </>
                            ) : (
                              (cell.after ?? cell.before)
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
          {found.cut && <p className="sf-box-note">{text("compare.cut", { count: n.format(limit) })}</p>}
        </>
      )}
    </section>
  );
}
