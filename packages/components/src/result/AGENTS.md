# `packages/components/src/result`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `QueryResult` | A result with filters, table, chart and pivot views, CSV download, copy SQL, cancel, column formats, how long the answer took, the plan and "show SQL" | `sourceId`, `sql`, `views` (which tabs, in order: `grid`, `chart`, `pivot` by default; `report` for a `ReportBuilder` over the query and `sql` for the query itself are offered only when named), `timeTravel`, `notBefore`, `exportName`, `onError(message, info)`, `onLoaded({ rows, ms, failed })`, `emptyMessage`, `errorMessage` |
| `ExportButton` | Saving a query's whole result as CSV from beside any view (a grid, a chart, a page), with that view's filters, order and columns | `sourceId`, `sql`, `filters`, `sorts`, `columns`, `name`, `label`, `onExported` |

## Rules

- **"Answered in …" is the table's last load**, from when it began loading to its answer, as the page saw it: a sort, a filter or a later page is a load too. It is beside the tools and not in the `role="status"` span, so a screen reader is not told at every sort. `onLoaded` gives a host the same with the row count (the workbench keeps its history from it).
- **An export is the query, not the grid.** `ExportButton` (and `QueryResult`'s own download) stream the result from the backend with `exportCsv`; neither reads a grid's loaded rows. The backend's row limit is the only limit, and the status says when it was reached. A running export can be stopped, and stops when the button goes away.
