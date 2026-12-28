# RelationshipGraph
A small map of one table and the tables it joins with or resembles. For several tables and their columns, use ModelDiagram. Give `opened` a data path and opening a table also writes its name there, inside the surface; bind another component's `table` to the same path and it follows, with no agent. The event is still sent.
- `sourceId`: string | binding | call
- `table`: string | binding | call
- `opened` (optional): binding — Where the opened table's name is written in this surface's data model.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Sends:
- **open**: When a related table is opened. Adds `table` (table name).
Example: `{"id":"around","component":"RelationshipGraph","sourceId":"lake","table":"orders"}`
As a tag:
```html
<sf-relationship-graph source-id="lake" table="orders"></sf-relationship-graph>
```
