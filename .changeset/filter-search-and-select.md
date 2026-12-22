---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/document": minor
"@surfaces-ui/data": minor
---

A page can now put a search box or a choice of values on one column, for the few filters its readers use, where before the only filter controls were `FilterBar` (any filter on any column) and `DateRangePicker` (a date).

- **`FilterSearch` and `FilterSelect`.** `FilterSearch` is a labelled search box for one text column; what is typed becomes a `contains` filter. `FilterSelect` is a select, or with `display: "segmented"` a bar, of one column's values; a choice becomes an `eq` filter (`in` with `multiple`), and "All" clears it. Both write into the page's shared `filters` list and keep every other filter in it, so a chart, metric or grid given the same `filters` path follows them, together with a `FilterBar` or `DateRangePicker`. `FilterSelect` takes its `options` as text or `{ label, value }`, or reads the column's distinct values from the database with `sourceId` and `sql`, and `value` also writes the choice to a path of its own. They are in the catalog too, and the agent prompt says when to use which.
- **`FilterBar` follows the order of `columns`.** The bar offers the columns in the order you list them, and opens on the first. Before, it offered them in the query's order. A column the query does not have is left out.
- **`FilterBar`'s value box shows its hint.** The placeholder in the value input is no longer cut off.
- **A check across props in a catalog.** A catalog entry can now carry `refine`, which refuses a component whose props are each fine but wrong together, with a sentence that says how to correct it. `FilterSelect` uses it to ask for `filters` or `value`, and for options or a query, and `DataGrid` and `RowList` to ask for `rowKey` beside `select`.
- **`@surfaces-ui/data`.** `textOfFilters` and `withTextFilter` read and replace the search on one column in a filter list.
