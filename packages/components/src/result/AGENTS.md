# `packages/components/src/result`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `QueryResult` | A result with filters, table, chart and pivot views, CSV download, copy SQL, cancel, column formats, how long the answer took, the plan and "show SQL" | `sourceId`, `sql`, `timeTravel`, `notBefore`, `exportName`, `onError(message, info)`, `onLoaded({ rows, ms, failed })`, `emptyMessage`, `errorMessage` |

## Rules

- **"Answered in …" is the table's last load**, from when it began loading to its answer, as the page saw it: a sort, a filter or a later page is a load too. It is beside the tools and not in the `role="status"` span, so a screen reader is not told at every sort. `onLoaded` gives a host the same with the row count (the workbench keeps its history from it).
