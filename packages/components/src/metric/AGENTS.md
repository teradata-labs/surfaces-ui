# `packages/components/src/metric`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `Metric` | One headline number worked out by the engine | `sourceId`, `sql`, `column`, `aggregate`, `label`, `format`, `filters`, `compare` (`filters`, `label`, `better`), `emptyMessage`, `errorMessage` (helper: `metricChange`) |

## Rules

- **A comparison is the same number over other rows.** `compare.filters` replace the metric's own `filters` for a second query (last month, last year); the line under the number says how far it moved, in words ("Up 16% from $462.00 in October"), with an arrow and, only when `better` says which way is good, a tone on the arrow. A comparison that fails or has no rows leaves the number standing.
- **Money under a thousand keeps its cents only when it has some** (`formatMetric`): $302.13, but $300 and $0. A bullet graph's scale read "$0.00 … $340.00" before (seen in the HTML comparison's operations page).
