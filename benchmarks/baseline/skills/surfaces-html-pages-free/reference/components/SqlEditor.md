# SqlEditor
An editor for a person to write or change SQL. The event is sent with `sql` when they run it.
- `sql` (optional): string | binding | call
- `dialect` (optional): "standard" | "duckdb" | "teradata" | "postgres"
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Sends:
- **run**: When a person runs the SQL. Adds `sql` (the SQL as written).
Example: `{"id":"editor","component":"SqlEditor","sql":"SELECT * FROM orders","action":{"event":{"name":"run"}}}`
As a tag:
```html
<sf-sql-editor
  sql="SELECT * FROM orders"
  action='{"event":{"name":"run"}}'
></sf-sql-editor>
```
