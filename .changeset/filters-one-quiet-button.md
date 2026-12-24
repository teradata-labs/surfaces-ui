---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/document": patch
---

A filter bar no longer sits on a page as an empty form, and a component that waits for a choice says which one.

- **Changed: `FilterBar` (and `QueryFilters`) is one quiet "Filter" button until a filter is set.** The builder (column, comparison, value) opens in a popover from the button, in the top layer; Escape closes it and focus goes back to the button, and adding a filter closes it. Active filters are removable chips in words ("Country is USA") with "Clear all" while there are any. Filters written by `FilterSelect` or a chart's `select` are chips too. `onClear` on `FilterBar` is told once, for a host that holds fixed and relative filters in one list.
- **Fixed: adding a filter works inside a sandboxed frame** (an MCP app page, an artifact): it is a press or Enter, not the browser's form submission, which such a frame refuses.
- **Changed: a table, chart or number waiting for a choice names it** where the control being waited on has a label: "Choose supplier first", in place of "Make a choice above to see this." The component's own `emptyMessage` still wins.
- **Changed: the agent prompt** says a page for a reader uses `FilterSelect`, `FilterSearch` and `DateRangePicker` beside or under the headline figures, and `FilterBar` only for open-ended exploring.
