---
"@surfaces-ui/components": minor
"@surfaces-ui/page": minor
---

Every data component's failure has "Try again".

- **New: "Try again" on the rest of the data components.** A failed sparkline, bullet graph, small multiples, map, box plot, correlation, table comparison, cohort grid, metric tree or row list asks its query once more, as tables, charts, numbers and pivots already did. `useQueryState` and `useMeasure` return `retry()`.
- **Changed: a failed table's footer no longer says "Query failed".** The failure in the table's body says it once. The `grid.failed` label is gone.
- **New: a switch that keeps a failure's reason from readers.** A database's error can name tables, columns or SQL. Wrap a page in `<FailureReasons>` (or pass `hideReason` to one `QueryFailure`, or `hideFailureReasons: true` to `mountPage`, `mountApp` and `mountDeck`) and a failed query shows its sentence and "Try again" with no "What went wrong" and no `data-error` in the page. `onError` is still told the text, so a host or an agent can act on it.
