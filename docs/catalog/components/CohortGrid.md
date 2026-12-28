# CohortGrid

How groups that began at different times hold up over the periods after: retention by signup month, repeat orders by first-order quarter. A row for each group, a column for each period since it began, each cell a share of where the group started. The query must already hold, for each row, its group and how many whole periods after the group began it happened (0 for the first); the database counts, the grid lays the triangle out. The event, if given, is sent with `cohort`, `period` and `value` when a person presses a cell.

## Props

- `sourceId`: string | binding | call
- `sql`: string | binding | call — A single read-only SELECT statement with a row for each thing counted, its group and its period number.
- `filters` (optional): array of { column: string, op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since", values?: array of (string | number | boolean | binding) } | binding — Filters applied by the database. Send the whole list each time; an empty list clears them. Or a binding (`{ "@path": "/filters" }`) to read a list kept in the surface's data model: give every view on a page the same path, with a FilterBar writing to it, and they all follow one set of filters. A filter on a column a view's rows lack (a total with no region column, under a filter by region) is left out for that view, which is drawn without it and says so in a note.
- `cohort`: string — The column that names each group: the month a customer signed up.
- `cohortGrain` (optional): "day" | "week" | "month" | "quarter" | "year" — Group a date or time cohort column by this.
- `period`: string — The column of whole numbers saying how many periods after its group began a row happened: 0, 1, 2.
- `column` (optional): string — What is counted in each cell, such as the customer id. Leave out to count rows.
- `aggregate` (optional): "sum" | "avg" | "count" | "count_distinct" | "min" | "max" | "median" | "stddev" | "variance" | "percentile" — Defaults to count_distinct with a column and count without.
- `show` (optional): "share" | "value" — share (the default) writes each cell as a share of its group's first period; value writes the number itself.
- `periodLabel` (optional): string — What a period is called in the headings: "Month", "Week".
- `maxCohorts` (optional): integer, 2 to 60 — The most groups drawn, the latest kept. Defaults to 24.
- `maxPeriods` (optional): integer, 1 to 36 — The most periods drawn. Defaults to 12.
- `label` (optional): string | binding | call — What the grid shows, as its caption.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `emptyMessage` (optional): string | binding | call — What the people using the page read when the query answers with no rows, in place of the component's own empty text. Say what is missing and what to try: "No orders this week yet."
- `errorMessage` (optional): string | binding | call — What the people using the page read when the query fails, in place of the database's error text, which is kept for developers. Say what went wrong in their terms and what to do.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Events

Sent through the component's `action`; the event name is the one in the action.

- **select**: When a person presses a cell. Adds `cohort` (the group's name), `period` (the period, from 0), `value` (the cell's value).

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.CohortGrid
  sourceId="lake"
  sql="SELECT customer_id, signup_month, months_since_signup FROM customer_activity"
  cohort="signup_month"
  period="months_since_signup"
  column="customer_id"
  periodLabel="Month"
  label="Customers still ordering, by signup month"
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "retention",
  "component": "CohortGrid",
  "sourceId": "lake",
  "sql": "SELECT customer_id, signup_month, months_since_signup FROM customer_activity",
  "cohort": "signup_month",
  "period": "months_since_signup",
  "column": "customer_id",
  "periodLabel": "Month",
  "label": "Customers still ordering, by signup month"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "retention",
  "elements": {
    "retention": {
      "type": "CohortGrid",
      "props": {
        "sourceId": "lake",
        "sql": "SELECT customer_id, signup_month, months_since_signup FROM customer_activity",
        "cohort": "signup_month",
        "period": "months_since_signup",
        "column": "customer_id",
        "periodLabel": "Month",
        "label": "Customers still ordering, by signup month"
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-cohort-grid
  source-id="lake"
  sql="SELECT customer_id, signup_month, months_since_signup FROM customer_activity"
  cohort="signup_month"
  period="months_since_signup"
  column="customer_id"
  period-label="Month"
  label="Customers still ordering, by signup month"
></sf-cohort-grid>
```
