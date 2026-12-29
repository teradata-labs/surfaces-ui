---
"@surfaces-ui/components": patch
"@surfaces-ui/page": patch
"@surfaces-ui/tokens": patch
"@surfaces-ui/spec": patch
---

Five first-view defects found in a blind design round are fixed. A field whose label already says "(required)" no longer gets a second mark (`Form` fields, `TextField`, `Select`). A `NavBar` with one section draws a single bar with that section's pages in it. A button or badge placed straight in a site `Section` keeps its own width. A `PivotTable` row heading reads as words ("Engine program" for `engine_program`) unless it has a label. `<sf-badge>` in a page's own HTML stays on one line inside a flex row.

Three defaults change. Red is no longer among the first four chart colours of any named order (Classic, Ink, Berry, Aurora, Moss), so a second series beside a target does not read as a warning; a saved theme holding an older order moves to the new one when read. The catalog's `DataGrid` no longer shows the query time or "Run again" (`queryInfo={false}` on the component, which keeps them by default). A loose field (`TextField`, `Select` and the rest) is at most as wide as a form, 40em.

Two more fixes: a `FilterSelect` bar that is wider than its box becomes a select, and a grid column is wide enough for the heading it shows.
