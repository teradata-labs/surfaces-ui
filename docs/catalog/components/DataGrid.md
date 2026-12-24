# DataGrid

A table over a SQL query, for any number of rows. Sorting and paging run in the database. Use it to show rows; use Chart to show a trend or comparison. The footer (row count, paging, a refresh mark for kept results) is on by default: give `footer: false` on a report or read-only summary. Headings read as words unless `columns.labels` names them. `formats` sets money, percent, dates (`date` reads "Mar 5, 2026") and `badge` for status or plan codes; `rowKey` with `select` makes a row open a detail view.

## Props

- `sourceId`: string | binding | call — The data source to query.
- `sql`: string | binding | call — A single read-only SELECT statement.
- `mode` (optional): "scroll" | "pages"
- `sorts` (optional): array of { column: string, desc?: boolean } — Sort order, most important first. An empty list clears it.
- `filters` (optional): array of { column: string, op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since", values?: array of (string | number | boolean | binding) } | binding — Filters applied by the database. Send the whole list each time; an empty list clears them. Or a binding (`{ "@path": "/filters" }`) to read a list kept in the surface's data model: give every view on a page the same path, with a FilterBar, FilterSearch, FilterSelect or DateRangePicker writing to it, and they all follow it. A filter on a column a view's rows lack (a total with no region column, under a filter by region) is left out for that view, which is drawn without it and says so in a note.
- `columns` (optional): { order?: array of string, hidden?: array of string, widths?: { [name]: number, 60 to 1200 }, labels?: { [name]: string }, pinned?: array of string, wrap?: array of string } — Which columns show, in what order, how wide, and under what headers. A table that must scroll sideways keeps its first column in view; `wrap` lets a text column take two lines.
- `formats` (optional): { [name]: format | "words" | { format: format, words?: boolean, currency?: string, decimals?: integer, 0 to 6, labels?: { [name]: string }, tones?: { [name]: "neutral" | "info" | "success" | "warning" | "danger" }, values?: { [name]: object } | binding } } — By column name, a `format`: number, compact, currency, percent, date ("Mar 5, 2026"), month ("Mar 2026", for monthly rows), datetime, iso-date, iso-datetime, text, badge, or words (a code read as words: `IN_PROGRESS` as "In progress"); or `{ format, currency?, decimals?, labels?, tones?, values?, words? }`, where `labels` word codes (text, badge), `tones` colour a badge, `values` does both with the charts' map and `words: true` words the rest: `{ "revenue": "currency", "status": "words", "plan": { "format": "badge", "values": { "@path": "/plans" } } }`.
- `rules` (optional): array of { column: string, op: "gt" | "gte" | "lt" | "lte" | "eq" | "neq" | "between" | "contains" | "empty" | "notEmpty", value?: any, to?: any, tone: "info" | "success" | "warning" | "danger", row?: boolean, label?: string } — Conditional formatting: a tone on the cells whose value passes a test. The first rule that matches a cell wins. Give each rule a `label` and a threshold that separates rows.
- `bars` (optional): array of { column: string, min?: number, max: number } — Number columns drawn with a bar behind each value, as long as the value is large.
- `pageSize` (optional): integer, 5 to 200 — Rows per page; setting it pages the table (`mode: "pages"`).
- `footer` (optional): boolean — `false` hides the line under the rows (count, refresh) for a report; paging keeps Previous and Next.
- `summary` (optional): boolean — A long table opens with its row count, the sorted column's total and its order; `false` leaves that line out.
- `height` (optional): integer, 160 to 1200
- `label` (optional): string — Accessible name for the table.
- `rowKey` (optional): string — The column that names a row, such as an id. With it and an `action`, opening a row runs the action with that value at `/@event/key`, e.g. navigate to the row's own page. `select` needs it too.
- `select` (optional): binding — Where a pressed row's `rowKey` value is written (press again to clear). A detail view filters its own query on it: `"filters":[{"column":"id","op":"eq","values":[{"@path":"/chosen"}]}]`.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } }, functionCall?: call } | { functionCall: call }
- `emptyMessage` (optional): string | binding | call — What the people using the page read when the query answers with no rows, in place of the component's own empty text. Say what is missing and what to try: "No orders this week yet."
- `errorMessage` (optional): string | binding | call — What the people using the page read when the query fails, in place of the database's error text, which is kept for developers. Say what went wrong in their terms and what to do.

## Events

Sent through the component's `action`; the event name is the one in the action.

- **open**: When a person opens a row (a click, or Enter on it). Only with `rowKey`. Adds `key` (the row's value in the rowKey column).

## Example

The same component written three ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.DataGrid sourceId="lake" sql="SELECT * FROM orders" height={360} />
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "table",
  "component": "DataGrid",
  "sourceId": "lake",
  "sql": "SELECT * FROM orders",
  "height": 360
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "table",
  "elements": {
    "table": {
      "type": "DataGrid",
      "props": {
        "sourceId": "lake",
        "sql": "SELECT * FROM orders",
        "height": 360
      }
    }
  }
}
```
