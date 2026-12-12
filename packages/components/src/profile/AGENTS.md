# `packages/components/src/profile`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `DataProfile` | What is in every column of a query's result before anyone charts it: how full, how varied, its range, its quartiles, and its distribution (bins for numbers, buckets for times, the most common values for text) | `sourceId`, `sql`, `filters`, `columns`, `bins`, `top`, `maxColumns`, `notBefore`, `label`, `onPickValue`, `emptyMessage`, `errorMessage` (helpers: `profileKind`, `summaryQuery`, `distributionQuery`, `niceBinWidth`, `timeGrainFor`) |
| `TableCompare` | Two results side by side as what changed between them: rows only in one, rows only in the other, and rows whose values differ, matched on a key | `sourceId`, `before`, `after`, `keys`, `columns`, `limit`, `label` (helper: `compareRows`) |

## Rules

- **The engine does the profiling.** `DataProfile` asks for one row of aggregates over the whole result (`summaryQuery`), then one small grouped query per column for its distribution (`distributionQuery`), a few at a time. It never reads rows to count them. A column whose distribution fails says so in its own row; the rest still draw.
- **A source that withholds values still profiles.** Counts and bins are aggregates; where a backend refuses the most common values of a text column, that row shows the refusal and no values.
- **Histogram bars start at zero and share no decoration**; each is read aloud as its range and count, and the whole as one sentence (`role="img"`). The quartile line above the bars is the box of a box plot with no whiskers drawn beyond the range.
- `ObjectDetail` shows a catalog table's stored statistics from `Discovery`; `DataProfile` works on any SQL through `DataSource` and needs no discovery backend.
- **`TableCompare` matches rows in the engine, never in the page**: it reads at most `limit` differing rows per kind, and counts the rest.
