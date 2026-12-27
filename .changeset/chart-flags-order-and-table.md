---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/page": minor
---

Four chart props, each in the catalog, and one CSS variable.

- **`flag` on a reference line** (`references: [{ value: 900, label: "Target", flag: "above" }]`, or `"below"` for a floor): the bars or points past the line take the theme's danger colour, the legend names that colour, and a note under the chart lists them in words. With several series only the last one's marks are coloured.
- **`orderBy`**: a column that gives the categories their order (a process's stages, sizes small to large). The engine sorts on it.
- **`table`**: offers the chart's numbers as a table folded under it ("Show as table"), up to 200 rows.
- **`valueLabels: "none"`**: leaves off the amounts a few bars otherwise carry.
- **`--sf-chart-font-size`** (px or rem), set on or above a chart, sizes its axis labels, legend and amounts.
