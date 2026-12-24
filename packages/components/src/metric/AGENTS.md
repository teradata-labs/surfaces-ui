# `packages/components/src/metric`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `Metric` | One headline number worked out by the engine | `sourceId`, `sql`, `column`, `aggregate`, `label`, `format`, `filters`, `compare` (`filters`, `label`, `better`), `emptyMessage`, `errorMessage` (helper: `metricChange`) |

## Rules

- **A comparison is the same number over other rows.** `compare.filters` replace the metric's own `filters` for a second query (last month, last year); the line under the number says how far it moved, in words ("Up 16% from $462.00 in October"), with an arrow and, only when `better` says which way is good, a tone on the arrow. A comparison that fails or has no rows leaves the number standing.
- **`plain` takes the card away** (`data-plain` on the same `.sf-a2-stat` the catalog's `Stat` draws, which takes `plain` too): no fill, edge or padding, for a page that sets its own figures out. The figure's size is `--sf-figure-size` (26px when unset), which a page sets on or above the metric; it is the one thing about a metric a page sizes, and it applies to the card form too. Leave `plain` out in a dashboard, where the card is what groups the figure.
