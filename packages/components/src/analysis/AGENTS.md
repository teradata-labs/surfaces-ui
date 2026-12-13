# `packages/components/src/analysis`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `CohortGrid` | How groups that began at different times hold up over the periods after: retention by signup month, the triangle | `sourceId`, `sql`, `cohort`, `cohortGrain`, `period`, `column`, `aggregate`, `show` (`share`, `value`), `periodLabel`, `maxCohorts`, `maxPeriods`, `filters`, `onCellClick`, `onContext` (helpers: `cohortRows`, `cohortShare`, `cohortAverage`) |
| `MetricTree` | A headline number broken into the numbers that drive it, each with how far it moved | `sourceId`, `sql`, `root` (`label`, `column`, `aggregate`, `filters`, `format`, `better`, `note`, `children`), `filters`, `compare` (`filters`, `label`), `additive`, `openDepth`, `onNodeClick`, `onContext` (helpers: `placeNodes`, `treeQueries`) |

The expected range behind a time series (a forecast's interval, with the points outside it ringed) is `Chart`'s `band`; see [`src/chart`](../chart/AGENTS.md).

## Rules

- **The query brings the period, the engine counts.** `CohortGrid` asks one grouped question (`cohort`, `period`, one aggregate) and lays the answer out. It does not work out how many months lie between two dates: no `ViewQuery` says that in every dialect, so `period` is a column of whole numbers the base SQL already holds (0 for the period a group began in). `cohort` may be a date bucketed by `cohortGrain`.
- **A share is of the group's own start.** Each cell is its value over the group's period 0; a group with no period 0 shows its values with no share. The foot row is every group that reached a period taken together (their values over their starts), not the mean of the row's percentages, which would count a group of ten the same as one of ten thousand.
- **The latest groups are kept.** The query asks latest first so a row limit drops the oldest, and the grid draws oldest first. `maxCohorts` and `maxPeriods` cut what is drawn, and the grid says when either did.
- **The tint backs the number, never replaces it.** Every cell holds its share or value as text and in its `title`; the tint stops at 40% of the series colour so the text colour reads on it in light and dark.
- **A metric tree is as few queries as its nodes allow.** Nodes that read the same rows (the same `filters`) share one query, each an aggregate of its own (`treeQueries`); a node with `filters` of its own is one more. The comparison is the same again over `compare.filters`, and a comparison that fails leaves the numbers standing, as `Metric` does. The change line is `Metric`'s (`MetricChange`), so both say it the same way.
- **`additive` is a claim the page makes.** Only where the numbers under a node are parts that add up to it does a share of the one above mean anything; the tree does not check that they do. Leave it out for numbers that multiply or divide (orders × order value) and say how they combine in the node's `note`.
- **A plain nested list with buttons**, not a `tree` role: each node is read in order with its label, value and change, and its button says what it shows or hides. At most 60 nodes are drawn.
