---
"@surfaces-ui/components": minor
"@surfaces-ui/data": minor
"@surfaces-ui/document": minor
"@surfaces-ui/agent": minor
"@surfaces-ui/page": minor
"@surfaces-ui/spec": minor
---

A page's reader no longer sees a developer's notice or a database's error in place of a table, chart or number, and a table no longer hides its last row under its edge.

- **Changed: a component that depends on a choice nobody has made waits quietly.** A table, chart or number whose `filters` read a path nothing has written yet (the part list before a supplier is chosen) draws one plain line, its own `emptyMessage` or "Make a choice above to see this.", instead of "The filter on supplier_name has no value yet." in a warning box. The agent gets an `advice.filter` note saying which filter waits; filters that cannot be read are a plain line too.
- **Changed: a query that fails reads plainly.** Pages drawn by `SurfaceView` show the author's `errorMessage`, else "This could not be shown right now.", where the database's text used to be. The text goes to the agent as an `advice.query` note and stays in `data-error`.
- **New: `onError(message)` on the data components** (`DataMessages`), told the engine's text once for each failure.
- **New: a calculation written with aggregate calls works.** A chart measure `expression: "SUM(delay_days) / SUM(movements)"` with no `terms` was refused ("A derived measure is worked out from aggregates, and this query has none"). It is now read as the same calculation with its terms named. `liftAggregateCalls` in `@surfaces-ui/data` does the reading; anything that is not arithmetic over `SUM`, `AVG`, `MIN`, `MAX`, `COUNT` or `MEDIAN` of one column is left as it was.
- **Fixed: a `DataGrid` with a `height` cut off its last row or two.** With every row loaded, a table whose `height` would hide no more than three rows is drawn whole; one that would hide more still scrolls.
- **New: a reply contract (`surfaces_expects`) may hold `if` / `then` / `else`**, at the top or in each entry of `allOf`: "approving a flight-critical change needs a tick". It was refused whole, and the page with it. A contract that still cannot be read is now left out (`dropped` on its issue; `withInstead` removes it) and the page is drawn, and the message names the keywords a contract takes; the agent prompt says so too.
- **New: `Message` takes `side` from data, and `you`.** `side` may be a path (a column of the row a template draws) and anything but "end" reads as "start", so one odd value is one turn on the default side, not an error notice for every turn. `you` names the person as their turns write the speaker, and those turns sit on the end side.
