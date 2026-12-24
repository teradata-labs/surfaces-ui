# TreeTable

Rows that hold other rows, with columns: accounts and their sub-accounts, a bill of materials, an organisation with its totals. Each row names its `parent`; a person opens and closes a row to see what it holds. Use it for values you already have, rolled up by you: it runs no query and adds nothing up. For rows of a query use DataGrid, or PivotTable for totals by group. Past its `height` it scrolls and draws only the rows in view. The event, if given, is sent with the row's `id` when a person chooses it.

## Props

- `label`: string | binding | call — What the table holds, for assistive technology.
- `columns`: array of { id: string, label: string, align?: "start" | "end" } — The first column holds each row's name and its indent.
- `rows`: array of { id: string, parent?: string, cells: object } — Every row, in the order it is drawn among its siblings.
- `expanded` (optional): array of string — The ids of the rows that start open.
- `checkboxes` (optional): boolean — Rows can be picked, several at once, from a check mark on each. Off by default.
- `selected` (optional): array of string — With `checkboxes`: the ids of the rows picked. What a person picks comes back as this prop in the component's controls.
- `height` (optional): integer, 160 to 1200
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }

## Events

Sent through the component's `action`; the event name is the one in the action.

- **open**: When a person chooses a row (a click on its name, or Enter on it). Adds `id` (the row's id).

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.TreeTable
  label="Costs by account"
  columns={[{ id: "name", label: "Account" }, { id: "actual", label: "Actual", align: "end" }]}
  rows={[{ id: "ops", cells: { name: "Operations", actual: "$420,000" } }, { id: "hosting", parent: "ops", cells: { name: "Hosting", actual: "$240,000" } }, { id: "support", parent: "ops", cells: { name: "Support", actual: "$180,000" } }]}
  expanded={["ops"]}
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "costs",
  "component": "TreeTable",
  "label": "Costs by account",
  "columns": [
    {
      "id": "name",
      "label": "Account"
    },
    {
      "id": "actual",
      "label": "Actual",
      "align": "end"
    }
  ],
  "rows": [
    {
      "id": "ops",
      "cells": {
        "name": "Operations",
        "actual": "$420,000"
      }
    },
    {
      "id": "hosting",
      "parent": "ops",
      "cells": {
        "name": "Hosting",
        "actual": "$240,000"
      }
    },
    {
      "id": "support",
      "parent": "ops",
      "cells": {
        "name": "Support",
        "actual": "$180,000"
      }
    }
  ],
  "expanded": [
    "ops"
  ]
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "costs",
  "elements": {
    "costs": {
      "type": "TreeTable",
      "props": {
        "label": "Costs by account",
        "columns": [
          {
            "id": "name",
            "label": "Account"
          },
          {
            "id": "actual",
            "label": "Actual",
            "align": "end"
          }
        ],
        "rows": [
          {
            "id": "ops",
            "cells": {
              "name": "Operations",
              "actual": "$420,000"
            }
          },
          {
            "id": "hosting",
            "parent": "ops",
            "cells": {
              "name": "Hosting",
              "actual": "$240,000"
            }
          },
          {
            "id": "support",
            "parent": "ops",
            "cells": {
              "name": "Support",
              "actual": "$180,000"
            }
          }
        ],
        "expanded": [
          "ops"
        ]
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-tree-table
  label="Costs by account"
  columns='[{"id":"name","label":"Account"},{"id":"actual","label":"Actual","align":"end"}]'
  rows='[{"id":"ops","cells":{"name":"Operations","actual":"$420,000"}},{"id":"hosting","parent":"ops","cells":{"name":"Hosting","actual":"$240,000"}},{"id":"support","parent":"ops","cells":{"name":"Support","actual":"$180,000"}}]'
  expanded='["ops"]'
></sf-tree-table>
```
