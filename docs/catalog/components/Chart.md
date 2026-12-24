# Chart

A chart over a SQL query. Give each measure an aggregate so the database summarises the data; without one the chart plots a random sample of rows. Choose the form from the comparison: bars for amounts across categories (they are sorted largest first and start at zero), a line with xGrain for change over time, xBins for a distribution, scatter for two measures. Avoid a pie beyond five slices, more than five lines, and a second y scale (use two charts on the same x instead); advice on a hard-to-read chart reaches you as a note, not the page. Colour a categorical breakdown from one `values` map (see Rules); split a total by it with `splitBy` and `stacked`. For few periods, or parts compared across periods, use stacked bars rather than a stacked area (four series at most). The other types each draw the first measure, from the same query, and are for what a basic chart cannot show: heatmap (a measure across x and splitBy, as colour: hours by weekday), funnel (how much is left at each stage of a process, x the stages, in the order of a `values` map, else largest first), treemap (many parts of a whole, x the parts, grouped by splitBy), sankey (how much flows from each x to each splitBy value, which it needs; a path of three or more columns is one chart: one query of source, target rows for every step). Prefer a basic chart: sorted bars compare parts better than a treemap, a line shows change better than a heatmap. A sankey is grey unless nodes are mapped: map the ones that mean something (a status) in `values` with a tone, and keep each column to a handful of values. A heatmap's month or date needs no formatting in the SQL. Bars, funnel stages, heat-map cells and flows print their values where they fit; give measures `yFormat` and a `unit` ("days"). To mark values past a `references` line give it `emphasize: "above"` (or "below"); `caption` is one sentence on what the chart shows, and `summary: true` adds a factual line from the data. Give a Chart a `title` that says what it shows unless a heading directly above it already does.

## Props

