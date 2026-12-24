# MetricTree

A headline number broken into the numbers that drive it, each worked out by the database and each saying how far it moved: revenue into orders and average order value, or into its regions. Every node names its `parent`; the one with none is the headline. Use it to answer why a number moved; use Metric for one number and a bar chart to rank many. Set `additive` only where the numbers under a node add up to it. The event, if given, is sent with the node's `id` and `label` when a person presses its number.

## Props

- `sourceId`: string | binding | call
- `sql`: string | binding | call — A single read-only SELECT statement every number is worked out over.
- `filters` (optional): array of { column: string, op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since", values?: array of (string | number | boolean | binding) } | binding — Filters applied by the database. Send the whole list each time; an empty list clears them. Or a binding (`{ "@path": "/filters" }`) to read a list kept in the surface's data model: give every view on a page the same path, with a FilterBar writing to it, and they all follow one set of filters. A filter on a column a view's rows lack (a total with no region column, under a filter by region) is left out for that view, which is drawn without it and says so in a note.
- `nodes`: array of { id: string, parent?: string, label: string, column?: string, aggregate: "sum" | "avg" | "count" | "count_distinct" | "min" | "max" | "median" | "stddev" | "variance" | "percentile", filters?: array of object, format?: "number" | "compact" | "currency" | "percent", currency?: string, better?: "up" | "down", note?: string } — Every number, the headline first, each under its parent in the order drawn.
- `compare` (optional): { filters: array of { column: string, op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since", values?: array } | binding, label: string } — The same numbers over other rows; each node then says how far it moved from them.
- `additive` (optional): boolean — True only where the numbers under a node are parts that add up to it (revenue by region): each is then also written as a share of the one above.
- `openDepth` (optional): integer, 1 to 6 — How many levels start open. Defaults to 2.
- `label` (optional): string | binding | call — What the tree shows, for assistive technology.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `emptyMessage` (optional): string | binding | call — What the people using the page read when the query answers with no rows, in place of the component's own empty text. Say what is missing and what to try: "No orders this week yet."
- `errorMessage` (optional): string | binding | call — What the people using the page read when the query fails, in place of the database's error text, which is kept for developers. Say what went wrong in their terms and what to do.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Events

Sent through the component's `action`; the event name is the one in the action.

- **select**: When a person presses a number. Adds `id` (the node's id), `label` (the node's label).

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.MetricTree
  sourceId="lake"
  sql="SELECT * FROM orders"
  nodes={[{ id: "revenue", label: "Revenue", column: "amount", aggregate: "sum", format: "currency", better: "up", note: "Orders × average order value" }, { id: "orders", parent: "revenue", label: "Orders", aggregate: "count", better: "up" }, { id: "value", parent: "revenue", label: "Average order value", column: "amount", aggregate: "avg", format: "currency", better: "up" }]}
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "why-revenue",
  "component": "MetricTree",
  "sourceId": "lake",
  "sql": "SELECT * FROM orders",
  "nodes": [
    {
      "id": "revenue",
      "label": "Revenue",
      "column": "amount",
      "aggregate": "sum",
      "format": "currency",
      "better": "up",
      "note": "Orders × average order value"
    },
    {
      "id": "orders",
      "parent": "revenue",
      "label": "Orders",
      "aggregate": "count",
      "better": "up"
    },
    {
      "id": "value",
      "parent": "revenue",
      "label": "Average order value",
      "column": "amount",
      "aggregate": "avg",
      "format": "currency",
      "better": "up"
    }
  ]
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "why-revenue",
  "elements": {
    "why-revenue": {
      "type": "MetricTree",
      "props": {
        "sourceId": "lake",
        "sql": "SELECT * FROM orders",
        "nodes": [
          {
            "id": "revenue",
            "label": "Revenue",
            "column": "amount",
            "aggregate": "sum",
            "format": "currency",
            "better": "up",
            "note": "Orders × average order value"
          },
          {
            "id": "orders",
            "parent": "revenue",
            "label": "Orders",
            "aggregate": "count",
            "better": "up"
          },
          {
            "id": "value",
            "parent": "revenue",
            "label": "Average order value",
            "column": "amount",
            "aggregate": "avg",
            "format": "currency",
            "better": "up"
          }
        ]
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-metric-tree
  source-id="lake"
  sql="SELECT * FROM orders"
  nodes='[{"id":"revenue","label":"Revenue","column":"amount","aggregate":"sum","format":"currency","better":"up","note":"Orders × average order value"},{"id":"orders","parent":"revenue","label":"Orders","aggregate":"count","better":"up"},{"id":"value","parent":"revenue","label":"Average order value","column":"amount","aggregate":"avg","format":"currency","better":"up"}]'
></sf-metric-tree>
```
