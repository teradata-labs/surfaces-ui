---
"@surfaces-ui/components": minor
"@surfaces-ui/data": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/agent": minor
---

A page's reader no longer sees a developer's notice or a database's error in place of a table, chart or number.

- **Changed: a component that depends on a choice nobody has made waits quietly.** A table, chart or number whose `filters` read a path nothing has written yet draws one plain line, its own `emptyMessage` or "Make a choice above to see this.", instead of "The filter on supplier_name has no value yet." The agent gets an `advice.filter` note saying which filter waits; filters that cannot be read are a plain line too, with the reason in `data-error`.
- **Changed: a query that fails reads plainly.** Pages drawn by `SurfaceView` show the author's `errorMessage`, else "This could not be shown right now.", where the database's text used to be. The text goes to the agent as an `advice.query` note and stays in `data-error`. A test or host that read the database's text from the page must read `data-error`.
- **Changed: one failure state for every data component** (`QueryFailure`, exported). A failed table, chart, number or pivot shows a plain sentence, a "Try again" button, and the engine's text under "What went wrong" (closed when the page gave an `errorMessage`, open when it did not), in the page's own type instead of red monospace. The other data components show the same without the button. A test that read the alert's whole text must read `.sf-failure-line` or `data-error`.
- **New: `onError(message)` on the data components** (`DataMessages`), told the engine's text once for each failure.
- **New: `turnText` lists `advice.*` notes apart from what the person did**, under "Notes on what you drew".
- **New: a calculation written with aggregate calls works.** A chart measure `expression: "SUM(delay_days) / SUM(movements)"` with no `terms` was refused. It is now read as the same calculation with its terms named (`liftAggregateCalls` in `@surfaces-ui/data`).
