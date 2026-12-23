import type { ChartPick, ChartTable } from "./reading.js";

/**
 * The rows a chart draws, as a table for assistive technology: visually hidden, never `display: none`, so it is read
 * in place. Where a chart can be clicked, each row's name is a button that does what the click does, which is the
 * keyboard's way to choose a bar; the table then appears over the chart while focus is inside it, so a sighted
 * keyboard user sees where they are. No live region: a change of data replaces the table and the reader finds it as it was.
 */
export function ChartDataTable({ table, chosen, onPick }: { table: ChartTable; chosen?: readonly (string | number | boolean)[]; onPick?: (point: ChartPick) => void }) {
  const picked = chosen === undefined ? undefined : new Set(chosen.map(String));
  return (
    <div className="sf-chart-reading sf-visually-hidden">
      <table>
        <caption>{table.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{table.corner}</th>
            {table.columns.map((column, c) => (
              <th key={c} scope="col" data-number>
                {column.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, r) => (
            <tr key={r}>
              <th scope="row">
                {onPick && row.pick ? (
                  <button type="button" className="sf-chart-pick" aria-pressed={picked ? picked.has(String(row.pick.x)) : undefined} onClick={() => onPick(row.pick!)}>
                    {row.header}
                  </button>
                ) : (
                  row.header
                )}
              </th>
              {row.cells.map((cell, c) => (
                <td key={c} data-number>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {table.moreText && (
          <tfoot>
            <tr>
              <td colSpan={table.columns.length + 1}>{table.moreText}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}
