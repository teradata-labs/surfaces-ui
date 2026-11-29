---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/mcp": minor
---

`Chart` draws four more types beside the basic ones (bar, line, area, scatter, pie), each from one measure and the same query: `heatmap` (x across, `splitBy` down, the measure as colour on the theme's sequential ramp), `funnel` (x as stages), `treemap` (x as parts, grouped by `splitBy`) and `sankey` (flows from x to `splitBy`). The catalog lists them after the basic types and tells an agent to prefer a basic chart, `chartAdvice` says when one is the wrong choice, and `BASIC_CHART_TYPES` and `OTHER_CHART_TYPES` name them. The catalog's `Chart` also takes `horizontal`, which turns bars on their side. The MCP server's `show_chart` takes the same types and uses the catalog's description.
