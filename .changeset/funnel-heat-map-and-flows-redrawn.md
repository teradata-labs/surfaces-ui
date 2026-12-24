---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/page": minor
---

Funnel, heat map and flow charts are redrawn so their numbers can be read.

- **Changed: a funnel is bars from zero**, one row per stage, in order, with the value, its share of the first stage, its share of the stage before and the drop ("1,240  50% of first" over "62% of previous · −38%"; the second stage's two shares are one number, so it says it once: "620" over "62% of first · −38%"). Where the chart is narrow it says less, down to "5,100  ↓59%". Stage order follows a `values` map, else largest first; **`sort` no longer applies to a funnel**. The table and the generated summary carry the shares and the biggest drop.
- **Changed: a heat map's legend** names both ends ("Less: 0", "More: 220"), cells print their number where they are big enough, in a colour that reads on that cell's fill at 4.5:1 (it appears at once, not faded in), the rows come in the column's natural order whichever order the engine returned them, and a place with no row is hatched, edged and dashed on a neutral ground (a dash where it fits) instead of being the faintest step of the ramp. A line beneath says how many cells have no data.
- **Changed: a flow chart's ribbons** take the colour of their source node at 0.45 opacity (0.3 left the largest source a pale wash). A node's colour is its `values` colour, else the next palette colour in the order of the columns and then the names, so it does not depend on the order the rows arrive in. Each node carries its value; the first column is named on the left, the last on the right, and the rest sit on a chip.
- Locale keys, for a host that calls `setLabels`: added `chart.funnel.*` and `chart.heat.*`.
