# @surfaces-ui/dev-server

## 0.7.0

### Patch Changes

- f79d106: A source set up from settings no longer needs its database type: it is told from the command that starts the database's MCP server, or from the scheme of the connection string, and asked for only when neither names a database. A typed one is read loosely ("PostgreSQL", "Teradata Vantage").
- Updated dependencies [6038fdd]
  - @surfaces-ui/agent@0.7.0
  - @surfaces-ui/seeds@0.7.0
  - @surfaces-ui/data@0.7.0
  - @surfaces-ui/discovery@0.7.0
  - @surfaces-ui/engine@0.7.0
  - @surfaces-ui/engine-datafusion@0.7.0
  - @surfaces-ui/engine-duckdb@0.7.0
  - @surfaces-ui/engine-mcp@0.7.0
  - @surfaces-ui/engine-service@0.7.0
  - @surfaces-ui/engine-teradata@0.7.0
  - @surfaces-ui/pipelines@0.7.0
  - @surfaces-ui/pipelines-dbt@0.7.0
  - @surfaces-ui/proto@0.7.0
  - @surfaces-ui/sql@0.7.0

## 0.6.0

### Minor Changes

- 54cf6fb: The MCP server starts when its settings cannot be used, on the sample data, where before it stopped; a new `check_setup` tool says where its data comes from, whether it works and what to do if not. The program that starts a database's MCP server is found even where a desktop app does not pass on a shell's PATH, and a missing one is an error that names the install command.
  
  `@surfaces-ui/dev-server` no longer installs `@surfaces-ui/embedder-local` by default, which made every first start of the MCP server download about 735 MB it did not use. To search by meaning (`discovery: { embedder: "local" }`), install `@surfaces-ui/embedder-local` yourself; without it the server says so and searches by keyword.

### Patch Changes

- Updated dependencies [64b2378]
  - @surfaces-ui/engine-mcp@0.6.0
  - @surfaces-ui/seeds@0.6.0
  - @surfaces-ui/agent@0.6.0
  - @surfaces-ui/data@0.6.0
  - @surfaces-ui/discovery@0.6.0
  - @surfaces-ui/engine@0.6.0
  - @surfaces-ui/engine-datafusion@0.6.0
  - @surfaces-ui/engine-duckdb@0.6.0
  - @surfaces-ui/engine-service@0.6.0
  - @surfaces-ui/engine-teradata@0.6.0
  - @surfaces-ui/pipelines@0.6.0
  - @surfaces-ui/pipelines-dbt@0.6.0
  - @surfaces-ui/proto@0.6.0
  - @surfaces-ui/sql@0.6.0

## 0.5.0

### Minor Changes

- 0f25721: A database can be reached through its own MCP server. A source with `engine: "mcp"` names the server (a command to start, or an address) and the database behind it (`dialect`: `postgres`, `mysql`, `duckdb` or `teradata`); every sort, filter, page and total is then SQL sent through that server's query tool, so the components and the MCP app work over data another MCP server holds, and its rows never pass through a model. MySQL and MariaDB are a new SQL dialect (`SqlDialect.MYSQL`): names in backticks, no `NULLS LAST`, months without `DATE_TRUNC`, and no median or percentile. SQL Server, Snowflake, BigQuery, Databricks and Oracle are dialects too, checked to parse and not yet run on a real system or reached by an engine. Run live against Postgres 16 (the reference Postgres MCP server), MariaDB 10.11 (a MySQL MCP server) and DuckDB (the MotherDuck server); the Teradata MCP server's tool list was read from the real server, and its answers are tested against a stand-in.
  
  The MCP server can take its one data source from the environment when there is no config file (`SURFACES_SOURCE_DIALECT`, `SURFACES_SOURCE_SERVER`, `SURFACES_SOURCE_SECRET`), for a plugin whose settings fill them in, and looks for a config in `.surfaces` in the home directory after the working directory, and every read-only tool now says that it is not destructive as well as that it only reads.

### Patch Changes

