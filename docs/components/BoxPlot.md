# BoxPlot

`import { BoxPlot } from "@surfaces-ui/components";`

The spread of a number, as a box for each group on one scale: a line from the least value to the greatest, a box over the middle half, a mark at the median. The engine works out the five numbers, and the same table gives them to read.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `sourceId` | string | yes | The source to ask. |
| `sql` | string | yes | A single read-only SELECT statement. |
| `column` | string | yes | The number whose spread is shown. |
| `groupBy` | string |  | One box for each value of this column, highest median first. Leave out for one box. |
| `maxGroups` | number |  | The most groups drawn. Defaults to 20. |
| `label` | string |  | What the plot shows. Defaults to "Spread of {column}". |
| `emptyMessage` | string |  | Shown when there is nothing to draw. |
| `errorMessage` | string |  | Shown in place of the engine's error text. |

## Example

```tsx
<BoxPlot sourceId="demo" sql="SELECT * FROM orders" column="amount" groupBy="region" />
```
