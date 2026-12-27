# `packages/components/src/grid`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `DataGrid` | Any tabular result, of any size; columns drag to reorder, resize, hide; keyboard cell navigation; column and cell menus | `sourceId`, `sql`, `filters`, `sorts`, `columns` (`order`, `hidden`, `widths`), `onColumnsChange`, `onCellFilter`, `onUseSql`, `formats`, `mode` (`scroll` or `pages`), `footer` (`false` for a small look at a few rows: no count, timing or Run again, the count still announced), `timeTravel`, `notBefore`, `onInfo` (includes `cancel`), `onRowClick` (helpers: `arrangeColumns`, `moveColumn`), `emptyMessage`, `errorMessage`, `columns.pinned`, `rules` and `bars` (`rules.ts`: `ruleMatches`, `cellRule`, `barShare`), `detail` |

## Rules

- A grid does not count rows when the answer is already known (a kept result, or a first block that is not full). Do not add a count call that runs on every load.
- Hidden columns in a grid are still fetched; hiding is a display choice. Column order, widths and hidden columns are plain data (`GridColumns`) so a host, a saved page or an agent can set them.
- **Pinned columns move with the scroll.** Cells are absolutely positioned, so `position: sticky` cannot hold one: a pinned column (`GridColumns.pinned`, also "Pin column" in the header menu) is drawn first, always rendered, and placed at its offset plus the scroll, with a fill of its own. Pinned columns that would take more than 60% of the width scroll like the rest, so a phone keeps room to read.
- **A rule's tone never rests on colour.** A marked cell gets a tint, a mark with a shape for its tone (dot, ring, diamond, square) and its `label` in words (tooltip and visually hidden text). A `row` rule tints every cell of the row and puts the mark on the cell it tests. Rules and bars are plain data and catalog props (`rules`, `bars`); a bar starts at zero unless `min` says otherwise.
- **A cell cuts long values short; the viewer shows them whole.** A double click, Space on the active cell, or the cell menu's "View value" and "View row" open a `Dialog`: text wrapped, JSON set out (`prettyJson`), a row as a list of its fields. `detail={false}` leaves it out.
- **`plain` draws rules alone** (`data-plain` on `.sf-grid`, which sets the `--sf-chrome-*` variables on the grid; a theme with `chrome: "rules"` sets the same for every grid in it, so never style `[data-plain]` directly: read a variable with the boxed value as its fallback): no outer edge or radius, no fill behind the header or footer, no striped rows, and no query time in the footer. The header keeps the page colour behind it, since rows scroll under it; the count and Show hidden columns stay, since a person needs them. For a page that sets its own tables out, as `plain` on `Metric` is; leave it out in a dashboard. A catalog prop too.
- The grid's text is in the theme's data face (`--sf-font-data`, the body font when unset), and its outer edge takes `--sf-chrome-edge`.
- `DataGrid` keeps a bounded cache of row blocks. Do not read "all rows" out of it; ask the backend (count, aggregate, export) instead.
- **A failed table grows to fit its failure.** While the query has failed the grid's `height` is a minimum (`data-failed` on `.sf-grid`), so a short table never cuts "Try again" or the reason off; it is its set height again once rows load. Its footer says nothing while failed: the failure in the body is the one announcement.
