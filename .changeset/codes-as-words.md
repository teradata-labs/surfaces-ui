---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/document": minor
---

Codes in the data (`IN_PROGRESS`) can be shown as words ("In progress") in a chart, a grid and a filter, with one switch each.

- **New: `words: true` on `Chart` and `FilterSelect`**, and `"words"` (or `{ "format": "text", "words": true }`, also on `badge`) in a `DataGrid` `formats` entry. The words are for display only: a filter, sort, export, click or copy keeps the code, and a `values` label always wins.
- **What counts as a code:** letters with `_` or `-` between, each part all capitals or all lower case (`IN_PROGRESS`, `in_progress`, `high-priority`). It is written in sentence case, and a short list of acronyms keeps its capitals (`LTE_ADVANCED` is "LTE advanced", `EU_WEST` "EU west"). Anything else is left as it is: text with spaces, mixed case ("iPhone"), and every id with a digit in it (`CELL_R1_001`, `SKU-4411`, `5G`), so an id is never reworded. For a small known set, a `values` map says it exactly.
- **Changed: the agent prompt** has a Rules line for it.
