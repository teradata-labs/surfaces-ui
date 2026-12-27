---
"@surfaces-ui/components": minor
---

Every data component's failure has "Try again".

- **New: "Try again" on the rest of the data components.** A failed sparkline, bullet graph, small multiples, map, box plot, correlation, table comparison, cohort grid, metric tree or row list asks its query once more, as tables, charts, numbers and pivots already did. `useQueryState` and `useMeasure` return `retry()`.
- **Changed: a failed table's footer no longer says "Query failed".** The failure in the table's body says it once. The `grid.failed` label is gone.
