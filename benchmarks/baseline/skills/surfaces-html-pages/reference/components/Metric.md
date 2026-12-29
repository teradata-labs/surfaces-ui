# Metric
One headline number worked out by the database from a query: a total, an average, a count, a rate (`expression`) or a share of the whole (`share`). Use it for dashboard figures; use Stat only for a number you already have.
- `sourceId`: string | binding | call
- `sql`: string | binding | call — A single read-only SELECT statement.
- `filters` (optional): array of { column: string, op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since", values?: array of (string | number | boolean | binding) } | binding — Filters applied by the database. Send the whole list each time; an empty list clears them. Or a binding (`{ "@path": "/filters" }`) to read a list kept in the surface's data model: give every view on a page the same path, with a FilterBar writing to it, and they all follow one set of filters. A filter on a column a view's rows lack (a total with no region column, under a filter by region) is left out for that view, which is drawn without it and says so in a note.
- `column` (optional): string
- `aggregate` (optional): "sum" | "avg" | "count" | "count_distinct" | "min" | "max" | "median" | "stddev" | "variance" | "percentile" — How the column is summarised. Needed unless `expression` is given.
- `expression` (optional): string — A rate or ratio in place of one column: arithmetic (+ - * / and parentheses) over the names in `terms`, e.g. "declined / attempts" with format "percent". The database works it out after summarising, so it is right under any filter. Never show a count where a rate was asked for.
- `terms` (optional): { [name]: { column?: string, aggregate: "sum" | "avg" | "count" | "count_distinct" | "min" | "max" | "median" | "stddev" | "variance" | "percentile" } } — The measures an expression names: each a column and how it is summarised.
- `share` (optional): { filters: array of { column: string, op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since", values?: array } | binding } — Makes the number a share of the whole: this metric's measure over the rows that also pass these filters, divided by the measure over all its rows. Both follow `filters`, so the share stays right when the page is filtered. Written as a percent.
- `percentile` (optional): number, 0 to 1 — For the percentile aggregate, a fraction from 0 to 1: 0.9 is the 90th percentile.
- `label`: string | binding | call
- `format` (optional): "number" | "compact" | "currency" | "percent"
- `currency` (optional): string
- `unit` (optional): string — Written after the number: "%" for a column already in percent (format "percent" reads 0.4 as 40%), "days".
- `compare` (optional): { filters: array of { column: string, op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since", values?: array } | binding, label: string, better?: "up" | "down", beside?: boolean } — The same number over other rows; the metric then says how far it moved from them.
- `plain` (optional): boolean — Draws the label and the number with no card around them. For a page that sets its figures out itself; leave it out in a dashboard.
- `emptyMessage` (optional): string | binding | call — What the people using the page read when the query answers with no rows, in place of the component's own empty text. Say what is missing and what to try: "No orders this week yet."
- `errorMessage` (optional): string | binding | call — What the people using the page read when the query fails, in place of the database's error text, which is kept for developers. Say what went wrong in their terms and what to do.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"revenue","component":"Metric","sourceId":"lake","sql":"SELECT * FROM orders","column":"amount","aggregate":"sum","label":"Revenue","format":"currency"}`
As a tag:
```html
<sf-metric
  source-id="lake"
  sql="SELECT * FROM orders"
  column="amount"
  aggregate="sum"
  label="Revenue"
  format="currency"
></sf-metric>
```
