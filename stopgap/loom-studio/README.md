# Loom Studio

A desktop app in which an agent builds small apps for one use (an account desk, a report builder, a deck generator) and leaves each behind as a folder that runs on its own. The agent is [Loom](https://github.com/teradata-labs/loom); the window and the apps are drawn with [Surfaces UI](https://github.com/teradata-labs/surfaces-ui).

**Status: early.** Only what is listed under "What exists" is built.

## What exists

- **The window** (`frontend/`): Build (a chat beside the live app) and a workbench with Data, Context, Services and History. It runs over a sample project held in the page, with an agent whose one turn is scripted, and says so on screen. Screenshots of that run are in `screenshots/`.
- **Studio's contract** (`proto/studio/v1/studio.proto`) with generated Go (`gen/`) and TypeScript (`frontend/src/gen`), and Go for the Surfaces UI contracts (`gensurfaces/`).
- **The project store** (`internal/project`), with tests. A project is one folder: `studio.json`, `app.json`, `versions/`, `changes/` (numbered `.sql` files that build the database again), `operations.json`, `context.md`, `services/` and `data/app.duckdb`.

## Planned, not built

- The Go process: Surfaces UI's query, catalog, source and operation services over DuckDB, so the window and every app read real data.
- The builder tools Loom reaches over MCP: look at tables, change the database, attach another database, write the app, define operations, write and run services in Go or Python.
- Starting or finding a Loom server, and the chat talking to it.
- The Wails shell, export of a project as a folder with a container file, and deploying it.

## How it is meant to work

- **An app is a document, not generated code.** The agent sends a Surfaces UI app document; it is checked against the component catalog and the data before it is kept, and every kept version can be restored. A service in Go (or Python, when a library needs it) is for what a document cannot do.
- **Loom is beside Studio, not inside it.** Studio offers its tools to Loom as an MCP server and talks to Loom over its HTTP gateway.
- **Every change to the database is kept as a statement**, so the database can be built again where the app is left.
- **Notes for agents are part of the project**: what the app is for, what its words mean and the rules to keep.

## Run it

```bash
cd frontend
pnpm install
pnpm dev          # the window over the sample project, http://localhost:5230
```

```bash
go test ./...     # the project store
scripts/gen.sh    # regenerate code from the contracts (see the script for what it needs)
```
