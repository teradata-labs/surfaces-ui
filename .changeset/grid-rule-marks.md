---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/agent": minor
"@surfaces-ui/devtools": minor
"@surfaces-ui/mcp": minor
---

A `DataGrid` rule's marks now say what they mean in words, under the grid, and no longer move the digits they sit beside.

- **Changed: a mark sits at the start of its cell.** A dot, ring, diamond or square used to sit beside the value at its end; it is now at the start edge, and the cell leaves room for it in every row of a marked column, so numbers stay aligned at the end.
- **New: a legend under the grid.** A short list of each mark and what it means: the rule's `label`, or, for a rule with none, its test in words ("Late (%) above 0.6"). It is also the grid's description for a screen reader (`aria-describedby`); a mark's title and hidden text carry the same words. Give each rule a `label` and a threshold that separates rows.
- **Changed: a rule that marks every row draws no marks.** It tells a reader nothing, so the column is drawn with a plain emphasis (a neutral tint and heavier text), with no mark and no legend entry. The author, and the agent that drew the page, are told instead.
- **New: notes for the author.** A grid reports a note of kind `advice.grid` through `onContext` (like `advice.chart`) for a rule that marks every row, and for a `date` column that holds only the first of a month; `turnText` lists them under "Advice on what you drew", the devtools show them as information and the MCP app sends them to the model as context. Nothing is drawn for a reader, and a surface that is only read shows none.
- **Locale keys, for a host that calls `setLabels`:** removed `grid.tone.info`, `grid.tone.success`, `grid.tone.warning` and `grid.tone.danger`; added `grid.rule.gt`, `gte`, `lt`, `lte`, `eq`, `neq`, `between`, `contains`, `empty`, `notEmpty` and `grid.marks` ("What the marks mean"). A label you set for a removed key is no longer used.
