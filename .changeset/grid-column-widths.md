---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
---

`DataGrid` now measures what each column holds and shares the width by it, so numbers and dates are snug, text gets the rest and a value is cut only when it truly cannot fit. Every existing grid is drawn with different column widths.

- **Changed: widths are measured, not guessed.** The grid draws the headings and the first values out of sight, in its own fonts, for an instant. A number, date, flag or badge column is as wide as its widest value or its heading and its sort arrow, and never takes spare room. A text column is given what its values need (up to 320 pixels). Spare room goes to the prose columns, in proportion; with none, to every text column; with only numbers, to the first column. A width you set with `columns.widths` or a person set by dragging is kept. Where nothing can be measured (a test without layout, a hidden container) the grid estimates from the characters as before.
- **Changed: a short code is never cut.** When the columns are wider than the grid, only prose (a text column whose values need 144 pixels or more) shrinks, towards its heading, and is cut with an ellipsis; numbers, dates, badges and short text such as an id or a region stay whole.
- **Changed: a table only a hair too wide does not scroll for it.** When the columns are no more than 4% wider than the grid once the prose has shrunk as far as it goes, short text columns give up the rest (an eighth of their width at most, never under their heading), a letter or two. Anything more is a scroll, with nothing cut.
- **Changed: a table that has to scroll sideways keeps its first column in view.** When even the narrowest columns do not fit, every column keeps its width, the grid scrolls and its first column stays at the start edge. `columns.pinned: []` turns that off; a `pinned` list you or a person gave wins.
- **New: `columns.wrap`**, a list of text columns that may take two lines instead of being cut. Rows are one line taller while a wrapping column has a value that needs two; wrapped cells end in an ellipsis after the second line and keep their whole text as a tooltip.
