# `packages/components/src/metric`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `Metric` | One headline number worked out by the engine | `sourceId`, `sql`, `column`, `aggregate`, `label`, `format`, `filters`, `compare` (`filters`, `label`, `better`), `emptyMessage`, `errorMessage` (helper: `metricChange`) |

## Rules

- **A comparison is the same number over other rows.** `compare.filters` replace the metric's own `filters` for a second query (last month, last year); the line under the number says how far it moved, in words ("Up 16% from $462.00 in October"), with an arrow and, only when `better` says which way is good, a tone on the arrow. A comparison that fails or has no rows leaves the number standing.
- **The figure is in the theme's display face** (`--sf-font-display` and its weight), and a theme with `chrome: "rules"` draws every metric plain; `chrome: "outlines"` draws it in a hairline box (the border's colour is `--sf-chrome-edge`). Its label is in the theme's data face (`--sf-font-data`).
- **`plain` takes the card away** (`data-plain` on the same `.sf-a2-stat` the catalog's `Stat` draws, which takes `plain` too): no fill, edge or padding, for a page that sets its own figures out. The figure's size is `--sf-figure-size` (26px when unset), which a page sets on or above the metric; and `--sf-figure-font` and `--sf-figure-weight` set its face and weight (the theme's font and semibold when unset), so a page's headline figures can be in its display face. These three are all a page styles about a metric, and they apply to the card form too. Leave `plain` out in a dashboard, where the card is what groups the figure.
