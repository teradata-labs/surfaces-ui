# `packages/components/src/lineage`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `ColumnLineage` | Column-level lineage you already hold: tables left to right as cards of their columns, a line from each column to every column made from it; choosing a column lights what it is made from and what it feeds, says so in a sentence and lists the links in a table; pans and zooms. Display only | `tables`, `edges` (`how`, `expression`), `selected`, `onSelect`, `direction`, `show`, `truncated`, `onOpenTable`, `onContext` (helpers: `layoutLineage`, `lineageReading`, `lineageSpec`) |
| `LineageProvider` / `useLineage` | Giving `ColumnLineageView` its backend (`Lineage`, `@surfaces-ui/data`) | `lineage` |
| `ColumnLineageView` | The same read from the backend: one column's lineage, or every column of a table's, as far as `depth` | `sourceId`, `table`, `column`, `direction`, `depth`, `lineage` |

## Rules

- **The lineage is the backend's.** Nothing here parses SQL, guesses an edge or reads a row. `ColumnLineage` draws the tables and edges it is given; `ColumnLineageView` asks `Lineage.getColumnLineage` and draws the answer. The walk from a chosen column (`traceColumns`, `@surfaces-ui/data`) only follows edges already there. An edge that names a table or column the lineage does not hold is refused with a sentence (`lineageProblems`), never drawn half.
- **Upstream and downstream are walked apart.** A chosen column lights what it is made from and what is made from it, never a sibling (another column made from the same input). Lighting the whole connected piece would answer neither "where does this come from" nor "what breaks if it changes".
- **How a column is made is never colour alone.** A copied column has a solid line, a computed or summarised one a dashed line, and one that only chose the rows (`condition`: a filter, a join key, a group) a dotted one; the key beneath says so, the sentence says it in words (`lineageReading`), and the table has a "How" column. What is off the chosen path goes to the muted colour and its table to a dashed border, at full opacity: fading the words failed contrast.
- **A column is pressed, so it never gets too small to press.** The zoom has a floor (`ZOOM_FLOOR`: a row is never under 24px), where the pipeline graph can shrink to a fifth. A lineage too wide for its box at that zoom starts at its left edge (`fitView` does this for any diagram whose smallest zoom does not fit) and is panned; on a phone that is the usual case. Do not lower the floor to make it fit.
- **Only linked columns are drawn.** A column with no edge has no line; it is counted under its table ("3 columns with no link here"). With `show="path"` and a column chosen, only that column's lineage is drawn. This is what keeps a wide table from filling the plane; there is no windowing here, so a backend should answer with the slice it was asked for (`sliceColumnLineage`), not a whole warehouse.
- The geometry of the plane (`TABLE_WIDTH`, `ROW_HEIGHT` and the rest) is in the component, as the pipeline graph's is: lines are drawn to rows by arithmetic, so jsdom can test them. Everything else is tokens in `styles.css` (`.sf-col-lineage-*`; `.sf-lineage` is `ModelLineage`'s, in `src/explore`).
- A column button's name starts with the column's name and type; how many columns it is made from and feeds is added in a `sf-visually-hidden` span. Up and down move between columns; the canvas keeps its own keys.
- The links table's rows become blocks under 34rem of its container, so its roles are written on its elements.
- **What reads from a backend is in `ColumnLineageView.tsx`** (`LineageProvider`, `useLineage`, `useOptionalLineage`, `ColumnLineageView`), apart from `ColumnLineage.tsx`, which takes plain props. The plain page script (`packages/page`) swaps that one file for a stand-in, since a plain page cannot be given a backend; keep anything that needs one out of `ColumnLineage.tsx`.
