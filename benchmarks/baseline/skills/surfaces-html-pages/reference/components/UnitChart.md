# UnitChart
One square for each item, coloured by a column: 888 order lines as 888 squares, the late ones first. It shows how large a whole is and how much of it is in trouble; to compare amounts use a bar Chart. Past a thousand items a square stands for several. Each group's amount is written beside it.
- `sourceId`: string | binding | call
- `sql`: string | binding | call — A single read-only SELECT statement.
- `filters` (optional): array of { column: string, op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since", values?: array of (string | number | boolean | binding) } | binding — Filters applied by the database. Send the whole list each time; an empty list clears them. Or a binding (`{ "@path": "/filters" }`) to read a list kept in the surface's data model: give every view on a page the same path, with a FilterBar writing to it, and they all follow one set of filters. A filter on a column a view's rows lack (a total with no region column, under a filter by region) is left out for that view, which is drawn without it and says so in a note.
- `by`: string — The column to colour by, of eight values at most.
- `column` (optional): string — A number column to add up. Left out, rows are counted.
- `unit`: string | binding | call — What one square is, plural: "order lines".
- `order` (optional): array of string — The groups in drawing order, the worst first.
- `quiet` (optional): array of string — Groups drawn in grey: "On track".
- `emptyMessage` (optional): string | binding | call — What the people using the page read when the query answers with no rows, in place of the component's own empty text. Say what is missing and what to try: "No orders this week yet."
- `errorMessage` (optional): string | binding | call — What the people using the page read when the query fails, in place of the database's error text, which is kept for developers. Say what went wrong in their terms and what to do.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"lines","component":"UnitChart","sourceId":"lake","sql":"SELECT * FROM orders","by":"status","unit":"orders","order":["late","on time"],"quiet":["on time"]}`
As a tag:
```html
<sf-unit-chart
  source-id="lake"
  sql="SELECT * FROM orders"
  by="status"
  unit="orders"
  order='["late","on time"]'
  quiet='["on time"]'
></sf-unit-chart>
```
