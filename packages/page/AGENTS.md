# `packages/page`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Path | What it is |
|---|---|
| `packages/page` | Surfaces UI pages as one script and one stylesheet, for plain HTML pages with no build step. |

## Two scripts, one stylesheet

- `surfaces-page.js` (`src/index.tsx`): `surfaces.mountPage(el, page, options)`. Data components read the page's own rows (`data.tables`, source `"page"`) unless `dataSource` is passed.
- `surfaces.mountApp(el, app, options)`: a whole `AppDocument` with its route in the hash (`#/orders/A-1`, through `useHashLocation`), rows from `tables` (source `"page"`) or `dataSource`, and the document's title following the page. It refuses an app `validateApp` finds problems in before it creates anything, naming each. `operations` (any `Operations`; the script does not carry `memoryOperations`, which would take it past its budget (410 KB gzipped, raised from 400 when the record form added 9 KB), so a plain HTML page passes an object of its own with `run` and `getOperation`, usually over `fetch`) is where the app's `run` actions go, with the approval dialog and the receipt drawn by this library; `operationDefinitions` checks the app against what the backend defines before it is drawn, and is handed to `AppView`, so a `RecordForm` draws its fields with no call of its own. A page's `record` and a `RecordForm` read through the same `dataSource` or `tables`. Run in Chromium against `memoryOperations` with no `onAction` handler ([evidence](../../docs/plans/evidence/S2/README.md)). Run in Chromium from a `file://` page: every route, Back and Forward, a shared link, a value kept in the address, a form moving on, phone width; no axe violations.
- `surfaces-connected.js` (`src/connected.tsx`, built by `vite.connected.config.ts`): everything in the first, plus `surfaces.mountConnectedPage(el, page, { sources })`, which is async. Each source is `{ id, server, dialect, tool?, argument?, arguments?, database?, databases? }`: a database reached through a connector that the page's host holds. Load one script or the other, never both. Both use `surfaces-page.css`; `check-bundle.mjs` deletes the second build's identical copy.
- **The page script runs without `'unsafe-eval'`.** A host may forbid running text as code (a mini-app's web view: `script-src 'unsafe-inline'` and no more). Rows a page carries are built into Arrow by `tableOf` in `@surfaces-ui/data`, not Arrow's own builders, which need it. Run in Chromium in a sandboxed frame under that policy: `Column`, `Grid`, `Text`, `FilterBar`, `Metric`, `Chart` and `DataGrid` over embedded rows, with no console error. The schema library's own check for it (`Function("")` inside a `try`) is expected and caught.

## ECharts is borrowed from the page

`src/echarts-global.ts` stands in for every `echarts/*` import, since the page loads the full ECharts build itself. Each chart or component that `@surfaces-ui/components` imports by name from `echarts/charts` or `echarts/components` needs an empty export of the same name there, or this package's build fails with `MISSING_EXPORT`. Add it in the same change as the new import.

## The connected script

It exists for a Claude artifact. An artifact can call the viewer's claude.ai connectors (`claude.use("mcp")`), so a page can read a real database with no Surfaces server of any kind: no MCP app, no dev server, nothing installed.

- **It is the dev server's query path, in the page.** `connectorDataSource` (`src/connector.ts`) is `createEngineServices` over `createMcpEngineOver` from `@surfaces-ui/engine-mcp/hosted`, with the host's `callTool` as the `ToolCaller`. Rule 2 holds: every sort, filter, page and total is SQL in the source's dialect, sent through the connector's query tool. Do not add a path that fetches rows and works on them in the page.
- **The SQL parser is left out** (`src/no-parser.ts` stands in for `@polyglot-sql/sdk`). It is 28 MB of WebAssembly; an artifact may not fetch it from a CDN and may not carry a file over 15 MB. `@surfaces-ui/sql` then checks each base query as text and wraps it as written. That is fine on Postgres, MySQL and DuckDB. On Teradata a base query that starts with `WITH` or `LOCKING`, or holds `ORDER BY`, cannot be wrapped as written, and the person sees a `REWRITE_FALLBACK` notice. `check-bundle.mjs` fails the build if the parser or an MCP client gets in.
- **The first query goes alone, the rest two at a time, and a connector that says "ask again" is asked once more** (`callQueue` and the retry in `connectorCaller`). A page asks for everything when it opens, a dozen queries or more. On the first real page with several views (a Teradata connector on the person's own computer, on a slow connection) some views drew and one did not, until the page was made to wait: the connector was still starting when the queries arrived. The first call is when a connector starts and when a person is asked to allow it, so nothing else is sent until it has answered. A failure the host marks `retryable` (`server_unavailable`: starting, or no answer in time) is tried once more after the wait it names, as the host's contract allows, and a second failure is shown. Do not raise the two, or retry more than once, without seeing it hold in a real artifact.
- **No kept results** (`storedResults: false`): a kept result is all of a query's rows, which a page must not pull through a connector.
- **The host's tool list has names only.** `connectorCaller` asks for a tool's arguments (`describeTool`) only for tools whose name holds `sql`, `query` or `statement`, or the one named in `tool`.
- **A host's refusal is put in words a person can act on** (`hostError`): reconnect, add the connector, allow the page. A failed query keeps the database's own first line.
- **Source `"page"` still reads the page's own rows** (`withPageRows`), so one page can mix embedded rows and a live database.
- **Publishing the artifact.** It must declare the `mcp` capability naming each connector and its query tool, or the host refuses every call (`not_in_manifest`). Scripts load from jsDelivr at an exact version at least two weeks old; the stylesheet cannot come from a CDN, so it is published beside the page.
- Tests (`src/connector.test.ts`) run with the parser stand-in aliased in `vitest.config.ts`, as the bundle runs.

## What has run

- `surfaces-page.js` 0.4.0 from jsDelivr inside a Claude artifact, on the desktop app and the iPhone app, with ECharts 6.1.0 from jsDelivr and the stylesheet as the artifact's own file: `Column`, `Row`, `Grid`, `Tabs`, `Workspace`, `FilterBar`, `Metric`, `Sparkline`, `Chart`, `PivotTable` and `DataGrid` over embedded rows.
- `surfaces-connected.js` in Chromium against Postgres 16, MariaDB 10.11 and DuckDB 1.5, each through its own MCP server, with a local bridge standing in for the host's `listTools`, `describeTool` and `callTool`: the same eleven-component page drew on all three with the same figures, a filter added by hand matched the database's own answer, and a header click re-sorted in the database. First draw of that page was 28 tool calls on Postgres and MariaDB and 14 on DuckDB.
- **Not run:** `mountConnectedPage` inside a real artifact (the host's real answers, its consent prompt, its limits on calls at once), and any Teradata connector.
