# DataGrid

A table over a SQL query, for any number of rows. Sorting and paging run in the database. Use it to show rows; use Chart for a trend or comparison, PivotTable for totals across two dimensions, RowList for a card per row, and Table for a few values you already have.

## Props

- `sourceId`: string | binding | call — The data source to query.
- `sql`: string | binding | call — A single read-only SELECT statement.
- `mode` (optional): "scroll" | "pages"
- `sorts` (optional): array of { column: string, desc?: boolean } — Sort order, most important first. An empty list clears it.
- `filters` (optional): array of { column: string, op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since", values?: array of (string | number | boolean | binding) } | binding — Filters applied by the database. Send the whole list each time; an empty list clears them. Or a binding (`{ "@path": "/filters" }`) to read a list kept in the surface's data model: give every view on a page the same path, with a FilterBar writing to it, and they all follow one set of filters. A filter on a column a view's rows lack (a total with no region column, under a filter by region) is left out for that view, which is drawn without it and says so in a note.
- `columns` (optional): { order?: array of string, hidden?: array of string, widths?: { [name]: number, 60 to 1200 }, labels?: { [name]: string }, pinned?: array of string } — Which columns show, in what order, how wide, and under what headers.
- `rules` (optional): array of { column: string, op: "gt" | "gte" | "lt" | "lte" | "eq" | "neq" | "between" | "contains" | "empty" | "notEmpty", value?: any, to?: any, tone: "info" | "success" | "warning" | "danger", row?: boolean, label?: string } — Conditional formatting: a tone on the cells whose value passes a test. The first rule that matches a cell wins.
- `bars` (optional): array of { column: string, min?: number, max: number } — Number columns drawn with a bar behind each value, as long as the value is large.
- `height` (optional): integer, 160 to 1200
- `plain` (optional): boolean — Draws the table with rules alone: no outer edge, no filled header or footer, no striped rows, no query time. For a page that sets its tables out itself; leave it out in a dashboard.
- `label` (optional): string — Accessible name for the table.
- `rowKey` (optional): string — The column that names a row, such as an id. With it and an `action`, opening a row runs the action with that value at `/@event/key`, e.g. navigate to the row's own page.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `emptyMessage` (optional): string | binding | call — What the people using the page read when the query answers with no rows, in place of the component's own empty text. Say what is missing and what to try: "No orders this week yet."
- `errorMessage` (optional): string | binding | call — What the people using the page read when the query fails, in place of the database's error text, which is kept for developers. Say what went wrong in their terms and what to do.

## Events

Sent through the component's `action`; the event name is the one in the action.

- **open**: When a person opens a row (a click, or Enter on it). Only with `rowKey`. Adds `key` (the row's value in the rowKey column).

## Example

The same component written four ways. Each draws the same surface.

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

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-data-grid source-id="lake" sql="SELECT * FROM orders" height="360"></sf-data-grid>
```
