---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
---

`DataGrid` now suits a report, and it draws every existing grid a little differently: columns share the width, a short result is a short grid, and a cut value can be read in full.

- **New in the catalog and the component: `formats`, `pageSize` and `footer`.** `formats` writes a column's values as money, a percent, a date and so on, by column name (`{ "revenue": "currency", "joined": "date" }`; an object adds a currency code and decimals). `pageSize` sets the rows per page and pages the table. `footer: false` hides the line under the rows (count, refresh); a paged table keeps its Previous and Next. Together with `columns.labels` for headings, a grid reads as a report table.
- **Changes to how existing grids look.** Nothing in a document has to change, but a page with grids will look different:
  - A grid fills the width it is given, and the columns share what is spare.
  - A column's default width now follows what it holds (see the changeset on column widths), instead of a fixed width for its type. A width you set with `columns.widths` is kept.
  - A grid with few rows is only as tall as its rows. Its `height` is now the most it takes, not the height it always has.
  - When the columns are wider than the grid (a phone), the text columns that are prose shrink towards their headings and cut their values with an ellipsis before the grid scrolls, so the numbers stay in view; a number never goes below its own digits, and a pinned column and a width you set are never shrunk.
  - When more columns lie to one side, the edge shows a cue that the grid scrolls sideways.
  - A value or a heading that is cut short shows its full text as a tooltip.
  - The footer is quieter (see the changeset on it): no query time unless `timing` is given.
