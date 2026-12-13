# ExportButton

`import { ExportButton } from "@surfaces-ui/components";`

Saves a query's whole result as a CSV file, with the filters, order and columns of the view it sits beside. The rows are streamed from the backend, so the file is not limited to what a grid has loaded; the backend's own row limit is the only one, and the button says when it was reached. While it runs it counts the rows and becomes Stop.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `sourceId` | string | yes | The source to ask. |
| `sql` | string | yes | A single read-only SELECT statement. |
| `sorts` | object[] |  | The order of the rows in the file. |
| `columns` | string[] |  | Only these columns, in this order. |
| `name` | string |  | The file's name without its ending. Defaults to "export". |
| `label` | string |  | The button's words. Defaults to "Download CSV". |
| `variant` | "default" \| "primary" \| "quiet" |  |  |
| `size` | "sm" \| "md" |  |  |

## Callbacks

- `onExported`: The file was saved: how many rows it holds, whether the server's row limit cut it short, and its name.

## Example

```tsx
<ExportButton
  sourceId="demo"
  sql="SELECT * FROM orders"
  columns={["id","region","channel","amount"]}
  sorts={[{"column":"amount","desc":true}]}
  name="orders"
  onExported={…}
/>
```
