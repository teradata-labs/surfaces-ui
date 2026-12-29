# ModelDiagram
A relationship diagram: tables as cards with their columns and lines between the columns that join. A person can drag columns together to add joins. Use it to show or agree how tables relate. The event is sent with `sql`, `tables` and `joins` when they press Use as query.
- `sourceId`: string | binding | call
- `tables`: array of string — Tables to show.
- `joins` (optional): array of { left: string, right: string, keys: array of object, inferred?: boolean, declared?: boolean, type?: "inner" | "left" | "right" | "full" }
- `rowsFrom` (optional): boolean — The first table's rows are the result's rows: it is marked, the rest are laid out as its detail, and each join says whether it adds one row or can repeat rows. Use it to show which tables can be joined without double counting.
- `suggest` (optional): boolean — False to leave out joins the backend would guess from column names; the joins you send and those the source declares are still shown. Default true.
- `height` (optional): integer, 200 to 1200
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
Sends:
- **use**: When a person presses Use as query. Adds `sql` (the generated SELECT), `tables` (the tables), `joins` (the joins kept).
Example: `{"id":"model","component":"ModelDiagram","sourceId":"lake","tables":["orders","customers"],"joins":[{"left":"orders","right":"customers","keys":[{"leftColumn":"customer_id","rightColumn":"customer_id"}],"inferred":true}],"action":{"event":{"name":"use_model"}}}`
As a tag:
```html
<sf-model-diagram
  source-id="lake"
  tables='["orders","customers"]'
  joins='[{"left":"orders","right":"customers","keys":[{"leftColumn":"customer_id","rightColumn":"customer_id"}],"inferred":true}]'
  action='{"event":{"name":"use_model"}}'
></sf-model-diagram>
```
