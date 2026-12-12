# DataProfile

`import { DataProfile } from "@surfaces-ui/components";`

What is in every column of a query's result before anyone charts it: how full it is, how many different values, its range and median, and its distribution (bars for numbers and times, the most common values for text). The engine does the counting; no rows are read into the page.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `sourceId` | string | yes | The source to ask. |
| `sql` | string | yes | Any query: a table, or the SQL a person just ran. |
| `columns` | string[] |  | Profile only these columns, in this order. |
| `bins` | number |  | About how many bars a number's range is cut into. Defaults to 12. |
| `top` | number |  | How many of a text column's most common values are shown. Defaults to 5. |
| `maxColumns` | number |  | The most columns profiled. Defaults to 40. |
| `label` | string |  | The table's name for assistive technology. |
| `emptyMessage` | string |  | Shown in place of the profile when the query answers with no rows. |
| `errorMessage` | string |  | Shown in place of the engine's error text. |

## Callbacks

- `onPickValue`: One of a column's most common values was pressed, with the column and the value. With it the values are buttons.

## Example

```tsx
<DataProfile sourceId="demo" sql="SELECT * FROM orders" onPickValue={…} />
```
