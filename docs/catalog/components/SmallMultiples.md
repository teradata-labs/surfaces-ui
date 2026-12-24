# SmallMultiples

One small chart for each value of a column, side by side on the same axes, so many groups compare by shape: sales by month for every region. Use it in place of one chart with more than four or five series. The database works out every panel; the largest groups come first and `maxPanels` bounds them. The event, if given, is sent with `panel` and `value` when a person clicks a point.

## Props

- `sourceId`: string | binding | call
- `sql`: string | binding | call — A single read-only SELECT statement.
- `filters` (optional): array of { column: string, op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since", values?: array of (string | number | boolean | binding) } | binding — Filters applied by the database. Send the whole list each time; an empty list clears them. Or a binding (`{ "@path": "/filters" }`) to read a list kept in the surface's data model: give every view on a page the same path, with a FilterBar writing to it, and they all follow one set of filters. A filter on a column a view's rows lack (a total with no region column, under a filter by region) is left out for that view, which is drawn without it and says so in a note.
- `by`: string — The column with one panel for each of its values. Choose one with few distinct values.
- `type` (optional): "line" | "bar" | "area" | "scatter" — How every panel is drawn. Defaults to line.
- `x`: string — Column for each panel's x axis.
- `xGrain` (optional): "day" | "week" | "month" | "quarter" | "year" — Group a date or time x column by this.
- `y`: { column?: string, aggregate: "sum" | "avg" | "count" | "count_distinct" | "min" | "max" | "median" | "stddev" | "variance" | "percentile", label?: string } — The one measure every panel draws.
- `maxPanels` (optional): integer, 2 to 24 — The most panels drawn. Defaults to 12.
- `sharedScale` (optional): boolean — One y scale for every panel, so heights compare across them. Defaults to true; false lets each panel fill its own height, for comparing shapes only.
- `panelHeight` (optional): integer, 80 to 400 — Each panel's height in pixels. Defaults to 140.
- `yFormat` (optional): "number" | "compact" | "currency" | "percent"
- `label` (optional): string | binding | call — What the charts show, for assistive technology.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `emptyMessage` (optional): string | binding | call — What the people using the page read when the query answers with no rows, in place of the component's own empty text. Say what is missing and what to try: "No orders this week yet."
- `errorMessage` (optional): string | binding | call — What the people using the page read when the query fails, in place of the database's error text, which is kept for developers. Say what went wrong in their terms and what to do.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Events

Sent through the component's `action`; the event name is the one in the action.

- **select**: When a person clicks a bar or point in one of the panels. Adds `panel` (the panel's value in the `by` column), `value` (the clicked x value).

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.SmallMultiples
  sourceId="lake"
  sql="SELECT * FROM orders"
  by="region"
  x="ordered_at"
  xGrain="month"
  y={{ column: "amount", aggregate: "sum", label: "Sales" }}
  yFormat="compact"
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "by-region",
  "component": "SmallMultiples",
  "sourceId": "lake",
  "sql": "SELECT * FROM orders",
  "by": "region",
  "x": "ordered_at",
  "xGrain": "month",
  "y": {
    "column": "amount",
    "aggregate": "sum",
    "label": "Sales"
  },
  "yFormat": "compact"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "by-region",
  "elements": {
    "by-region": {
      "type": "SmallMultiples",
      "props": {
        "sourceId": "lake",
        "sql": "SELECT * FROM orders",
        "by": "region",
        "x": "ordered_at",
        "xGrain": "month",
        "y": {
          "column": "amount",
          "aggregate": "sum",
          "label": "Sales"
        },
        "yFormat": "compact"
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-small-multiples
  source-id="lake"
  sql="SELECT * FROM orders"
  by="region"
  x="ordered_at"
  x-grain="month"
  y='{"column":"amount","aggregate":"sum","label":"Sales"}'
  y-format="compact"
></sf-small-multiples>
```
