# QueryPlan
How the database intends to run a query, without running it: the steps as a tree and the engine's own plan text. Use it to explain why a query is slow.
- `sourceId`: string | binding | call
- `sql`: string | binding | call — A single read-only SELECT statement.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"plan","component":"QueryPlan","sourceId":"lake","sql":"SELECT region, SUM(amount) FROM orders GROUP BY region"}`
As a tag:
```html
<sf-query-plan
  source-id="lake"
  sql="SELECT region, SUM(amount) FROM orders GROUP BY region"
></sf-query-plan>
```
