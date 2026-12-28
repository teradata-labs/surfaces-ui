# SqlProposal
SQL you propose, shown for review. It never runs on its own: a person presses Run, and the result appears beneath it. The event, if given, is sent with `sql` when they do.
- `sourceId`: string | binding | call
- `sql`: string | binding | call
- `title` (optional): string
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Sends:
- **run**: When a person presses Run. Adds `sql` (the SQL as run).
Example: `{"id":"proposal","component":"SqlProposal","sourceId":"lake","title":"Revenue by region","sql":"SELECT region, SUM(amount) AS revenue FROM orders GROUP BY region"}`
As a tag:
```html
<sf-sql-proposal
  source-id="lake"
  title="Revenue by region"
  sql="SELECT region, SUM(amount) AS revenue FROM orders GROUP BY region"
></sf-sql-proposal>
```
