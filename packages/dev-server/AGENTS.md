# `packages/dev-server`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

A source can be a database reached through its own MCP server (`engine: "mcp"`, `McpSourceConfig` in `config.ts`); the rules for it are in [packages/engine-mcp/AGENTS.md](../engine-mcp/AGENTS.md), and `src/mcp-source.test.ts` runs the whole stack through one when `SURFACES_TEST_MCP_POSTGRES` or `SURFACES_TEST_MCP_DUCKDB` is set.

| Path | What it is |
|---|---|
| `packages/dev-server` | Connect server implementing the services over engines; `surfaces.config.ts` loader; `surfaces-dev` CLI and the headless `surfaces-pipelines` CLI; `filePipelineStore` and `fileRunStore`. Keeps query results (`storedResults`) so views of one query do not run it again, and reports where in the SQL an error is. |


## A source from settings (`configFromEnv`)

For a host with no project folder (a plugin's settings screen). The rules, each from a real failed setup:

- **Teradata needs no server named.** `DEFAULT_SERVER` gives `uvx teradata-mcp-server`. Other databases have no one MCP server everyone uses, so theirs must be named, and the error says so.
- **A person has a host, a user name and a password, not a URI.** `SURFACES_SOURCE_HOST`, `_USER`, `_PASSWORD` and `_DATABASE` are made into the connection string (`connectionString`): the password and user name escaped, the database's usual port unless one is given, and for Teradata the person's own database when none is named. A whole string in `SURFACES_SOURCE_SECRET` wins.
- **A desktop app starts this process without a shell's PATH**, so `uvx` alone is not found though it is installed. `findProgram` looks on PATH and then in `/opt/homebrew/bin`, `/usr/local/bin`, `~/.local/bin`, `~/.cargo/bin` and beside Node; those folders also go on the PATH the server's own children get. A program in none of them is an error that names the install command (`missingProgram`).
- `@surfaces-ui/embedder-local` is a development dependency here, not an optional one: installed by default it added about 735 MB to every `npx` of the MCP server. `discovery.embedder: "local"` without it warns with the install command and searches by keyword.
