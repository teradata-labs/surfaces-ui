# ColumnLineageView

Column-level lineage read from the lineage backend: what one column is made from and what is made from it, or the same for every column of a table when `column` is left out. Drawn as ColumnLineage, with the column asked for chosen. The backend works the lineage out; you name where to start and how far to walk. Says so where no lineage is recorded.

## Props

- `sourceId`: string | binding | call
- `table`: string | binding | call — The table to start from, as the backend names it.
- `column` (optional): string | binding | call — The column to start from. Left out, the walk starts from every column of the table.
- `direction` (optional): "both" | "upstream" | "downstream" — Defaults to both.
- `depth` (optional): integer, 1 to 20 — How many steps to walk. Left out, the backend decides.
- `show` (optional): "all" | "path" — path draws only the chosen column's lineage. Defaults to all.
- `label` (optional): string
- `height` (optional): integer, 160 to 1200 — Largest height of the diagram in px. Defaults to 420.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }

## Events

Sent through the component's `action`; the event name is the one in the action.

- **select**: When a person chooses a column. Adds `table` (the table's id), `column` (the column).

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.ColumnLineageView
  sourceId="lake"
  table="daily_sales"
  column="revenue"
  direction="upstream"
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "revenue-sources",
  "component": "ColumnLineageView",
  "sourceId": "lake",
  "table": "daily_sales",
  "column": "revenue",
  "direction": "upstream"
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "revenue-sources",
  "elements": {
    "revenue-sources": {
      "type": "ColumnLineageView",
      "props": {
        "sourceId": "lake",
        "table": "daily_sales",
        "column": "revenue",
        "direction": "upstream"
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-column-lineage-view
  source-id="lake"
  table="daily_sales"
  column="revenue"
  direction="upstream"
></sf-column-lineage-view>
```
