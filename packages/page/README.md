<!-- own readme -->
# @surfaces-ui/page

Surfaces UI pages for plain HTML: one script and one stylesheet, no build
step, no npm in the page. For hosts that load their scripts with
`<script src>` from their own files (an app's web view, a static site).

```html
<link rel="stylesheet" href="surfaces-page.css">
<script src="echarts.js"></script>          <!-- the full ECharts build, your own copy -->
<script src="surfaces-page.js"></script>    <!-- defines window.surfaces -->
<div id="app"></div>
<script>
  const page = {
    id: "bills", title: "Bills", catalogId: "urn:surfaces:catalog:analytics:v1",
    components: [
      { id: "root", component: "Column", children: ["title", "chart"] },
      { id: "title", component: "Text", text: "Monthly bills", variant: "h1" },
      { id: "chart", component: "Chart", sourceId: "page", sql: "SELECT * FROM bills",
        type: "line", x: "due", xGrain: "month", y: [{ column: "amount", aggregate: "sum" }] },
    ],
    data: { tables: { bills: [{ due: "2026-01-05", amount: 80 }, { due: "2026-02-05", amount: 95 }] } },
  };
  const view = surfaces.mountPage(document.getElementById("app"), page, { theme: "Berry" });
  // view.update(nextPage) redraws in place; view.unmount() removes it.
</script>
```

- **Data.** Components read the page's own rows, `data.tables`, as source
  `"page"` (`pageDataSource` from `@surfaces-ui/data`): missing keys are null
  and columns of ISO dates are dates. Pass `dataSource` to read elsewhere.
- **Theme.** `theme` is a preset's name or a whole theme; `mode` is
  `"light"`, `"dark"` or `"system"`.
- **Errors.** A failed table, chart or number shows a plain sentence, "Try again" and the
  database's own text under "What went wrong". Pass `hideFailureReasons: true` to keep that
  text from readers (it can name tables, columns or SQL).
- **ECharts is not inside.** Charts use the page's `window.echarts`, so a
  host that already ships ECharts does not carry a second copy. Load the
  full build (every chart registered) before this script. A page without
  charts does not need it.
- **React is inside**, so the page needs nothing else.

## Live data in a Claude artifact

`surfaces-connected.js` is the same script with one more call. In a Claude
artifact it reads a real database through a connector the viewer already
has, with no server to install or host:

```html
<link rel="stylesheet" href="surfaces-page.css">
<script src="https://cdn.jsdelivr.net/npm/echarts@6.1.0/dist/echarts.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/@surfaces-ui/page@VERSION/dist/surfaces-connected.js"></script>
<div id="app"></div>
<script>
  const page = {
    id: "orders", title: "Orders", catalogId: "urn:surfaces:catalog:analytics:v1",
    components: [
      { id: "root", component: "Column", children: ["total", "rows"] },
      { id: "total", component: "Metric", sourceId: "db", sql: "SELECT * FROM sales.orders",
        column: "amount", aggregate: "sum", label: "Revenue", format: "currency" },
      { id: "rows", component: "DataGrid", sourceId: "db", sql: "SELECT * FROM sales.orders", height: 360 },
    ],
  };
  surfaces.mountConnectedPage(document.getElementById("app"), page, {
    sources: [{ id: "db", server: "Postgres", dialect: "postgres" }],
  });
</script>
```

- `server` is the connector's name as Claude lists it; `dialect` is
  `"postgres"`, `"mysql"`, `"duckdb"` or `"teradata"`. The connector's query
  tool is found by its shape; name it with `tool` and `argument` if not.
- Publish the artifact with the `mcp` capability naming that connector and
  its query tool. The viewer is asked once before the first query.
- Sorting, filtering, paging and totals run in the database, as everywhere
  else in Surfaces UI. The page never loads a table to work on it.
- The base query is checked as text to be one read-only statement. This
  script has no SQL parser, so on Teradata keep `WITH`, `LOCKING` and
  `ORDER BY` out of a component's `sql`.
- Components with `sourceId: "page"` still read the page's own `data.tables`.
- The stylesheet is `surfaces-page.css` for both scripts. An artifact cannot
  load a stylesheet from a CDN, so publish it beside the page.

Build with `pnpm --filter @surfaces-ui/page build`; the files are in `dist/`.
