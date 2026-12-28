# @surfaces-ui/sql

## 0.14.0

### Patch Changes

- 8031be5: Text that code scanning flagged as slow to read or not fully escaped is now read in one pass and escaped whole.
  
  - **Long input no longer slows a parser.** Trimming a statement (`trimStatement`), an address's or a location's trailing slashes, a Teradata type's brackets, a dictionary-encoded Arrow type, a DataFusion error's code, a table name made from a file name and a pill id are read once from one end, where a pattern went back over a long run of one character. What each returns is unchanged.
  - **A backslash is escaped wherever a bar or a dollar sign was.** A Markdown table cell in a context pack and in a component's reference page, and a dataset name matched in a pipeline's query.
  - **`toElements` writes a component's name into HTML only when it is letters and digits**, and an id inside a comment cannot end the comment. A component with any other name is left out with a comment saying so.
- Updated dependencies [1c4d792]
- Updated dependencies [67989cb]
- Updated dependencies [8830018]
- Updated dependencies [8031be5]
  - @surfaces-ui/data@0.14.0
  - @surfaces-ui/proto@0.14.0

## 0.13.0

### Patch Changes

- @surfaces-ui/data@0.13.0
  - @surfaces-ui/proto@0.13.0

## 0.12.0

### Patch Changes

- @surfaces-ui/data@0.12.0
  - @surfaces-ui/proto@0.12.0

## 0.11.2

### Patch Changes

- @surfaces-ui/data@0.11.2
  - @surfaces-ui/proto@0.11.2

## 0.11.1

### Patch Changes

- @surfaces-ui/data@0.11.1
  - @surfaces-ui/proto@0.11.1

## 0.11.0

### Patch Changes

- @surfaces-ui/data@0.11.0
  - @surfaces-ui/proto@0.11.0

## 0.10.0

### Patch Changes

- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
  - @surfaces-ui/proto@0.10.0
  - @surfaces-ui/data@0.10.0

## 0.9.0

### Patch Changes

- Updated dependencies [cb4b02e]
  - @surfaces-ui/data@0.9.0
  - @surfaces-ui/proto@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [1caf80d]
- Updated dependencies [4dbc4fa]
- Updated dependencies [f37363d]
  - @surfaces-ui/data@0.8.0
  - @surfaces-ui/proto@0.8.0

## 0.7.0

### Patch Changes

- @surfaces-ui/data@0.7.0
  - @surfaces-ui/proto@0.7.0

## 0.6.0

### Patch Changes

- @surfaces-ui/data@0.6.0
  - @surfaces-ui/proto@0.6.0

## 0.5.0

### Minor Changes

- dff523d: Live data in a Claude artifact, with no server. `@surfaces-ui/page` ships a second script, `surfaces-connected.js`, whose `surfaces.mountConnectedPage(el, page, { sources })` reads a real database through a connector the viewer already has (Postgres, MySQL, DuckDB or Teradata). Sorting, filtering, paging and totals still run in the database. `@surfaces-ui/engine-mcp/hosted` runs the MCP engine over a connection something else holds (`createMcpEngineOver`, `sqlOver`, `ToolCaller`). `@surfaces-ui/sql` can be built with its parser left out: base queries are then checked as text and wrapped as written.
- 0f25721: A database can be reached through its own MCP server. A source with `engine: "mcp"` names the server (a command to start, or an address) and the database behind it (`dialect`: `postgres`, `mysql`, `duckdb` or `teradata`); every sort, filter, page and total is then SQL sent through that server's query tool, so the components and the MCP app work over data another MCP server holds, and its rows never pass through a model. MySQL and MariaDB are a new SQL dialect (`SqlDialect.MYSQL`): names in backticks, no `NULLS LAST`, months without `DATE_TRUNC`, and no median or percentile. SQL Server, Snowflake, BigQuery, Databricks and Oracle are dialects too, checked to parse and not yet run on a real system or reached by an engine. Run live against Postgres 16 (the reference Postgres MCP server), MariaDB 10.11 (a MySQL MCP server) and DuckDB (the MotherDuck server); the Teradata MCP server's tool list was read from the real server, and its answers are tested against a stand-in.
  
  The MCP server can take its one data source from the environment when there is no config file (`SURFACES_SOURCE_DIALECT`, `SURFACES_SOURCE_SERVER`, `SURFACES_SOURCE_SECRET`), for a plugin whose settings fill them in, and looks for a config in `.surfaces` in the home directory after the working directory, and every read-only tool now says that it is not destructive as well as that it only reads.

### Patch Changes

- Updated dependencies [0f25721]
  - @surfaces-ui/proto@0.5.0
  - @surfaces-ui/data@0.5.0

## 0.4.0

### Patch Changes

- @surfaces-ui/data@0.4.0
  - @surfaces-ui/proto@0.4.0

## 0.3.0

### Patch Changes

- 5f620c2: A view filtered on a column its own rows lack now draws without that filter and says so, instead of failing. A page-wide `FilterBar` by region over a total with no region column used to stop the total drawing ("could not be loaded"). When the engine reports an unknown column, the engine service reads the base query's columns (`columnsQuery`, no rows), drops the filters on missing columns (`withoutMissingFilters`, names compared without regard to case), runs the view again, and adds a `FILTER_COLUMN_MISSING` notice: "Not filtered by region: its rows have no region column." Any other unknown column still fails as before. `memoryDataSource` does the same. `Chart`, `Sparkline`, `BulletGraph`, `Metric`, `PivotTable`, `RowList` and `DataGrid` show the notice under the view in words (`DataNotes`, `role="note"`); `QueryResult` already lists notices with its SQL.
- Updated dependencies [5f620c2]
  - @surfaces-ui/data@0.3.0
  - @surfaces-ui/proto@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [7343db7]
  - @surfaces-ui/data@0.2.0
  - @surfaces-ui/proto@0.2.0

## 0.1.0

### Patch Changes

- Updated dependencies [5812a44]
  - @surfaces-ui/data@0.1.0
  - @surfaces-ui/proto@0.1.0
