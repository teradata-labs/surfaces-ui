# ExportButton

A button that saves a query's whole result as a CSV file, with the filters and sort given, not only the rows on screen. The backend writes the file and bounds it; the button says how many rows were saved and whether the limit cut it short. Put it beside the grid or chart it exports, with the same `sql` and `filters`.

## Props

- `sourceId`: string | binding | call
- `sql`: string | binding | call — A single read-only SELECT statement.
- `filters` (optional): array of { column: string, op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since", values?: array of (string | number | boolean | binding) } | binding — Filters applied by the database. Send the whole list each time; an empty list clears them. Or a binding (`{ "@path": "/filters" }`) to read a list kept in the surface's data model: give every view on a page the same path, with a FilterBar writing to it, and they all follow one set of filters. A filter on a column a view's rows lack (a total with no region column, under a filter by region) is left out for that view, which is drawn without it and says so in a note.
- `sorts` (optional): array of { column: string, desc?: boolean } — Sort order, most important first. An empty list clears it.
- `columns` (optional): array of string — Save only these columns, in this order.
- `name` (optional): string — The file's name without its ending. Defaults to "export".
- `label` (optional): string | binding | call — The button's words. Defaults to "Export CSV".
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.ExportButton
  sourceId="lake"
  sql="SELECT * FROM orders"
  name="orders"
  sorts={[{ column: "ordered_at", desc: true }]}
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "save",
  "component": "ExportButton",
  "sourceId": "lake",
  "sql": "SELECT * FROM orders",
  "name": "orders",
  "sorts": [
    {
      "column": "ordered_at",
      "desc": true
    }
  ]
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "save",
  "elements": {
    "save": {
      "type": "ExportButton",
      "props": {
        "sourceId": "lake",
        "sql": "SELECT * FROM orders",
        "name": "orders",
        "sorts": [
          {
            "column": "ordered_at",
            "desc": true
          }
        ]
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-export-button
  source-id="lake"
  sql="SELECT * FROM orders"
  name="orders"
  sorts='[{"column":"ordered_at","desc":true}]'
></sf-export-button>
```
