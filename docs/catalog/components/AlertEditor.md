# AlertEditor

An alert for a person to finish and save: one number from a query (a column and how it is summarised) and when it fires: above a limit, below one, or outside a range. Use it to propose an alert; nothing is stored until the person saves, and "Check now" lets them try it first without recording anything. The backend checks it on its own schedule (`every` is how often it is asked to) and tells the subscribers; you never check or send. The `saved` event carries the alert's id and version.

## Props

- `sourceId`: string | binding | call
- `sql`: string | binding | call — A single read-only SELECT statement.
- `column` (optional): string — The column the number is taken from. May be left out for a count of rows.
- `aggregate` (optional): "sum" | "avg" | "count" | "count_distinct" | "min" | "max" | "median" — Defaults to sum.
- `name` (optional): string
- `description` (optional): string — Why it matters and what to do when it fires.
- `comparison` (optional): "above" | "below" | "outside" — Defaults to above.
- `threshold` (optional): number — The limit; for outside, the lower one.
- `upper` (optional): number — Outside only: the upper limit.
- `every` (optional): "15m" | "1h" | "6h" | "1d" | "7d" — How often the backend is asked to check. Defaults to 1h.
- `subscribers` (optional): array of string — Who is told, as names or addresses the backend understands.
- `proposedBy` (optional): string — Your name, so the person knows who proposed it.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Events

Sent through the component's `action`; the event name is the one in the action.

- **saved**: When a person saves the alert. Adds `alert` (the alert's id), `name` (its name), `version` (its version: 1 for a new alert).

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.AlertEditor
  sourceId="lake"
  sql="SELECT * FROM orders WHERE status = 'refunded'"
  column="amount"
  aggregate="sum"
  name="Refunds over plan"
  comparison="above"
  threshold={5000}
  every="1h"
  proposedBy="Analyst agent"
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "refund-alert",
  "component": "AlertEditor",
  "sourceId": "lake",
  "sql": "SELECT * FROM orders WHERE status = 'refunded'",
  "column": "amount",
  "aggregate": "sum",
  "name": "Refunds over plan",
  "comparison": "above",
  "threshold": 5000,
  "every": "1h",
  "proposedBy": "Analyst agent"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "refund-alert",
  "elements": {
    "refund-alert": {
      "type": "AlertEditor",
      "props": {
        "sourceId": "lake",
        "sql": "SELECT * FROM orders WHERE status = 'refunded'",
        "column": "amount",
        "aggregate": "sum",
        "name": "Refunds over plan",
        "comparison": "above",
        "threshold": 5000,
        "every": "1h",
        "proposedBy": "Analyst agent"
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-alert-editor
  source-id="lake"
  sql="SELECT * FROM orders WHERE status = 'refunded'"
  column="amount"
  aggregate="sum"
  name="Refunds over plan"
  comparison="above"
  threshold="5000"
  every="1h"
  proposed-by="Analyst agent"
></sf-alert-editor>
```
