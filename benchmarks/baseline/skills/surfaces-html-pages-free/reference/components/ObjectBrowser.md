# ObjectBrowser
A tree of the source's catalogs, schemas, tables and columns, with the tables each one joins. Use it when a person needs to look around. The event is sent with `table` (and `column`) when they pick something. Give `opened` a data path and opening a table also writes its name there, inside the surface; bind another component's `table` to the same path and it follows, with no agent. The event is still sent.
- `sourceId`: string | binding | call
- `height` (optional): integer, 200 to 1200
- `checkboxes` (optional): boolean — A check mark on every row that can be picked, so a person sees they can pick several (Ctrl or ⌘ click and Shift click do the same).
- `opened` (optional): binding — Where the opened table's name is written in this surface's data model.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
Sends:
- **select**: When a table, column or join is picked. Adds `table` (table name), `column` (column name, or empty).
Example: `{"id":"browse","component":"ObjectBrowser","sourceId":"lake","height":360}`
As a tag:
```html
<sf-object-browser source-id="lake" height="360"></sf-object-browser>
```
