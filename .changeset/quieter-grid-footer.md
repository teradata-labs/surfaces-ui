---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
---

`DataGrid`'s footer is quieter: it no longer says how long the query took, "As of … Run again" is one small refresh button, and a paged grid shows the rows it is on.

- **Changed: no query time unless asked.** The footer used to end with "16 ms" and the state of the query. Give `timing` to bring it back (for a tool whose reader ran the query). `onInfo` still carries it, as `DataGridInfo.elapsedMs` (new, in milliseconds), and so do traces.
- **Changed: "As of 8:24 AM  Run again" is one icon button** with a short muted time beside it. Its name is "Refresh. Rows as of 8:24 AM" ("Refreshing. …" while it runs), and a tooltip, which shows on keyboard focus too, says "As of 8:24 AM · Refresh". Pressing it keeps focus on it. A test that looked for the text "Run again" must look for the button by that name.
- **Changed: `mode: "pages"` shows "1–10 of 200"** where it showed "Page 1 of 20", read out once.
- **Locale keys, for a host that calls `setLabels`:** removed `grid.asOf`, `grid.runAgain` and `grid.page`; added `grid.refresh`, `grid.refreshing`, `grid.refreshTip` and `grid.range`. A label you set for a removed key is no longer used.
