---
"@surfaces-ui/components": minor
---

A table's headings read as words.

- **Changed: `DataGrid` shows a column name as words by default.** `customer_name` is headed "Customer name", `orderedAt` "Ordered at", `customer_id` "Customer ID". Only the heading changes: sorting, filtering, exports and the heading's tooltip keep the column's own name, and a heading given in `columns.labels` is shown as given.
- **New: `rawNames` on `DataGrid`** keeps the names as they are, for a tool whose reader writes SQL. `QueryResult` and `ObjectDetail` use it, so the SQL workspace and the schema explorer are unchanged.
- A test or script that found a heading by its column name must use the words, or pass `rawNames`.
- **Changed: `columnWords` reads `id` as "ID"** however the name is written (`customer_id` is "Customer ID", where it was "Customer id").
