# @surfaces-ui/engine-mcp

## 0.16.0

### Patch Changes

- @surfaces-ui/engine@0.16.0
  - @surfaces-ui/engine-teradata@0.16.0
  - @surfaces-ui/proto@0.16.0
  - @surfaces-ui/sql@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [dd94f11]
  - @surfaces-ui/sql@0.15.0
  - @surfaces-ui/engine-teradata@0.15.0
  - @surfaces-ui/engine@0.15.0
  - @surfaces-ui/proto@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [8031be5]
  - @surfaces-ui/sql@0.14.0
  - @surfaces-ui/engine-teradata@0.14.0
  - @surfaces-ui/engine@0.14.0
  - @surfaces-ui/proto@0.14.0

## 0.13.0

### Patch Changes

- @surfaces-ui/engine@0.13.0
  - @surfaces-ui/engine-teradata@0.13.0
  - @surfaces-ui/proto@0.13.0
  - @surfaces-ui/sql@0.13.0

## 0.12.0

### Patch Changes

- @surfaces-ui/engine@0.12.0
  - @surfaces-ui/engine-teradata@0.12.0
  - @surfaces-ui/proto@0.12.0
  - @surfaces-ui/sql@0.12.0

## 0.11.2

### Patch Changes

- @surfaces-ui/engine@0.11.2
  - @surfaces-ui/engine-teradata@0.11.2
  - @surfaces-ui/proto@0.11.2
  - @surfaces-ui/sql@0.11.2

## 0.11.1

### Patch Changes

- @surfaces-ui/engine@0.11.1
  - @surfaces-ui/engine-teradata@0.11.1
  - @surfaces-ui/proto@0.11.1
  - @surfaces-ui/sql@0.11.1

## 0.11.0

### Patch Changes

- @surfaces-ui/engine@0.11.0
  - @surfaces-ui/engine-teradata@0.11.0
  - @surfaces-ui/proto@0.11.0
  - @surfaces-ui/sql@0.11.0

## 0.10.0

### Patch Changes

- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
  - @surfaces-ui/proto@0.10.0
  - @surfaces-ui/engine@0.10.0
  - @surfaces-ui/engine-teradata@0.10.0
  - @surfaces-ui/sql@0.10.0

## 0.9.0

### Patch Changes

- @surfaces-ui/sql@0.9.0
  - @surfaces-ui/engine-teradata@0.9.0
  - @surfaces-ui/engine@0.9.0
  - @surfaces-ui/proto@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [f37363d]
  - @surfaces-ui/proto@0.8.0
  - @surfaces-ui/sql@0.8.0
  - @surfaces-ui/engine@0.8.0
  - @surfaces-ui/engine-teradata@0.8.0

## 0.7.0

### Patch Changes

- @surfaces-ui/engine@0.7.0
  - @surfaces-ui/engine-teradata@0.7.0
  - @surfaces-ui/proto@0.7.0
  - @surfaces-ui/sql@0.7.0

## 0.6.0

### Patch Changes

- 64b2378: `timing_report`: the Surfaces MCP server now says how long its views took to get their data, split into the wait on the database's own MCP server and what Surfaces adds on top. Sort and page a view, then ask for "the surfaces timing report". It holds method names and numbers only, never a statement or a value. `registerSurfacesApps` takes `around` to time the view's requests, and `@surfaces-ui/engine-mcp` exports `DATABASE_CALL`, the key a host leaves a function under to be told each database call's time.
- @surfaces-ui/engine@0.6.0
  - @surfaces-ui/engine-teradata@0.6.0
  - @surfaces-ui/proto@0.6.0
  - @surfaces-ui/sql@0.6.0

## 0.5.0

### Minor Changes

- dff523d: Live data in a Claude artifact, with no server. `@surfaces-ui/page` ships a second script, `surfaces-connected.js`, whose `surfaces.mountConnectedPage(el, page, { sources })` reads a real database through a connector the viewer already has (Postgres, MySQL, DuckDB or Teradata). Sorting, filtering, paging and totals still run in the database. `@surfaces-ui/engine-mcp/hosted` runs the MCP engine over a connection something else holds (`createMcpEngineOver`, `sqlOver`, `ToolCaller`). `@surfaces-ui/sql` can be built with its parser left out: base queries are then checked as text and wrapped as written.
- 0f25721: A database can be reached through its own MCP server. A source with `engine: "mcp"` names the server (a command to start, or an address) and the database behind it (`dialect`: `postgres`, `mysql`, `duckdb` or `teradata`); every sort, filter, page and total is then SQL sent through that server's query tool, so the components and the MCP app work over data another MCP server holds, and its rows never pass through a model. MySQL and MariaDB are a new SQL dialect (`SqlDialect.MYSQL`): names in backticks, no `NULLS LAST`, months without `DATE_TRUNC`, and no median or percentile. SQL Server, Snowflake, BigQuery, Databricks and Oracle are dialects too, checked to parse and not yet run on a real system or reached by an engine. Run live against Postgres 16 (the reference Postgres MCP server), MariaDB 10.11 (a MySQL MCP server) and DuckDB (the MotherDuck server); the Teradata MCP server's tool list was read from the real server, and its answers are tested against a stand-in.
  
  The MCP server can take its one data source from the environment when there is no config file (`SURFACES_SOURCE_DIALECT`, `SURFACES_SOURCE_SERVER`, `SURFACES_SOURCE_SECRET`), for a plugin whose settings fill them in, and looks for a config in `.surfaces` in the home directory after the working directory, and every read-only tool now says that it is not destructive as well as that it only reads.

### Patch Changes

- Updated dependencies [dff523d]
- Updated dependencies [0f25721]
  - @surfaces-ui/sql@0.5.0
  - @surfaces-ui/proto@0.5.0
  - @surfaces-ui/engine-teradata@0.5.0
  - @surfaces-ui/engine@0.5.0
