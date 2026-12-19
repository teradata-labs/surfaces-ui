# `packages/dev-server`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

A source can be a database reached through its own MCP server (`engine: "mcp"`, `McpSourceConfig` in `config.ts`); the rules for it are in [packages/engine-mcp/AGENTS.md](../engine-mcp/AGENTS.md), and `src/mcp-source.test.ts` runs the whole stack through one when `SURFACES_TEST_MCP_POSTGRES` or `SURFACES_TEST_MCP_DUCKDB` is set.

| Path | What it is |
|---|---|
| `packages/dev-server` | Connect server implementing the services over engines; `surfaces.config.ts` loader; `surfaces-dev` CLI and the headless `surfaces-pipelines` CLI; `filePipelineStore` and `fileRunStore`. Keeps query results (`storedResults`) so views of one query do not run it again, and reports where in the SQL an error is. |


## A source from settings (`configFromEnv`)

For a host with no project folder (a plugin's settings screen): a database type, the command or address of that database's MCP server, and a connection string handed over by name.

- **A desktop app starts this process without a shell's PATH**, so `uvx` alone is not found though it is installed. `findProgram` looks on PATH and then in `/opt/homebrew/bin`, `/usr/local/bin`, `~/.local/bin`, `~/.cargo/bin` and beside Node; those folders also go on the PATH the server's own children get. A program in none of them is an error that names the install command (`missingProgram`).
- **The database type is worked out, and asked for only when it cannot be** (`dialectFrom`): from the server's command (`teradata-mcp-server`, `server-postgres`, `mcp-server-motherduck`) and then from the scheme of the connection string (`mysql://`), of which only the part before `://` is read. A typed one wins and is read loosely ("PostgreSQL", "Teradata Vantage", "MariaDB"), because a desktop extension's form has no list to pick from. Asked by the first person to fill that form in: "should that be a list or freeform?" The answer was neither.
- **No database gets a default server, and there are no host, user and password settings.** Both were written and removed (28 November 2026): they made this optional route easier while the product moved to pages that read through a connector the person already has (`plugins/AGENTS.md`).
- `@surfaces-ui/embedder-local` is a development dependency here, not an optional one: installed by default it added about 735 MB to every `npx` of the MCP server. `discovery.embedder: "local"` without it warns with the install command and searches by keyword.

## Operations (`operations` in `surfaces.config.ts`)

- **This is one implementation, for development. Production needs no Surfaces server:** a team runs the portable handler, `createOperationHandler` from `@surfaces-ui/data/server`, in its own backend (the own-operations recipe).
- `OperationService` is served from `operations` in the config (`OperationConfig`, which is `OperationSpec` from `@surfaces-ui/data`). `fileOperations` is `createOperationHandler` over `fileOperationStore`; every check is the handler's and nothing is checked a second way here. The rules are in [packages/data/AGENTS.md](../data/AGENTS.md).
- **The run log is `<storeDir>/operations/runs.jsonl`**, one line a call (refusals and bad arguments included), appended, read back for `ListOperationRuns`. It holds no argument value, and `stores.test.ts` reads the file to prove it. A failing operation prints only the error's kind to the console, never its message.
- **There is no sign-in.** `ctx.actor` is undefined unless the config gives `operationActor(headers)`; an operation whose `allow` needs an actor is refused and the reply says nobody is signed in. `operationActor` is where a host's own session check goes; the request body is never asked who is calling.
- A run over `matching` reads its rows through this server's own data source, so the read-only check applies to it.
- Idempotency keys and waiting approvals are in memory: a restart forgets them, so a retry after a restart can run twice. A real server keeps both in its store.
- The repo's own `surfaces.config.ts` has three sample operations (`add-order-note`, `clear-order-notes`, `flag-orders`) that change only this process's memory.

## Conformance

`src/conformance.test.ts` runs the adapter conformance suite (`@surfaces-ui/data/conformance`) through the Connect client against this server on DuckDB (the fixture as a CSV table), and on `fileForms`, `fileOperations` and `fileSurfaceLibrary`, both over Connect and directly. It found that `fileForms` listed submissions made within one millisecond oldest first: a file holds its newest line last, so each form's lines are reversed before the sort by time.

## Live Teradata runs

- **How the live tests reach Teradata is in one place, `src/test-support/teradata.ts`** (`teradataLive`, `teradataLiveEngine`): the `teradatasql` driver when `SURFACES_TEST_TERADATA_HOST` is set, else Query Service from `SURFACES_TEST_TERADATA`. `test-support` is left out of the build (`tsconfig.build.json`); never import it from code that ships.
- `conformance.test.ts` runs the DataSource checks on Teradata when `SURFACES_TEST_TERADATA_DATABASE` also names a database holding the fixture. The engine is read-only, so the fixture and the retail sample are loaded beforehand by `scripts/teradata-load.mjs`, through the driver.
- `scripts/teradata-readiness.sh` runs every live Teradata step in order (load, driver suite, conformance, Query Service, the Teradata MCP server, the template app through `validateAppData`, timings, and with `--eval` the app eval) and writes `.surfaces/readiness/<time>/summary.md`. A vitest step whose tests all skipped is reported as "ran nothing", not passed.
