# CorrelationMatrix

`import { CorrelationMatrix } from "@surfaces-ui/components";`

How the number columns of a result move together: Pearson's r for every pair, each cell holding the number and tinted by its strength. It reads a random sample the engine picks and says how many rows that was.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `sourceId` | string | yes | The source to ask. |
| `sql` | string | yes | A single read-only SELECT statement. |
| `columns` | string[] |  | The number columns to compare, in this order. Leave out for all of them. |
| `sampleRows` | number |  | How many rows the engine is asked to pick at random. Defaults to 5,000. |
| `maxColumns` | number |  | The most columns compared. Defaults to 12. |
| `label` | string |  | The table's caption. |
| `emptyMessage` | string |  | Shown when there are fewer than two number columns, or no rows. |
| `errorMessage` | string |  | Shown in place of the engine's error text. |

## Callbacks

- `onPickPair`: A pair was pressed, with the two columns and r. With it the cells are buttons.

## Example

```tsx
<CorrelationMatrix
  sourceId="demo"
  sql="SELECT * FROM orders"
  columns={["amount","units","discount","days_to_ship"]}
  onPickPair={…}
/>
```
