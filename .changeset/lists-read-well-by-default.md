---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/runtime": minor
"@surfaces-ui/document": minor
---

A long list now reads well without being told how, and a detail panel with nothing in it no longer takes a third of the page.

- **Changed: a table that has to scroll sideways keeps its status columns in view** (badges, flags, columns with words for codes) after the first, pinned and sorted columns, and keeps the rest in the author's order. Before, number columns were moved ahead of text the author had put first, which pushed names, descriptions and the status behind the scroll.
- **New: a table fits before it scrolls or cuts text.** Cells give up a third of their padding, long text wraps to two lines, an identifier (a part number, an order code) is sized to its content and never cut, and a heading that does not fit on one line wraps to two. A table that fits as it is is drawn as it was.
- **New: a long table (25 rows or more) says what it holds** above the rows: "300 rows · $77.3M value at stake · sorted by Value at stake, highest first", and "12 of 300 rows" when filtered. The total is the database's sum of the sorted column, only for money and quantities. `summary: false` (the catalog's, and `DataGrid`'s `summary` prop) leaves the line out, and the footer then only announces the count.
- **Changed: money and numbers are written without decimals when the column is large.** A `currency` or `number` column with no `decimals` whose largest value is 1,000 or more shows whole units for every row; small amounts keep their cents. `sizedFormat` is exported.
- **Fixed: a time of day** (a database `TIME`, or text such as "09:12:00") is written as a time ("9:12 AM"), never as the microseconds it is stored in, in tables, chart axes and the viewer.
- **New: a region that holds nothing yet gives its room to its neighbours.** A card or column whose only visible content is text, while a table or list inside it waits on `visibleWhen` (a detail panel before a row is chosen), takes no column in a `Row` or `Grid`, and takes its place when it has something. `holdsNothing` in `@surfaces-ui/document` says which, and renderers receive `idle(id)`.
