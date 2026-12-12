# TreeTable

`import { TreeTable } from "@surfaces-ui/components";`

Rows that hold other rows, to any depth: a chart of accounts, an organisation, a bill of materials. A tree grid: Right opens a row or steps into it, Left closes it or steps out to its parent, Up and Down move between rows. A row whose children the host has not fetched asks for them when opened. Past its `height` it scrolls under its headings and only the rows in view are in the page, so thousands of open rows cost what a screenful does. It sums and sorts nothing itself: a parent's totals are the host's to give.

## Props

| Prop | Type | Required | What it is |
|---|---|---|---|
| `label` | string | yes | The table's name for assistive technology. |
| `columns` | object[] | yes | The first column holds each row's name and is indented by its depth. |
| `rows` | object[] | yes | Each row: `id`, `cells` by column id, and `children` (rows) or `hasChildren` when they are not fetched yet. |
| `expanded` | string[] |  | The ids of the open rows, when the host holds them. |
| `defaultExpanded` | string[] |  | Open at first, when the table holds them. |
| `height` | number |  | The most room it takes, in pixels. Past that it scrolls under its headings and draws only the rows in view. Defaults to 480. |
| `rowHeight` | number |  | Each row's height in pixels. Defaults to 36. |

## Parts the host supplies

Props that take code. Each is optional unless marked; the component leaves out what it needs it for.

- `empty`: **When there are no rows.** Shown in place of the table.

## Callbacks

- `onExpandedChange`: Every change asked for, as the ids that would be open.
- `onLoadChildren`: A row with `hasChildren` was opened: fetch its rows and pass the row again with `children`.
- `onRowClick`: A row was chosen: Enter on it, or a press on its name.

## Example

```tsx
<TreeTable
  label="Chart of accounts"
  columns={[{"id":"name","label":"Account"},{"id":"actual","label":"Actual","align":"end"},{"id":"budget","label":"Budget","align":"end"}]}
  rows={[{"id":"revenue","cells":{"name":"Revenue","actual":"$1,240,000","budget":"$1,180,000"},"children":[{"id":"subscriptions","cells":{"name":"Subscriptions","actual":"$910,000","budget":"$880,000"},"children":[{"id":"team","cells":{"name":"Team plan","actual":"$540,000","budget":"$500,000"}},{"id":"enterprise","cells":{"name":"Enterprise plan","actual":"$370,000","budget":"$380,000"}}]},{"id":"services","cells":{"name":"Services","actual":"$330,000","budget":"$300,000"}}]},{"id":"costs","cells":{"name":"Costs","actual":"$760,000","budget":"$790,000"},"children":[{"id":"people","cells":{"name":"People","actual":"$520,000","budget":"$530,000"}},{"id":"hosting","cells":{"name":"Hosting","actual":"$240,000","budget":"$260,000"},"hasChildren":true}]},{"id":"products","cells":{"name":"Products (5,000)","actual":"$1,240,000","budget":"$1,180,000"},"hasChildren":true}]}
  defaultExpanded={["revenue"]}
  onExpandedChange={…}
  onLoadChildren={…}
  onRowClick={…}
/>
```
