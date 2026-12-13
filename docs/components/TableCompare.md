# TableCompare

`import { TableCompare } from "@surfaces-ui/components";`

What changed between two sets of rows: which were added, which removed, and for those that changed, each value as it was and as it is. Rows are matched on `keys`. It reads up to `limit` rows from each side in key order, so it is for a reviewable change, not a whole warehouse table.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `sourceId` | string | yes | The source to ask. |
| `before` | string | yes | The rows as they were: a query. |
| `after` | string | yes | The rows as they are now. |
| `keys` | string[] | yes | The columns that say which row is which. |
| `columns` | string[] |  | Compare only these columns. |
| `limit` | number |  | The most rows read from each side. Defaults to 500. |
| `showSame` | boolean |  | Show the rows that did not change as well. |
| `label` | string |  | The region's name for assistive technology. |
| `emptyMessage` | string |  | Shown when nothing changed. |
| `errorMessage` | string |  | Shown in place of the engine's error text. |

## Example

```tsx
<TableCompare
  sourceId="demo"
  before="SELECT * FROM customers_before"
  after="SELECT * FROM customers_after"
  keys={["id"]}
/>
```