- Updated dependencies [dff523d]
- Updated dependencies [0f25721]
  - @surfaces-ui/engine-mcp@0.5.0
  - @surfaces-ui/sql@0.5.0
  - @surfaces-ui/proto@0.5.0
  - @surfaces-ui/seeds@0.5.0
  - @surfaces-ui/engine-datafusion@0.5.0
  - @surfaces-ui/engine-service@0.5.0
  - @surfaces-ui/engine-teradata@0.5.0
  - @surfaces-ui/pipelines@0.5.0
  - @surfaces-ui/agent@0.5.0
  - @surfaces-ui/data@0.5.0
  - @surfaces-ui/discovery@0.5.0
  - @surfaces-ui/engine@0.5.0
  - @surfaces-ui/engine-duckdb@0.5.0
  - @surfaces-ui/pipelines-dbt@0.5.0

## 0.4.0

### Patch Changes

- @surfaces-ui/seeds@0.4.0
  - @surfaces-ui/agent@0.4.0
  - @surfaces-ui/data@0.4.0
  - @surfaces-ui/discovery@0.4.0
  - @surfaces-ui/engine@0.4.0
  - @surfaces-ui/engine-datafusion@0.4.0
  - @surfaces-ui/engine-duckdb@0.4.0
  - @surfaces-ui/engine-service@0.4.0
  - @surfaces-ui/engine-teradata@0.4.0
  - @surfaces-ui/pipelines@0.4.0
  - @surfaces-ui/pipelines-dbt@0.4.0
  - @surfaces-ui/proto@0.4.0
  - @surfaces-ui/sql@0.4.0

## 0.3.0

### Patch Changes

- Updated dependencies [5f620c2]
  - @surfaces-ui/sql@0.3.0
  - @surfaces-ui/engine-service@0.3.0
  - @surfaces-ui/data@0.3.0
  - @surfaces-ui/engine-datafusion@0.3.0
  - @surfaces-ui/engine-teradata@0.3.0
  - @surfaces-ui/pipelines@0.3.0
  - @surfaces-ui/agent@0.3.0
  - @surfaces-ui/discovery@0.3.0
  - @surfaces-ui/pipelines-dbt@0.3.0
  - @surfaces-ui/seeds@0.3.0
  - @surfaces-ui/engine@0.3.0
  - @surfaces-ui/engine-duckdb@0.3.0
  - @surfaces-ui/proto@0.3.0

## 0.2.0

### Patch Changes

- Updated dependencies [caab7c1]
- Updated dependencies [7343db7]
  - @surfaces-ui/agent@0.2.0
  - @surfaces-ui/seeds@0.2.0
  - @surfaces-ui/data@0.2.0
  - @surfaces-ui/proto@0.2.0
  - @surfaces-ui/discovery@0.2.0
  - @surfaces-ui/engine-service@0.2.0
  - @surfaces-ui/pipelines@0.2.0
  - @surfaces-ui/pipelines-dbt@0.2.0
  - @surfaces-ui/sql@0.2.0
  - @surfaces-ui/engine@0.2.0
  - @surfaces-ui/engine-datafusion@0.2.0
  - @surfaces-ui/engine-duckdb@0.2.0
  - @surfaces-ui/engine-teradata@0.2.0

## 0.1.0

### Patch Changes

- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [5812a44]
  - @surfaces-ui/discovery@0.1.0
  - @surfaces-ui/seeds@0.1.0
  - @surfaces-ui/data@0.1.0
  - @surfaces-ui/agent@0.1.0
  - @surfaces-ui/engine-service@0.1.0
  - @surfaces-ui/pipelines@0.1.0
  - @surfaces-ui/pipelines-dbt@0.1.0
  - @surfaces-ui/sql@0.1.0
  - @surfaces-ui/engine-datafusion@0.1.0
  - @surfaces-ui/engine-teradata@0.1.0
  - @surfaces-ui/engine@0.1.0
  - @surfaces-ui/engine-duckdb@0.1.0
  - @surfaces-ui/proto@0.1.0
