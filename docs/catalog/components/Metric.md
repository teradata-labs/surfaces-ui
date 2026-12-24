# Metric

One headline number worked out by the database from a query: a total, an average, a count. Use it for dashboard figures; use Stat only for a number you already have. Give `sourceId`, `sql`, `aggregate` and `label`, or a `measure`.

## Props

- `measure` (optional): string — A measure id from the data model's `/measures`; it says what is counted.
- `line` (optional): boolean — One line of text, no card.
- `sourceId` (optional): string | binding | call
- `sql` (optional): string | binding | call — A single read-only SELECT statement.
- `filters` (optional): array of { column: string, op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since", values?: array of (string | number | boolean | binding) } | binding — Filters applied by the database. Send the whole list each time; an empty list clears them. Or a binding (`{ "@path": "/filters" }`) to read a list kept in the surface's data model: give every view on a page the same path, with a FilterBar, FilterSearch, FilterSelect or DateRangePicker writing to it, and they all follow it. A filter on a column a view's rows lack (a total with no region column, under a filter by region) is left out for that view, which is drawn without it and says so in a note.
- `column` (optional): string
- `aggregate` (optional): "sum" | "avg" | "count" | "count_distinct" | "min" | "max" | "median" | "stddev" | "variance" | "percentile"
- `percentile` (optional): number, 0 to 1 — For the percentile aggregate, a fraction from 0 to 1: 0.9 is the 90th percentile.
- `label` (optional): string | binding | call
- `format` (optional): "number" | "compact" | "currency" | "percent"
- `currency` (optional): string
- `compare` (optional): { previous?: "period" | "year", column?: string, filters?: array of { column: string, op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since", values?: array } | binding, sql?: string, label?: string, current?: string, better?: "up" | "down" } — Change against other rows, signed ("+12.4%"; points for a percent). `{ "previous": "period", "column": "ordered_at", "better": "up" }` compares with the range before the page's date filter (`"year"`: a year earlier; on All time, the latest complete month with the one before). Or fixed rows: `{ "filters": [{ "column": "month", "op": "eq", "values": ["2026-03"] }], "label": "March" }`; a page filter list on other columns still applies. Two periods are one Metric with `compare: { "sql": "...", "label": "2025", "current": "2026", "better": "up" }`, not two Metrics.
- `emptyMessage` (optional): string | binding | call — What the people using the page read when the query answers with no rows, in place of the component's own empty text. Say what is missing and what to try: "No orders this week yet."
- `errorMessage` (optional): string | binding | call — What the people using the page read when the query fails, in place of the database's error text, which is kept for developers. Say what went wrong in their terms and what to do.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written three ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Metric
  sourceId="lake"
  sql="SELECT * FROM orders"
  column="amount"
  aggregate="sum"
  label="Revenue"
  format="currency"
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "revenue",
  "component": "Metric",
  "sourceId": "lake",
  "sql": "SELECT * FROM orders",
  "column": "amount",
  "aggregate": "sum",
  "label": "Revenue",
  "format": "currency"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "revenue",
  "elements": {
    "revenue": {
      "type": "Metric",
      "props": {
        "sourceId": "lake",
        "sql": "SELECT * FROM orders",
        "column": "amount",
        "aggregate": "sum",
        "label": "Revenue",
        "format": "currency"
      }
    }
  }
}
```
