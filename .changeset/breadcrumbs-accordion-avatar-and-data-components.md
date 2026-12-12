---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
---

New components: `Breadcrumbs` (with a menu to switch to a sibling level), `Accordion`, `Avatar` and `AvatarGroup`; `DataProfile` (every column's fill, distinct values, range and distribution), `BoxPlot`, `CorrelationMatrix`, `TableCompare` (what changed between two sets of rows) and `DataFreshness`; `QueryHistory` and `QueryParameters` (`findParameters`, `bindParameters`).

`DataGrid` pins columns (`columns.pinned`, and "Pin column" in the header menu), marks cells or rows by rule (`rules`) and draws bars behind numbers (`bars`), and opens a cell's whole value or a row to read (double click, Space, or the cell menu; `detail={false}` turns it off). `Chart` draws reference lines (`references`) and `Metric` compares its number with another set of rows (`compare`). The catalog's `DataGrid`, `QueryResult`, `Chart` and `Metric` take the same props.
