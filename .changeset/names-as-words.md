---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/page": minor
---

Column names are shown as words wherever a reader meets them.

- **Changed: every DataGrid heading** is the author's `columns.labels` entry, else the column's name as words ("Customer name" for `customer_name`, "Ordered at" for `orderedAt`); the name stays in the heading's tooltip, menus, sorts, filters, `columns.order`, `hidden` and `pinned`. A host or test that finds a heading by the raw name must use the words, or set **`rawNames`** on the grid to keep the names as they are (`QueryResult`, `ObjectDetail`, the chat's artifact list, the MCP app's grid and the playground's seeds panel do).
- **Changed: the FilterBar** shows the column select, the chips and the remove buttons in words, and operators in words; the value it writes is unchanged. `labels` (React and catalog) names a column in the author's own words.
- **Changed: the note** about a filter on a column a view lacks reads "Not filtered by Month start: these rows have no such column."
- **New: `columnWords`** (exported from `@surfaces-ui/components`) is the one rule, and a chart's reading, its derived heading and its table's corner heading use it too.
- Locale keys, for a host that calls `setLabels`: added `filter.isOneOf`, `filter.isNoneOf`, `filter.isBetween`, `filter.isAtLeast`, `filter.isAtMost`, `filter.isOver`, `filter.isUnder` and `filter.notFilteredBy`.
