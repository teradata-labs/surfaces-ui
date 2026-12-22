# `packages/components/src/rows`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `RowList` | Anything drawn once per row of a query: a feed, a list of cards, rows with their own buttons. The engine sorts, filters and pages; a person asks for more, up to `ROW_LIST_MAX` (200) | `sourceId`, `sql`, `label`, `renderRow(row, index)`, `filters`, `sorts`, `pageSize`, `rowKey`, `selectedKey` + `onSelect(key, row)`, `layout` (`list` or `grid`), `onContext` (helper: `plainValue`), `emptyMessage`, `errorMessage` |

## Rules

- **A pressable row is one real button, never a button around the row.** With `onSelect` and a `rowKey`, each `li` holds a `.sf-rowlist-press` button that covers the row (`inset: 0`) and comes first in the tab order, then the row's content, which is `pointer-events: none` except for its own controls (links, buttons, inputs), so they still work and nothing interactive is nested. The press button is named by the row's content (`aria-labelledby`) and carries `aria-pressed`; Enter and Space are the browser's. The chosen row (`data-selected`) is a faint tint and an accent edge at its start drawn over the content by `::after` (so a card's own fill does not hide it), and a `Highlight` border under forced colours; the focus ring is on the `li` (`:has(> button:focus-visible)`), since the card would hide the button's own.
- **Only the key is chosen.** `selectedKey` is the `rowKey` value as text (compared as text, so a number column works) and `onSelect` is given that key, or null when the chosen row is pressed again, with the row for the host to use. Left out, `selectedKey` lets the list keep its own choice. Without a `rowKey` rows are not pressable. In a surface the row never goes to the data model: the `select` prop of the catalog entry writes the key (see `packages/spec`).

