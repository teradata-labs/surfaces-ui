---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": patch
---

Charts read well without the page's author setting anything.

- **Flows: colour carries one thing.** A node the `values` map lists keeps its colour and the ribbons that reach it take it (the later end when both are mapped); every other node and ribbon is a quiet neutral, so a status is never given a hue that means something else. Nodes are ordered largest first in each column, the smallest of a long column are gathered into one "Other", and a label that would touch another is left out (it stays in the tooltip and table).
- **Heat maps** name months and dates as other charts do ("Jan" with the year under the first label and each January), never tilted, keep calendar order for month names and numbers, and print the bare number in each cell (compact where only that fits) with the unit once, in the legend.
- **Marking what is past a line.** `emphasize` now works for grouped and split bars, for several measures and for stacked bars (by their total). A bar has the part past the line in the line's tone and the rest in its own colour, its value label is written in that tone and bold, and a key beneath says "Above Target (800): 5 of 12 bars." The default `tone` is now `danger`.
- **Series colours.** Series nobody coloured no longer take the theme's red, which reads as an alert next to a limit line or a status colour. Of two periods compared (two years, or one named like a previous period) the earlier is grey and drawn first.
- **Axes and legends.** Value axis numbers are written in full (1,200) until the largest reaches 10,000, as the bars' labels are. A legend along the top or bottom wraps onto a second row, with room made for it, instead of paging. Bars are no thicker than 32px (22px across), so a few bars in a wide card are not a wall of ink.
