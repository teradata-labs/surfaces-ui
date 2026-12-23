---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/page": minor
---

A bar chart now prints each bar's value, so a reader gets the numbers without hovering.

- **Changed, for every existing bar chart with one measure:** when there are at most 16 bars and every label fits, each bar carries its value past its end. It is all or none, never a few. The value axis then loses its numbers and gridlines (they would say the same thing twice), the scale's end moves to leave room for the longest label, and a chart that has `references` keeps its axis so a line can be read against it. A host that depends on the old look sets `valueLabels: "none"`; `"all"` lets up to 40 bars carry one. A chart with a negative value prints no labels.
- **New: stacked bars** get a total past each stack, and each part's number inside it where the part is thick enough and a text colour reads on its fill at 4.5:1 (checked for every preset, in light and dark, every series slot, named hue and ramp step).
- **New: `unit`** ("days") adds words after every value the chart writes: its labels, tooltips and reading ("16.9 days").
- **New: grouped bars** (two or three series side by side) print a value on each bar when every label fits between its bar's centre and the next bar's, for up to 24 bars (40 with `all`); all or none, as for one measure.
- Lines, areas, more than three grouped series, compound charts and charts with an expected range are not labelled. The Chart's `valueLabels` and `unit` props are in the catalog, the React component and `buildChartOption` (which labels bars only when given `marks`, so a caller of the option alone sees what it always did).
