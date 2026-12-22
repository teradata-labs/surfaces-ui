---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
---

A page can now let a person choose a row of a table or a list, and show something about it beside it, and `ChoicePicker` can show words that differ from the values it writes.

- **`select` on `DataGrid` and `RowList`.** Give `rowKey` (the column that names a row) and `select` (a path in the page's data), and a press on a row writes that row's key at the path, and a press on the chosen row clears it. The chosen row is shown as chosen, to a screen reader too. Only the key is written, never the row. A detail view reads the row with its own query filtered on the key, or shows itself with `visibleWhen`. A `select` without a `rowKey` is refused in the catalog, with a message that says to add it. If the row also opens (`action`), the choice is written first.
- **`ChoicePicker` options can be `{ label, value }`.** An option may be its text, as before, or an object whose `label` is shown and whose `value` is written. `Chips` already worked this way.
- **The agent prompt says how to build a form in steps with no agent.** One rule: keep `/step` in the data model, give each step `visibleWhen` on it, and move with a Button whose `setValue` changes `/step` and whose `requires` names the step's inputs.
