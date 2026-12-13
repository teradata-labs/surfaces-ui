# @surfaces-ui/proto

## 0.9.0

No changes in this release.

## 0.8.0

### Minor Changes

- f37363d: Operations: how an app will save, change and delete records, with the server owning every write. `OperationService` (`operations.proto`) lists operations and runs one by id with arguments; a client never sends SQL, a table or an address. `Operations`, `memoryOperations`, `checkOperationArgs`, `OperationSpec` and `operationDefinitions` in `@surfaces-ui/data`: arguments are checked as form fields, `allow` decides the caller on the server, a `high` or `irreversible` operation answers `NEEDS_APPROVAL` and runs only with an answer whose digest matches exactly the arguments (and matching rows) it would run with, an expired, reused or changed approval is refused, an idempotency key runs once, and a run over "everyone who matches" is read again by the server and refused whole past its limit. Production needs no Surfaces server: the rules are one function, `createOperationHandler({ operations, store })` from the new entry `@surfaces-ui/data/server`, which imports no Connect, engine or dev server and runs in any Node or edge route handler over a small `OperationStore`; `memoryOperations` and the dev server both wrap it. For development, the dev server serves it from `operations` in `surfaces.config.ts` and logs every call to `<storeDir>/operations/runs.jsonl` without argument values; `connectOperations` reaches it from a browser. `approvalDigest` and `checkApproval` moved to `@surfaces-ui/data`; `@surfaces-ui/agent` exports the same names. The `run` action in a page and the approval dialog are not in this release.

## 0.7.0

No changes in this release.

## 0.6.0

No changes in this release.

## 0.5.0

### Minor Changes

- 0f25721: A database can be reached through its own MCP server. A source with `engine: "mcp"` names the server (a command to start, or an address) and the database behind it (`dialect`: `postgres`, `mysql`, `duckdb` or `teradata`); every sort, filter, page and total is then SQL sent through that server's query tool, so the components and the MCP app work over data another MCP server holds, and its rows never pass through a model. MySQL and MariaDB are a new SQL dialect (`SqlDialect.MYSQL`): names in backticks, no `NULLS LAST`, months without `DATE_TRUNC`, and no median or percentile. SQL Server, Snowflake, BigQuery, Databricks and Oracle are dialects too, checked to parse and not yet run on a real system or reached by an engine. Run live against Postgres 16 (the reference Postgres MCP server), MariaDB 10.11 (a MySQL MCP server) and DuckDB (the MotherDuck server); the Teradata MCP server's tool list was read from the real server, and its answers are tested against a stand-in.
  
  The MCP server can take its one data source from the environment when there is no config file (`SURFACES_SOURCE_DIALECT`, `SURFACES_SOURCE_SERVER`, `SURFACES_SOURCE_SECRET`), for a plugin whose settings fill them in, and looks for a config in `.surfaces` in the home directory after the working directory, and every read-only tool now says that it is not destructive as well as that it only reads.

## 0.4.0

No changes in this release.

## 0.3.0

No changes in this release.

## 0.2.0

### Minor Changes

- 7343db7: The rest of three issues from the Surfaces Studio pressure tests.
  
  - Series colours can be told apart with red-green colour blindness: any two of an order's first five now differ for those readers too, because the series hues no longer share one lightness (on light surfaces red is a crimson and green a forest green, pink and magenta are deeper; on dark surfaces green and teal are brighter). `HUES` holds the new steps and `RETIRED_HUES` the old; a saved theme using a named order is moved to them when read (`currentSeries`, `currentHue`). `checkSeries` warns about two of the first five that only colour blindness brings together.
  - A `Button` waits for loose inputs it names in `requires`: while one is missing or wrong it is marked unavailable, and a press sends nothing, says what is wrong beside each and moves to the first (`useInputCheck`, `useRequiredInputs` for your own renderers).
  - A `Form` field takes `visibleWhen: { field, equals }` (or `in`): it is asked for only while another field holds that value, and is not required and stored as null otherwise. `FormField.visible_when` in the contract, `fieldAsked` in `@surfaces-ui/data`, checked the same way by `checkSubmission`.
  - A folded `SideNav` keeps a slim strip for its menu button instead of floating over the page, so nothing needs to step aside for it (`--sf-sidenav-inset` is gone). Its drawer opens over the surface it is drawn in, not the window, when it is inside one, and it folds for a narrow surface as it does for a narrow window.

## 0.1.0

No changes in this release.
