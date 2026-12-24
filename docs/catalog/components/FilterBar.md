# FilterBar

A "Filter" button that opens a builder for any filter on any column, for open-ended exploring only; names read as words. A page's own filters (by plan, by category, a search box, a date range) are FilterSelect, FilterSearch and DateRangePicker on the same `filters` path, placed beside or under the headline figures, never above the page's tabs. Active filters show as removable chips with Clear all; the builder offers each column's values from the database and quick date ranges that stay relative, and writes the list to `filters`, a path in the surface's data model; give every Chart, Metric, Sparkline, DataGrid and PivotTable on the page `filters: { "@path": "/filters" }` with the same path. The views should read the same columns as `sql`, since a filter on a column a view does not have fails. Put the starting filters in the data model with updateDataModel. The event, if given, is sent with `filters` on every change.

## Props

- `sourceId`: string | binding | call
- `sql`: string | binding | call — A single read-only SELECT statement whose columns can be filtered.
- `filters`: binding — Where the filter list is kept in the surface's data model, e.g. { "@path": "/filters" }.
- `columns` (optional): array of string — Offer only these columns.
- `labels` (optional): { [name]: string } — Words to show in place of column names, by column name ("Signed up" for created_at).
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } }, functionCall?: call } | { functionCall: call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Events

Sent through the component's `action`; the event name is the one in the action.

- **change**: When a person adds or removes a filter. Adds `filters` (the whole filter list, as the `filters` prop takes it).

## Example

The same component written three ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.FilterBar
  sourceId="lake"
  sql="SELECT * FROM orders"
  filters={{ "@path": "/filters" }}
  columns={["region", "status", "ordered_at"]}
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "filters",
  "component": "FilterBar",
  "sourceId": "lake",
  "sql": "SELECT * FROM orders",
  "filters": {
    "@path": "/filters"
  },
  "columns": [
    "region",
    "status",
    "ordered_at"
  ]
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "filters",
  "elements": {
    "filters": {
      "type": "FilterBar",
      "props": {
        "sourceId": "lake",
        "sql": "SELECT * FROM orders",
        "filters": {
          "$state": "/filters"
        },
        "columns": [
          "region",
          "status",
          "ordered_at"
        ]
      }
    }
  }
}
```
