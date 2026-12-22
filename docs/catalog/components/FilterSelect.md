# FilterSelect

A labelled choice of one column's values: a select, or with `display: "segmented"` a bar of a few. Choosing writes an `eq` filter for `column` (`in` with `multiple`) into `filters`, a path in the surface's data model, keeping other filters there; views given the same `filters` path follow it. `value` also writes the choice to a path of its own; give `filters`, `value` or both. The choices are `options`, or the column's distinct values read with `sourceId` and `sql`. For the few filters a page is read by, beside FilterSearch and DateRangePicker; FilterBar is for any filter on any column.

## Props

- `label`: string | binding | call — What is chosen: "Plan".
- `column`: string — The column the choice filters.
- `filters` (optional): binding — The shared filter list, e.g. { "@path": "/filters" }.
- `value` (optional): binding — A path that also gets the chosen value (a list with `multiple`; null when cleared).
- `options` (optional): array of (string | { label: string, value: any }) — The choices in order: text, or { label, value }. Leave out to read them from the database.
- `values` (optional): { [name]: { label?: string, tone?: "neutral" | "info" | "success" | "warning" | "danger", color?: "gray" | "red" | "orange" | "amber" | "green" | "teal" | "blue" | "indigo" | "purple" | "pink" | "brown" } } | binding — In place of `options`: the page's `values` map (or a binding to it); its keys are the choices, in its order, with its labels.
- `words` (optional): boolean — Show codes among the choices as words (`IN_PROGRESS` as "In progress"); the filter still gets the code.
- `sourceId` (optional): string | binding | call — With `sql`, read the choices from the database: the distinct values of `column`, up to 50.
- `sql` (optional): string | binding | call — A single read-only SELECT statement.
- `display` (optional): "select" | "segmented" — "segmented" is one bar for up to six choices.
- `multiple` (optional): boolean — Allow several values, drawn as chips.
- `required` (optional): boolean — Leave out "All", for a page that must always have a choice.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } }, functionCall?: call } | { functionCall: call }
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.

## Events

Sent through the component's `action`; the event name is the one in the action.

- **change**: When a person chooses a value, or All. Adds `filters` (the whole filter list), `value` (the chosen value, a list with `multiple`, or null).

## Example

The same component written three ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.FilterSelect
  label="Plan"
  column="plan"
  filters={{ "@path": "/filters" }}
  options={["Pro", "Team", "Free"]}
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "plan",
  "component": "FilterSelect",
  "label": "Plan",
  "column": "plan",
  "filters": {
    "@path": "/filters"
  },
  "options": [
    "Pro",
    "Team",
    "Free"
  ]
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "plan",
  "elements": {
    "plan": {
      "type": "FilterSelect",
      "props": {
        "label": "Plan",
        "column": "plan",
        "filters": {
          "$state": "/filters"
        },
        "options": [
          "Pro",
          "Team",
          "Free"
        ]
      }
    }
  }
}
```
