---
"@surfaces-ui/page": minor
---

Catalog components as HTML elements, as a trial: `surfaces.defineElements({ theme })` draws `<sf-chart>`, `<sf-metric>`, `<sf-data-grid>` and the other components that do not lay others out wherever a page's own HTML places them. The elements share one data model, so a filter bar, a chart's bar or the page's own script (`setData`) filters every view, and each element is checked against the catalog before it is drawn. A page can add components of its own (`components: { RouteMap: { props, draw } }` is `<sf-route-map>`), with props as JSON Schema and a `draw` in plain DOM; they are checked and share the data model like the catalog's.
