# @surfaces-ui/mcp

## 0.16.0

### Patch Changes

- Updated dependencies [e8d43c1]
  - @surfaces-ui/spec@0.16.0
  - @surfaces-ui/agent@0.16.0
  - @surfaces-ui/data@0.16.0
  - @surfaces-ui/proto@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [f67bed1]
- Updated dependencies [1f7e793]
- Updated dependencies [2193aba]
- Updated dependencies [ef84592]
- Updated dependencies [bfd695c]
- Updated dependencies [83de160]
  - @surfaces-ui/spec@0.15.0
  - @surfaces-ui/data@0.15.0
  - @surfaces-ui/agent@0.15.0
  - @surfaces-ui/proto@0.15.0

## 0.14.0

### Patch Changes

- 1c4d792: `surfaces-mcp --help` (or `-h`) prints the commands and their options and exits; it used to start the server and wait. `--version` (or `-v`) prints the version. A first argument that is not `install`, `setup` or `--config` now prints the help to stderr and exits with code 2 and starts nothing. With no arguments the server runs, as before.
- Updated dependencies [f247a7d]
- Updated dependencies [1c4d792]
- Updated dependencies [5ed07cf]
- Updated dependencies [ab8bdf4]
- Updated dependencies [a4b806f]
- Updated dependencies [5e1091e]
- Updated dependencies [d36f487]
- Updated dependencies [cda555e]
- Updated dependencies [4e972bc]
- Updated dependencies [6f69860]
- Updated dependencies [67989cb]
- Updated dependencies [825e1b0]
- Updated dependencies [7181eae]
- Updated dependencies [a84eab4]
- Updated dependencies [779e32b]
- Updated dependencies [8830018]
- Updated dependencies [8031be5]
- Updated dependencies [bf78118]
- Updated dependencies [85f6fbc]
- Updated dependencies [9a1925e]
  - @surfaces-ui/spec@0.14.0
  - @surfaces-ui/data@0.14.0
  - @surfaces-ui/agent@0.14.0
  - @surfaces-ui/proto@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [d89808b]
- Updated dependencies [810216a]
- Updated dependencies [d092b8f]
- Updated dependencies [c1b5e7d]
  - @surfaces-ui/spec@0.13.0
  - @surfaces-ui/agent@0.13.0
  - @surfaces-ui/data@0.13.0
  - @surfaces-ui/proto@0.13.0

## 0.12.0

### Patch Changes

- Updated dependencies [b68e5b0]
- Updated dependencies [5d074d3]
- Updated dependencies [721a273]
  - @surfaces-ui/spec@0.12.0
  - @surfaces-ui/agent@0.12.0
  - @surfaces-ui/data@0.12.0
  - @surfaces-ui/proto@0.12.0

## 0.11.2

### Patch Changes

- @surfaces-ui/agent@0.11.2
  - @surfaces-ui/data@0.11.2
  - @surfaces-ui/proto@0.11.2
  - @surfaces-ui/spec@0.11.2

## 0.11.1

### Patch Changes

- @surfaces-ui/spec@0.11.1
  - @surfaces-ui/agent@0.11.1
  - @surfaces-ui/data@0.11.1
  - @surfaces-ui/proto@0.11.1

## 0.11.0

### Patch Changes

- Updated dependencies [b5a849a]
  - @surfaces-ui/spec@0.11.0
  - @surfaces-ui/agent@0.11.0
  - @surfaces-ui/data@0.11.0
  - @surfaces-ui/proto@0.11.0

## 0.10.0

### Minor Changes

- 757b31b: Catalog search and table detail work inside the MCP app page. `DataSearch`, `ObjectDetail`, `RelationshipGraph`, `AskData` and `ContextBuilder`, drawn through `render_surface` or `show_dashboard`, are now answered by the server's `discovery` backend through a new hidden tool, `surfaces_discovery_rpc` (`mcpDiscovery` on the page side). The tool is read-only and for the app only: the model cannot call it, and nothing can be saved through it, so editing a description, certifying data and saving a context pack are refused in the page with a plain sentence. The `surfaces-mcp` server needs no new setting. A host that calls `registerSurfacesApps` itself passes a full `Discovery` as `discovery` to get this; one with `search` alone keeps `search_data` for the model as before.

### Patch Changes

- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
  - @surfaces-ui/proto@0.10.0
  - @surfaces-ui/data@0.10.0
  - @surfaces-ui/spec@0.10.0
  - @surfaces-ui/agent@0.10.0

## 0.9.0

### Patch Changes

- Updated dependencies [d74204c]
- Updated dependencies [ce3071d]
- Updated dependencies [cb4b02e]
  - @surfaces-ui/spec@0.9.0
  - @surfaces-ui/data@0.9.0
  - @surfaces-ui/agent@0.9.0
  - @surfaces-ui/proto@0.9.0

## 0.8.0

### Minor Changes

- 09e47d6: `npx @surfaces-ui/mcp` now installs one bundled server and the few packages that load their own files (DuckDB, the SQL parser, Apache Arrow): 13 packages and about 150 MB, down from 75 packages and 267 MB (0.6.0, installed the same way), so the first start downloads about half as much. Starting once installed takes as long as before. Using `registerSurfacesApps` or `mcpDataSource` from code now needs `@surfaces-ui/agent`, `@surfaces-ui/data`, `@surfaces-ui/proto`, `@surfaces-ui/spec`, the MCP SDK, `@bufbuild/protobuf` and `zod` installed beside it; they are optional peers. The dev server's `seeds` option also takes `{ dataDir }`, to read the sample datasets' files from another folder.

### Patch Changes

- bf760bb: `pageMessages` sends a whole page as one `createSurface` carrying its components and data, as A2UI v1.0 allows, where it sent `createSurface`, `updateComponents` and `updateDataModel`. Any A2UI v1.0 renderer draws the same surface. The agent prompt (`catalogPrompt`) and the `render_surface` tool now ask for a new surface in one `createSurface` and, after that, only what changed, never the whole surface again. Over the 30 sample starter pages a whole page is about 6% fewer tokens; a change to a dashboard is about a thirteenth of resending it.
- Updated dependencies [1caf80d]
- Updated dependencies [7e1d7c6]
- Updated dependencies [78729a3]
- Updated dependencies [53737b8]
- Updated dependencies [3a576da]
- Updated dependencies [bf760bb]
- Updated dependencies [071e6f0]
- Updated dependencies [4dbc4fa]
- Updated dependencies [f37363d]
- Updated dependencies [0073994]
- Updated dependencies [c238a23]
- Updated dependencies [1343077]
- Updated dependencies [0fa3ad7]
- Updated dependencies [0fa3ad7]
- Updated dependencies [6fef942]
  - @surfaces-ui/data@0.8.0
  - @surfaces-ui/spec@0.8.0
  - @surfaces-ui/agent@0.8.0
  - @surfaces-ui/proto@0.8.0

## 0.7.0

### Minor Changes

- 6038fdd: Icons: a new package, `@surfaces-ui/icons`, with one `Icon` component and one typed list of names over 180 Lucide icons and 12 drawn for data work (joins, lineage, pivot, schema drift and more), each importable on its own, and `searchIcons` to find one by what it means. The line weight of every icon is a new variable, `--sf-icon-stroke` (1.6). `ControlIcon` gains `undo` and `redo`. Chat icons are drawn at 1.6 instead of 1.7, so every icon has one weight. Every catalog has an `Icon` component (`name`, `size`, `label`): an invented name is refused with the closest that exist, the agent prompt gives a short sample rather than every name, and the drawings load only when the first icon is drawn. The guide is docs/icons.md. A wrong icon name costs only that icon: tool-calling agents with `checkSurface`, MCP's `render_surface` and `show_dashboard`, and `PageStudio` draw the rest, show its label as words and tell the agent (`withInstead` in `@surfaces-ui/agent`, `editPage`'s `leaveOut` and `leftOut`). Everything else is refused as before.
  
  `CodeBlock`'s Copy says when the browser did not allow it, and leaves the code selected; `QueryResult`'s Copy SQL says so where there is no clipboard at all.
