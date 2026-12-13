---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
---

Add `Calendar` and `DateField`, a month of days drawn with the theme, and use them in place of the browser's date box: `DateRangePicker` now offers fixed days as "Custom", pressed on the calendar or typed, and `FilterBar`'s date value is a `DateField`. `TreeTable` scrolls past `height` and draws only the rows in view (`height`, `rowHeight`). `GeoMap` takes shapes that are already drawn flat (`projected`) and a `map` a host offers by name through `MapShapesProvider`. `SmallMultiples` draws `scatter` as well as `line`, `bar` and `area`. All five send `onContext` notes, and `SmallMultiples`, `GeoMap`, `DateRangePicker`, `ExportButton` and `TreeTable` are in the analytics catalog, so an agent can draw them.

A `DateRangePicker` no longer has the two date boxes it had: code that looked for them by their type finds text fields labelled From and To under "Custom".
