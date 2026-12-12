# `packages/components/src/result`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `QueryResult` | A result with filters, table, chart and pivot views, CSV download, copy SQL, cancel, column formats, the plan and "show SQL" | `sourceId`, `sql`, `timeTravel`, `notBefore`, `exportName`, `onError(message, info)`, `emptyMessage`, `errorMessage` |
| `ExportButton` | Saving a query's whole result as CSV from beside any view (a grid, a chart, a page), with that view's filters, order and columns | `sourceId`, `sql`, `filters`, `sorts`, `columns`, `name`, `label`, `onExported` |
- **An export is the query, not the grid.** `ExportButton` (and `QueryResult`'s own download) stream the result from the backend with `exportCsv`; neither reads a grid's loaded rows. The backend's row limit is the only limit, and the status says when it was reached. A running export can be stopped, and stops when the button goes away.
