# FilterBar
Filters for a whole page. With `picks`, one labelled list per column (the form for a dashboard or a page people read); without, active filters as removable chips and a form to add one, with each column's values offered from the database and quick date ranges that stay relative. It writes the list to `filters`, a path in the surface's data model; give every Chart, Metric, Sparkline, DataGrid and PivotTable on the page `filters: { "@path": "/filters" }` with the same path and they all follow it. The views should read the same columns as `sql`, since a filter on a column a view does not have fails. Put the starting filters in the data model with updateDataModel. The event, if given, is sent with `filters` on every change.
- `sourceId`: string | binding | call
- `sql`: string | binding | call — A single read-only SELECT statement whose columns can be filtered.
- `filters`: binding — Where the filter list is kept in the surface's data model, e.g. { "@path": "/filters" }.
- `columns` (optional): array of string — Offer only these columns.
- `picks` (optional): array of string — Columns offered as one labelled list each ("Region: All"), in place of the form that builds a filter. Use it on a dashboard or a page people read, for the few category columns they narrow by; choosing a value filters every view bound to the list, and "All" clears it.
- `labels` (optional): { [name]: string } — The words for a picked column's label, by column. The column's name made readable otherwise.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Sends:
- **change**: When a person adds or removes a filter. Adds `filters` (the whole filter list, as the `filters` prop takes it).
Example: `{"id":"filters","component":"FilterBar","sourceId":"lake","sql":"SELECT * FROM orders","filters":{"@path":"/filters"},"columns":["region","status","ordered_at"]}`
As a tag:
```html
<sf-filter-bar
  source-id="lake"
  sql="SELECT * FROM orders"
  filters='{"@path":"/filters"}'
  columns='["region","status","ordered_at"]'
></sf-filter-bar>
```
