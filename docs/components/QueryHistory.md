# QueryHistory

`import { QueryHistory } from "@surfaces-ui/components";`

The queries a person has run, newest first and grouped by day, to find one again, open it or run it again; saved ones can be shown alone. It shows the runs it is given and never runs SQL itself.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `runs` | object[] | yes | `{ id, sql, ranAt, status, durationMs, rowCount, error, source, by, name, saved }` for each run. |
| `search` | boolean |  | A box to search the SQL and names. On by default. |
| `label` | string |  | The region's name. |
| `emptyMessage` | string |  | Shown when there are no runs. |

## Callbacks

- `onOpen`: A run was pressed: put its SQL back in the editor.
- `onRunAgain`: Run this one again.
- `onSave`: Save or unsave a run, with the run and the new state.
- `onRemove`: Remove a run from the history.

## Example

```tsx
<QueryHistory
  runs={[{"id":"1","sql":"SELECT region, sum(amount) AS revenue FROM orders GROUP BY region ORDER BY revenue DESC","ranAt":"2026-12-12T09:30:00Z","status":"done","durationMs":420,"rowCount":4,"source":"Warehouse","name":"Revenue by region","saved":true},{"id":"2","sql":"SELECT * FROM orders WHERE amount > 500 ORDER BY ordered_at DESC","ranAt":"2026-12-12T08:10:00Z","status":"done","durationMs":1830,"rowCount":212,"source":"Warehouse"},{"id":"3","sql":"SELECT customer, count(*) FROM order GROUP BY customer","ranAt":"2026-12-11T16:45:00Z","status":"failed","error":"Table order does not exist","source":"Warehouse"}]}
  onOpen={…}
  onRunAgain={…}
  onSave={…}
  onRemove={…}
/>
```
