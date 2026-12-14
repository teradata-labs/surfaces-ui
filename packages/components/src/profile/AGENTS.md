# `packages/components/src/profile`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `DataProfile` | What is in every column of a query's result before anyone charts it: how full, how varied, its range, its quartiles, and its distribution (bins for numbers, buckets for times, the most common values for text) | `sourceId`, `sql`, `filters`, `columns`, `bins`, `top`, `maxColumns`, `notBefore`, `label`, `onPickValue`, `emptyMessage`, `errorMessage` (helpers: `profileKind`, `summaryQuery`, `distributionQuery`, `profileBinWidth`, `timeGrainFor`) |
| `BoxPlot` | The spread of a number, a box for each group on one scale, with the five numbers in the same table | `sourceId`, `sql`, `column`, `groupBy`, `filters`, `maxGroups`, `label` (helper: `boxPosition`) |
| `CorrelationMatrix` | How the number columns move together: Pearson's r for every pair | `sourceId`, `sql`, `columns`, `sampleRows`, `maxColumns`, `onPickPair` (helpers: `correlation`, `correlationStrength`) |
| `TableCompare` | What changed between two sets of rows matched on their keys: added, removed, and each changed value before and after | `sourceId`, `before`, `after`, `keys`, `columns`, `limit`, `showSame` (helper: `compareRows`) |
| `DataFreshness` | When data was last updated, whether that is on time, and who answers for it; plain props, no backend | `updatedAt`, `expectedEvery`, `owners`, `source`, `variant` (helpers: `freshnessState`, `agoText`, `spanMs`) |

## Rules

- **The engine does the profiling.** `DataProfile` asks for one row of aggregates over the whole result (`summaryQuery`), then one small grouped query per column for its distribution (`distributionQuery`), a few at a time. It never reads rows to count them. A column whose distribution fails says so in its own row; the rest still draw.
- **A source that withholds values still profiles.** Counts and bins are aggregates; where a backend refuses the most common values of a text column, that row shows the refusal and no values.
- **Histogram bars start at zero and share no decoration**; each is read aloud as its range and count, and the whole as one sentence (`role="img"`). A bar's tooltip (range, rows, share) follows the pointer across the bars, worked out from where it is so an empty bin has one too, and the quartile band has its own; the histogram takes focus and Left, Right, Home and End step through the bars with the same tooltip, said through a polite live region (the tooltip itself is `aria-hidden`, since an image's parts are not read). The filled meter has the library `Tooltip` with the counts behind its share. Native `title` is not used: it never shows on touch or by keyboard. The quartile line above the bars is the box of a box plot with no whiskers drawn beyond the range.
- `ObjectDetail` shows a catalog table's stored statistics from `Discovery`; `DataProfile` works on any SQL through `DataSource` and needs no discovery backend.
- **`BoxPlot` asks the engine for the five numbers** (min, quartiles, max, grouped); its drawing is `aria-hidden` because the same row gives the numbers.
- **`CorrelationMatrix` reads a random sample** the engine picks (`ViewQuery.sample`, as an unaggregated chart does) and works r out in the page, since no aggregate gives it. It always says how many rows it read. The tint grows with strength; the sign is in the number.
- **`TableCompare` reads a bounded page of each side** in key order (`limit`, 500) and matches them in the page, and says so when a side had more. It is for a change someone reviews, not for diffing two large tables; that needs a join in SQL, which this does not write.
