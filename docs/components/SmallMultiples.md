# SmallMultiples

`import { SmallMultiples } from "@surfaces-ui/components";`

One measure drawn once for each value of a column, as a grid of small charts with the same axes: a line per region where one chart with a line each would be a tangle. Panels are in order of size and share one y scale unless told otherwise, so a tall panel is a large value. The engine summarises each panel.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `sourceId` | string | yes | The source to ask. |
| `sql` | string | yes | A single read-only SELECT statement. |
| `by` | string | yes | One small chart for each value of this column, the largest first. |
| `type` | "line" \| "bar" \| "area" \| "scatter" |  | How each one is drawn: lines, bars, filled areas or points. Defaults to "line". |
| `x` | string | yes | The column along the bottom of every panel. |
| `xGrain` | "minute" \| "hour" \| "day" \| "week" \| "month" \| "quarter" \| "year" |  | Group a date or time x column into buckets of this size. |
| `y` | object | yes | The one measure every panel shows. |
| `maxPanels` | number |  | The most panels drawn. Defaults to 12; the component says when there were more. |
| `sharedScale` | boolean |  | Every panel on one y scale (the default). `false` gives each its own, for comparing shapes only; the component then says heights do not compare. |
| `panelHeight` | number |  | Each panel's height in pixels. Defaults to 140. |
| `yFormat` | "number" \| "percent" \| "currency" |  | How the y axis writes its numbers. |
| `label` | string |  | What the set shows. Defaults to "{measure} by {by}". |
| `emptyMessage` | string |  | Shown when there is nothing to draw. |
| `errorMessage` | string |  | Shown in place of the engine's error text. |

## Callbacks

- `onPointClick`: A point in a panel was pressed: the panel, its x and its value.

## Example

```tsx
<SmallMultiples
  sourceId="demo"
  sql="SELECT * FROM orders"
  by="region"
  x="ordered_at"
  xGrain="month"
  y={{"column":"amount","aggregate":"sum","label":"Sales"}}
  yFormat="currency"
  onPointClick={…}
/>
```
