# ColumnLineage

Column-level lineage you already hold: tables from left to right as cards of their columns, with a line from each column to every column made from it. A person chooses a column to light what it is made from and what it feeds; it says so in a sentence and lists the links in a table. Use it to answer where a number comes from, or what breaks if a column changes. You give the tables and the edges; never guess an edge, and say `how` only when you know it (`condition` is a column that chose the rows: a filter, a join key or a group, not in the values). Use ColumnLineageView instead when the lineage backend should be asked.

## Props

- `tables`: array of { id: string, name?: string, kind?: string, columns: array of object }
- `edges`: array of { fromTable: string, fromColumn: string, toTable: string, toColumn: string, how?: "copied" | "computed" | "aggregated" | "condition" | "unknown", expression?: string }
- `selected` (optional): { table: string, column: string } — The chosen column.
- `direction` (optional): "both" | "upstream" | "downstream" — Which way to follow the chosen column. Defaults to both.
- `show` (optional): "all" | "path" — path draws only the chosen column's lineage. Defaults to all, which dims the rest.
- `label` (optional): string — Names the diagram: Revenue lineage.
- `height` (optional): integer, 160 to 1200 — Largest height of the diagram in px. Defaults to 420.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }

## Events

Sent through the component's `action`; the event name is the one in the action.

