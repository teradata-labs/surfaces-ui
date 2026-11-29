# @surfaces-ui/mcp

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
