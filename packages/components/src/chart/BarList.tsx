import { formatMetric } from "../metric/Metric.js";

export interface BarListItem {
  label: string;
  value: number;
  /** A few words after the number: "109 late lines". */
  note?: string;
}

export interface BarListProps {
  /** What the bars measure, as the table's caption: "Average days late, by cause". */
  label: string;
  /** The bars, in the order to draw them. Largest first unless the order means something. */
  items: BarListItem[];
  format?: "number" | "compact" | "currency" | "percent";
  currency?: string;
  /** Draws one bar in the accent and the rest quietly, by its label. */
  highlight?: string;
  className?: string;
}

/**
 * Horizontal bars over numbers the page already has, with no query behind them: a landing page's five causes, a
 * report's three figures. It is a table (a label, a bar, a number in each row), so it reads the same with no
 * styles and to a screen reader. Bars start at zero; a negative value is drawn as zero and still written.
 */
export function BarList({ label, items, format = "number", currency, highlight, className }: BarListProps) {
  const most = Math.max(0, ...items.map((item) => item.value));
  return (
    <table className={["sf-barlist", className].filter(Boolean).join(" ")} data-highlight={highlight !== undefined ? "" : undefined}>
      <caption className="sf-barlist-caption">{label}</caption>
      <tbody>
        {items.map((item) => (
          <tr key={item.label} className="sf-barlist-row" data-on={highlight === item.label ? "" : undefined}>
            <th scope="row" className="sf-barlist-label">
              {item.label}
            </th>
            <td className="sf-barlist-track" aria-hidden="true">
              <span className="sf-barlist-bar" style={{ inlineSize: `${most > 0 ? (Math.max(0, item.value) / most) * 100 : 0}%` }} />
            </td>
            <td className="sf-barlist-value">
              {formatMetric(item.value, format, currency)}
              {item.note !== undefined && <span className="sf-barlist-note"> {item.note}</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