- **select**: When a person chooses a column. Adds `table` (the table's id), `column` (the column).

## Example

The same component written four ways. Each draws the same surface.

As JSX, with `analyticsMarkup` from `@surfaces-ui/spec/react`:

```tsx
<Ui.ColumnLineage
  label="Revenue lineage"
  selected={{ table: "orders_clean", column: "revenue" }}
  tables={[{ id: "orders_raw", kind: "Source", columns: [{ name: "price", type: "DECIMAL" }, { name: "quantity", type: "INTEGER" }, { name: "status", type: "VARCHAR" }] }, { id: "orders_clean", kind: "Table", columns: [{ name: "revenue", type: "DECIMAL" }, { name: "status", type: "VARCHAR" }] }, { id: "daily_sales", kind: "View", columns: [{ name: "revenue", type: "DECIMAL" }, { name: "orders", type: "BIGINT" }] }]}
  edges={[{ fromTable: "orders_raw", fromColumn: "price", toTable: "orders_clean", toColumn: "revenue", how: "computed", expression: "price * quantity" }, { fromTable: "orders_raw", fromColumn: "quantity", toTable: "orders_clean", toColumn: "revenue", how: "computed", expression: "price * quantity" }, { fromTable: "orders_raw", fromColumn: "status", toTable: "orders_clean", toColumn: "status", how: "copied" }, { fromTable: "orders_clean", fromColumn: "revenue", toTable: "daily_sales", toColumn: "revenue", how: "aggregated", expression: "sum(revenue)" }, { fromTable: "orders_clean", fromColumn: "status", toTable: "daily_sales", toColumn: "revenue", how: "condition", expression: "status = 'paid'" }, { fromTable: "orders_clean", fromColumn: "status", toTable: "daily_sales", toColumn: "orders", how: "condition", expression: "status = 'paid'" }]}
/>
```

As an agent sends it (one component of an A2UI `updateComponents` message):

```json
{
  "id": "revenue-lineage",
  "component": "ColumnLineage",
  "label": "Revenue lineage",
  "selected": {
    "table": "orders_clean",
    "column": "revenue"
  },
  "tables": [
    {
      "id": "orders_raw",
      "kind": "Source",
      "columns": [
        {
          "name": "price",
          "type": "DECIMAL"
        },
        {
          "name": "quantity",
          "type": "INTEGER"
        },
        {
          "name": "status",
          "type": "VARCHAR"
        }
      ]
    },
    {
      "id": "orders_clean",
      "kind": "Table",
      "columns": [
        {
          "name": "revenue",
          "type": "DECIMAL"
        },
        {
          "name": "status",
          "type": "VARCHAR"
        }
      ]
    },
    {
      "id": "daily_sales",
      "kind": "View",
      "columns": [
        {
          "name": "revenue",
          "type": "DECIMAL"
        },
        {
          "name": "orders",
          "type": "BIGINT"
        }
      ]
    }
  ],
  "edges": [
    {
      "fromTable": "orders_raw",
      "fromColumn": "price",
      "toTable": "orders_clean",
      "toColumn": "revenue",
      "how": "computed",
      "expression": "price * quantity"
    },
    {
      "fromTable": "orders_raw",
      "fromColumn": "quantity",
      "toTable": "orders_clean",
      "toColumn": "revenue",
      "how": "computed",
      "expression": "price * quantity"
    },
    {
      "fromTable": "orders_raw",
      "fromColumn": "status",
      "toTable": "orders_clean",
      "toColumn": "status",
      "how": "copied"
    },
    {
      "fromTable": "orders_clean",
      "fromColumn": "revenue",
      "toTable": "daily_sales",
      "toColumn": "revenue",
      "how": "aggregated",
      "expression": "sum(revenue)"
    },
    {
      "fromTable": "orders_clean",
      "fromColumn": "status",
      "toTable": "daily_sales",
      "toColumn": "revenue",
      "how": "condition",
      "expression": "status = 'paid'"
    },
    {
      "fromTable": "orders_clean",
      "fromColumn": "status",
      "toTable": "daily_sales",
      "toColumn": "orders",
      "how": "condition",
      "expression": "status = 'paid'"
    }
  ]
}
```

As a json-render spec, which `fromJsonRender` converts:

```json
{
  "root": "revenue-lineage",
  "elements": {
    "revenue-lineage": {
      "type": "ColumnLineage",
      "props": {
        "label": "Revenue lineage",
        "selected": {
          "table": "orders_clean",
          "column": "revenue"
        },
        "tables": [
          {
            "id": "orders_raw",
            "kind": "Source",
            "columns": [
              {
                "name": "price",
                "type": "DECIMAL"
              },
              {
                "name": "quantity",
                "type": "INTEGER"
              },
              {
                "name": "status",
                "type": "VARCHAR"
              }
            ]
          },
          {
            "id": "orders_clean",
            "kind": "Table",
            "columns": [
              {
                "name": "revenue",
                "type": "DECIMAL"
              },
              {
                "name": "status",
                "type": "VARCHAR"
              }
            ]
          },
          {
            "id": "daily_sales",
            "kind": "View",
            "columns": [
              {
                "name": "revenue",
                "type": "DECIMAL"
              },
              {
                "name": "orders",
                "type": "BIGINT"
              }
            ]
          }
        ],
        "edges": [
          {
            "fromTable": "orders_raw",
            "fromColumn": "price",
            "toTable": "orders_clean",
            "toColumn": "revenue",
            "how": "computed",
            "expression": "price * quantity"
          },
          {
            "fromTable": "orders_raw",
            "fromColumn": "quantity",
            "toTable": "orders_clean",
            "toColumn": "revenue",
            "how": "computed",
            "expression": "price * quantity"
          },
          {
            "fromTable": "orders_raw",
            "fromColumn": "status",
            "toTable": "orders_clean",
            "toColumn": "status",
            "how": "copied"
          },
          {
            "fromTable": "orders_clean",
            "fromColumn": "revenue",
            "toTable": "daily_sales",
            "toColumn": "revenue",
            "how": "aggregated",
            "expression": "sum(revenue)"
          },
          {
            "fromTable": "orders_clean",
            "fromColumn": "status",
            "toTable": "daily_sales",
            "toColumn": "revenue",
            "how": "condition",
            "expression": "status = 'paid'"
          },
          {
            "fromTable": "orders_clean",
            "fromColumn": "status",
            "toTable": "daily_sales",
            "toColumn": "orders",
            "how": "condition",
            "expression": "status = 'paid'"
          }
        ]
      }
    }
  }
}
```

As an element in a plain HTML page, drawn by `surfaces.defineElements` from `@surfaces-ui/page`:

```html
<sf-column-lineage
  label="Revenue lineage"
  selected='{"table":"orders_clean","column":"revenue"}'
  tables='[{"id":"orders_raw","kind":"Source","columns":[{"name":"price","type":"DECIMAL"},{"name":"quantity","type":"INTEGER"},{"name":"status","type":"VARCHAR"}]},{"id":"orders_clean","kind":"Table","columns":[{"name":"revenue","type":"DECIMAL"},{"name":"status","type":"VARCHAR"}]},{"id":"daily_sales","kind":"View","columns":[{"name":"revenue","type":"DECIMAL"},{"name":"orders","type":"BIGINT"}]}]'
  edges='[{"fromTable":"orders_raw","fromColumn":"price","toTable":"orders_clean","toColumn":"revenue","how":"computed","expression":"price * quantity"},{"fromTable":"orders_raw","fromColumn":"quantity","toTable":"orders_clean","toColumn":"revenue","how":"computed","expression":"price * quantity"},{"fromTable":"orders_raw","fromColumn":"status","toTable":"orders_clean","toColumn":"status","how":"copied"},{"fromTable":"orders_clean","fromColumn":"revenue","toTable":"daily_sales","toColumn":"revenue","how":"aggregated","expression":"sum(revenue)"},{"fromTable":"orders_clean","fromColumn":"status","toTable":"daily_sales","toColumn":"revenue","how":"condition","expression":"status = &#39;paid&#39;"},{"fromTable":"orders_clean","fromColumn":"status","toTable":"daily_sales","toColumn":"orders","how":"condition","expression":"status = &#39;paid&#39;"}]'
></sf-column-lineage>
```
