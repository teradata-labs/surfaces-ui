# GeoMap

A number for each place, as a map shaded from zero, with the same numbers in a table. Use it only when where things are is the point; a sorted bar chart compares places better. `map` names shapes the host offers (ask which, or use the ones your instructions list); you cannot send shapes. Values in the `region` column must be the shapes' names: a place the map does not have is listed, not drawn. The event, if given, is sent with `region` and `value` when a person presses a place.

## Props

- `sourceId`: string | binding | call
- `sql`: string | binding | call — A single read-only SELECT statement.
- `filters` (optional): array of { column: string, op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since", values?: array of (string | number | boolean | binding) } | binding — Filters applied by the database. Send the whole list each time; an empty list clears them. Or a binding (`{ "@path": "/filters" }`) to read a list kept in the surface's data model: give every view on a page the same path, with a FilterBar writing to it, and they all follow one set of filters. A filter on a column a view's rows lack (a total with no region column, under a filter by region) is left out for that view, which is drawn without it and says so in a note.
- `map`: string — The name of a map the host offers, such as "us-states" or "world".
- `region`: string — The column that names each row's place, as the map names it.
- `value`: { column?: string, aggregate: "sum" | "avg" | "count" | "count_distinct" | "min" | "max" | "median" | "stddev" | "variance" | "percentile", label?: string } — The measure each place is shaded by.
- `format` (optional): "number" | "compact" | "currency" | "percent"
- `height` (optional): integer, 160 to 1200
- `label` (optional): string | binding | call — What the map shows, for assistive technology.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `emptyMessage` (optional): string | binding | call — What the people using the page read when the query answers with no rows, in place of the component's own empty text. Say what is missing and what to try: "No orders this week yet."
- `errorMessage` (optional): string | binding | call — What the people using the page read when the query fails, in place of the database's error text, which is kept for developers. Say what went wrong in their terms and what to do.

## Events

Sent through the component's `action`; the event name is the one in the action.

- **select**: When a person presses a place, on the map or in its table. Adds `region` (the place's name), `value` (its value, or empty when it has none).

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.GeoMap
  sourceId="lake"
  sql="SELECT * FROM orders"
  map="us-states"
  region="state"
  value={{ column: "amount", aggregate: "sum", label: "Sales" }}
  format="currency"
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "by-state",
  "component": "GeoMap",
  "sourceId": "lake",
  "sql": "SELECT * FROM orders",
  "map": "us-states",
  "region": "state",
  "value": {
    "column": "amount",
    "aggregate": "sum",
    "label": "Sales"
  },
  "format": "currency"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "by-state",
  "elements": {
    "by-state": {
      "type": "GeoMap",
      "props": {
        "sourceId": "lake",
        "sql": "SELECT * FROM orders",
        "map": "us-states",
        "region": "state",
        "value": {
          "column": "amount",
          "aggregate": "sum",
          "label": "Sales"
        },
        "format": "currency"
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-geo-map
  source-id="lake"
  sql="SELECT * FROM orders"
  map="us-states"
  region="state"
  value='{"column":"amount","aggregate":"sum","label":"Sales"}'
  format="currency"
></sf-geo-map>
```