- `sourceId`: string | binding | call
- `sql`: string | binding | call — A single read-only SELECT statement.
- `filters` (optional): array of { column: string, op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since", values?: array of (string | number | boolean | binding) } | binding — Filters applied by the database. Send the whole list each time; an empty list clears them. Or a binding (`{ "@path": "/filters" }`) to read a list kept in the surface's data model: give every view on a page the same path, with a FilterBar, FilterSearch, FilterSelect or DateRangePicker writing to it, and they all follow it. A filter on a column a view's rows lack (a total with no region column, under a filter by region) is left out for that view, which is drawn without it and says so in a note.
- `type`: "bar" | "line" | "area" | "scatter" | "pie" | "heatmap" | "funnel" | "treemap" | "sankey" — bar, line, area, scatter or pie for most charts; heatmap, funnel, treemap or sankey only for what a basic chart cannot show.
- `x`: string — Column for the x axis, the slices of a pie, the columns of a heatmap, the stages of a funnel, the parts of a treemap, or where a sankey's flows start.
- `xGrain` (optional): "minute" | "hour" | "day" | "week" | "month" | "quarter" | "year" — Group a date or time x column into buckets of this size. Use it for every time series.
- `xBins` (optional): integer, 2 to 200 — Group a numeric x column into about this many bins, for a histogram.
- `y`: array of { measure?: string, column?: string, aggregate?: "sum" | "avg" | "count" | "count_distinct" | "min" | "max" | "median" | "stddev" | "variance" | "percentile", percentile?: number, 0 to 1, expression?: string, terms?: { [name]: object }, label?: string, type?: "bar" | "line" | "area" | "scatter", axis?: "left" | "right", slot?: integer, 1 to 12 } — One entry per series.
- `splitBy` (optional): string — Column whose values become separate series; the rows of a heatmap, the groups of a treemap, or where a sankey's flows go.
- `stacked` (optional): boolean
- `colorBy` (optional): "series" | "category" — "category" gives each bar of a one-measure bar chart (no splitBy) its category's colour, with no legend: from `values` for the values it lists, the theme's for the rest, up to eight categories. Otherwise leave it out: one colour for one measure is the default.
- `values` (optional): { [name]: { label?: string, tone?: "neutral" | "info" | "success" | "warning" | "danger", color?: "gray" | "red" | "orange" | "amber" | "green" | "teal" | "blue" | "indigo" | "purple" | "pink" | "brown" } } | binding — Words, colour and order for the values of the `splitBy` column or a category x: a map bound once from the data model (`{ "@path": "/plans" }`), shared by every chart and grid. A value takes `label` and a `tone` (for good or bad) or a `color` named to fit it (a Red line red). Key order is the stack, legend and bar order.
- `words` (optional): boolean — Show the codes of a category x and of `splitBy` as words: `IN_PROGRESS` as "In progress". Ids with digits stay as they are; a `values` label wins.
- `select` (optional): binding — Makes the chart a filter: the path of a shared filter list (the one its `filters` and a FilterBar use). A click on a bar filters the page to that x value, a click on it again clears it, and this chart ignores filters on its own x column so the bars a person clicks stay. Only for a category x (no xGrain or xBins).
- `sort` (optional): "value" | "x" — Order of bars. Bars over categories are sorted largest first unless you say "x". Dates, bins, numbers and month names keep their own order.
- `horizontal` (optional): boolean — Turn bars on their side: categories down the left, largest at the top. For long or many category names. Bars on one scale only.
- `legend` (optional): "top" | "bottom" | "right" | "none" — Leave out: up to four lines are labelled at their ends, and one series needs no legend.
- `xTitle` (optional): string
- `yTitle` (optional): string
- `yRightTitle` (optional): string
- `references` (optional): array of { value: any, axis?: "y" | "x", label?: string, emphasize?: "above" | "below", tone?: "warning" | "danger" | "success" | "info" } — Lines across the plot at fixed values: a target, a limit, the day something changed. Charts with axes only.
- `band` (optional): { lower: string, upper: string, aggregate?: "sum" | "avg" | "count" | "count_distinct" | "min" | "max" | "median" | "stddev" | "variance" | "percentile", label?: string } — The range the first measure was expected to stay in, from two columns of the same query: a forecast's interval, the usual range for the season. Drawn as a strip behind the measure, with each point outside it ringed and named beneath the chart. You bring the range; nothing here forecasts. One unsplit, unstacked measure only.
- `title` (optional): string | binding | call — The heading above the chart, also its accessible name. With no `title` or `label` one is made from the columns ("Revenue by region"); "" for none.
- `caption` (optional): string | binding | call — One sentence under the chart: what it shows.
- `summary` (optional): boolean — `true` adds a factual line from the data (highest, lowest, first to last, marks past an emphasized line), after `caption`.
- `yFormat` (optional): "number" | "compact" | "currency" | "percent" — How the left axis writes its numbers: "percent" for a rate (6%, not 0.06), "currency" for money. Labels only.
- `unit` (optional): string — Words after every value it writes: "days" makes "16.9 days".
- `valueLabels` (optional): "auto" | "none" | "all" — "none" prints no values on marks; "all" lets more bars carry one. Default "auto": where all fit.
- `height` (optional): integer, 160 to 1200
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } }, functionCall?: call } | { functionCall: call }
- `label` (optional): string — Accessible name, not drawn; defaults to the title.
- `emptyMessage` (optional): string | binding | call — What the people using the page read when the query answers with no rows, in place of the component's own empty text. Say what is missing and what to try: "No orders this week yet."
- `errorMessage` (optional): string | binding | call — What the people using the page read when the query fails, in place of the database's error text, which is kept for developers. Say what went wrong in their terms and what to do.

## Events

Sent through the component's `action`; the event name is the one in the action.

- **select**: When a person clicks a bar or point. Adds `column` (the x column), `value` (the clicked x value), `series` (the series clicked).

## Example

The same component written three ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.Chart
  sourceId="lake"
  sql="SELECT * FROM orders"
  type="bar"
  x="region"
  y={[{ column: "amount", aggregate: "sum", label: "Revenue" }]}
  yTitle="Revenue"
  title="Revenue by region, largest first"
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "chart",
  "component": "Chart",
  "sourceId": "lake",
  "sql": "SELECT * FROM orders",
  "type": "bar",
  "x": "region",
  "y": [
    {
      "column": "amount",
      "aggregate": "sum",
      "label": "Revenue"
    }
  ],
  "yTitle": "Revenue",
  "title": "Revenue by region, largest first"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "chart",
  "elements": {
    "chart": {
      "type": "Chart",
      "props": {
        "sourceId": "lake",
        "sql": "SELECT * FROM orders",
        "type": "bar",
        "x": "region",
        "y": [
          {
            "column": "amount",
            "aggregate": "sum",
            "label": "Revenue"
          }
        ],
        "yTitle": "Revenue",
        "title": "Revenue by region, largest first"
      }
    }
  }
}
```
