---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/page": minor
---

A chart is now read to a screen reader as a sentence and a table, and a grid that scrolls sideways says how many columns lie out of view.

- **Changed: a chart's accessible name** is its title and a generated sentence ("Bar chart of Revenue by Region. 6 categories. Highest: West, 12,400. Lowest: North, 3,100.") with the formatted values and the words shown, never the codes. ECharts' own text is switched off, for it replaced the name with raw codes and the first ten points. `GeoMap` is named the same way and `NodeGraph` and its graph no longer let ECharts overwrite their name. A host or test that matched ECharts' text ("This is a chart", "representing …") must match the new name.
- **New: a visually hidden data table** beside each chart: a caption, column headings, a heading for each row and formatted cells, at most 50 rows and 12 series, with a last row saying how many more. A chart that can be chosen from (`select`, or an action on a point) makes each row heading a button that does what a click on its bar does, so a bar can be chosen from the keyboard; the table appears over the chart while focus is inside it. `.sf-chart` is now positioned (`position: relative`).
- **New: the grid's more-columns cue.** While columns lie out of view, the footer has "3 more columns" and "2 earlier columns" buttons (named "Show 3 more columns") that scroll a page of columns in, and a grid with `footer: false` gets a slim row of its own. **`moreColumns`** (React) turns it off. **Home** in a grid with a pinned column goes to the first column that scrolls, not the pinned one.
- **Locale keys, for a host that calls `setLabels`:** added `chart.table.*`, `chart.reading.*`, `map.reading`, `grid.showMore`, `grid.showMoreOne`, `grid.showEarlier`, `grid.showEarlierOne`, `grid.moreWord` and `grid.earlierWord`.