- 2b0b12f: `Chart` draws four more types beside the basic ones (bar, line, area, scatter, pie), each from one measure and the same query: `heatmap` (x across, `splitBy` down, the measure as colour on the theme's sequential ramp), `funnel` (x as stages), `treemap` (x as parts, grouped by `splitBy`) and `sankey` (flows from x to `splitBy`). The catalog lists them after the basic types and tells an agent to prefer a basic chart, `chartAdvice` says when one is the wrong choice, and `BASIC_CHART_TYPES` and `OTHER_CHART_TYPES` name them. The catalog's `Chart` also takes `horizontal`, which turns bars on their side. The MCP server's `show_chart` takes the same types and uses the catalog's description.

### Patch Changes

- f79d106: A source set up from settings no longer needs its database type: it is told from the command that starts the database's MCP server, or from the scheme of the connection string, and asked for only when neither names a database. A typed one is read loosely ("PostgreSQL", "Teradata Vantage").
- b3744ef: Inline views paint their own background, with a border, so cards and metric tiles keep their edges on a host whose dark mode is a slightly different dark (seen in the Claude desktop app).
- d3cfb17: `SchemaExplorer` keeps tables of the same name in different databases apart. Rows that shared a name were drawn on top of one another once one was opened, and opening one opened them all with the first one's columns. Each table is now known by its catalog, schema and name; the schema is shown before the name when the list holds more than one, and `SchemaRef` carries `catalog` and `schema` when the source gives them.
- Updated dependencies [186f433]
- Updated dependencies [7945dd4]
- Updated dependencies [f79d106]
- Updated dependencies [6038fdd]
- Updated dependencies [7945dd4]
- Updated dependencies [2b0b12f]
- Updated dependencies [d3cfb17]
- Updated dependencies [63577cc]
  - @surfaces-ui/spec@0.7.0
  - @surfaces-ui/components@0.7.0
  - @surfaces-ui/dev-server@0.7.0
  - @surfaces-ui/tokens@0.7.0
  - @surfaces-ui/agent@0.7.0
  - @surfaces-ui/data@0.7.0
  - @surfaces-ui/proto@0.7.0

## 0.6.0

### Minor Changes

- ae9ed92: `surfaces-mcp setup` sets the Claude desktop app up to draw inline views from your database. It lists the database servers the app already has, asks which one to show data from, and writes the Surfaces entry into the app's config for you: the same command, with its program's full path, and the same sign-in, copied inside that file and never shown. A database that is not there is asked for, the connection string typed unseen. `setup --sample` sets up the sample data only.
- 54cf6fb: The MCP server starts when its settings cannot be used, on the sample data, where before it stopped; a new `check_setup` tool says where its data comes from, whether it works and what to do if not. The program that starts a database's MCP server is found even where a desktop app does not pass on a shell's PATH, and a missing one is an error that names the install command.
  
  `@surfaces-ui/dev-server` no longer installs `@surfaces-ui/embedder-local` by default, which made every first start of the MCP server download about 735 MB it did not use. To search by meaning (`discovery: { embedder: "local" }`), install `@surfaces-ui/embedder-local` yourself; without it the server says so and searches by keyword.
- 64b2378: `timing_report`: the Surfaces MCP server now says how long its views took to get their data, split into the wait on the database's own MCP server and what Surfaces adds on top. Sort and page a view, then ask for "the surfaces timing report". It holds method names and numbers only, never a statement or a value. `registerSurfacesApps` takes `around` to time the view's requests, and `@surfaces-ui/engine-mcp` exports `DATABASE_CALL`, the key a host leaves a function under to be told each database call's time.

### Patch Changes

- Updated dependencies [e9b8211]
- Updated dependencies [6a59d3b]
- Updated dependencies [54cf6fb]
  - @surfaces-ui/components@0.6.0
  - @surfaces-ui/dev-server@0.6.0
  - @surfaces-ui/spec@0.6.0
  - @surfaces-ui/agent@0.6.0
  - @surfaces-ui/data@0.6.0
  - @surfaces-ui/proto@0.6.0
  - @surfaces-ui/tokens@0.6.0

## 0.5.0

### Minor Changes

- 0f25721: A database can be reached through its own MCP server. A source with `engine: "mcp"` names the server (a command to start, or an address) and the database behind it (`dialect`: `postgres`, `mysql`, `duckdb` or `teradata`); every sort, filter, page and total is then SQL sent through that server's query tool, so the components and the MCP app work over data another MCP server holds, and its rows never pass through a model. MySQL and MariaDB are a new SQL dialect (`SqlDialect.MYSQL`): names in backticks, no `NULLS LAST`, months without `DATE_TRUNC`, and no median or percentile. SQL Server, Snowflake, BigQuery, Databricks and Oracle are dialects too, checked to parse and not yet run on a real system or reached by an engine. Run live against Postgres 16 (the reference Postgres MCP server), MariaDB 10.11 (a MySQL MCP server) and DuckDB (the MotherDuck server); the Teradata MCP server's tool list was read from the real server, and its answers are tested against a stand-in.
  
  The MCP server can take its one data source from the environment when there is no config file (`SURFACES_SOURCE_DIALECT`, `SURFACES_SOURCE_SERVER`, `SURFACES_SOURCE_SECRET`), for a plugin whose settings fill them in, and looks for a config in `.surfaces` in the home directory after the working directory, and every read-only tool now says that it is not destructive as well as that it only reads.

### Patch Changes

- Updated dependencies [e69df08]
- Updated dependencies [6554a70]
- Updated dependencies [0f25721]
- Updated dependencies [8ef3d89]
  - @surfaces-ui/components@0.5.0
  - @surfaces-ui/spec@0.5.0
  - @surfaces-ui/dev-server@0.5.0
  - @surfaces-ui/proto@0.5.0
  - @surfaces-ui/agent@0.5.0
  - @surfaces-ui/data@0.5.0
  - @surfaces-ui/tokens@0.5.0

## 0.4.0

### Patch Changes

- Updated dependencies [8074076]
- Updated dependencies [bdbb8d0]
- Updated dependencies [0507c47]
  - @surfaces-ui/spec@0.4.0
  - @surfaces-ui/components@0.4.0
  - @surfaces-ui/dev-server@0.4.0
  - @surfaces-ui/agent@0.4.0
  - @surfaces-ui/data@0.4.0
  - @surfaces-ui/proto@0.4.0
  - @surfaces-ui/tokens@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies [f5a2c37]
- Updated dependencies [5f620c2]
- Updated dependencies [1999320]
- Updated dependencies [51de362]
- Updated dependencies [2d99b9f]
- Updated dependencies [1c60f3a]
- Updated dependencies [e0d5679]
  - @surfaces-ui/components@0.3.0
  - @surfaces-ui/data@0.3.0
  - @surfaces-ui/spec@0.3.0
  - @surfaces-ui/tokens@0.3.0
  - @surfaces-ui/dev-server@0.3.0
  - @surfaces-ui/agent@0.3.0
  - @surfaces-ui/proto@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [febcda0]
- Updated dependencies [62a8fce]
- Updated dependencies [05b01f6]
- Updated dependencies [cc51d18]
- Updated dependencies [7edc469]
- Updated dependencies [32556a0]
- Updated dependencies [2e1d220]
- Updated dependencies [695a82a]
- Updated dependencies [a07ca52]
- Updated dependencies [6384252]
- Updated dependencies [9b07da7]
- Updated dependencies [432f0fc]
- Updated dependencies [b4b5fb0]
- Updated dependencies [d118da4]
- Updated dependencies [caab7c1]
- Updated dependencies [7343db7]
- Updated dependencies [0487cde]
- Updated dependencies [bbb0b52]
- Updated dependencies [f481687]
- Updated dependencies [c3481a2]
  - @surfaces-ui/components@0.2.0
  - @surfaces-ui/spec@0.2.0
  - @surfaces-ui/agent@0.2.0
  - @surfaces-ui/tokens@0.2.0
  - @surfaces-ui/data@0.2.0
  - @surfaces-ui/proto@0.2.0
  - @surfaces-ui/dev-server@0.2.0

## 0.1.0

### Minor Changes

- 582569d: The MCP app page follows the host's colours as well as its light or dark mode. It reads `hostContext.styles.variables` and takes the nearest preset with the host's own accent and corner radius (`themeFromHostStyles`); a host that shares no colours leaves it on the default theme. `hostStyleVariables(theme, mode)` writes a theme as those variables for a host that embeds the page.

### Patch Changes

- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [2d542c5]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [e6fb0a5]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [5812a44]
- Updated dependencies [582569d]
  - @surfaces-ui/spec@0.1.0
  - @surfaces-ui/tokens@0.1.0
  - @surfaces-ui/components@0.1.0
  - @surfaces-ui/data@0.1.0
  - @surfaces-ui/dev-server@0.1.0
  - @surfaces-ui/agent@0.1.0
  - @surfaces-ui/proto@0.1.0
