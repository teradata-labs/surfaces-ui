# `apps/studio`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Path | What it is |
|---|---|
| `apps/studio` | Studio: a desktop app in which an agent (Loom) builds small apps for one use, such as an account desk or a report builder, and leaves each behind as a folder that runs on its own. A Go process and a window drawn with Surfaces UI. |

**Most of this is not built.** What exists on 7 December 2026:

- `proto/studio/v1/studio.proto`: what the window asks of its own Go process (projects, app versions, a watch stream, checks, notes, services, changes, export). It is a second module in the root `buf.yaml`; the root `buf.gen.yaml` reads only `proto/`, so Studio's messages never reach `@surfaces-ui/proto`.
- `gen/`: Go for Studio's contract and for every Surfaces UI contract (`buf.gen.yaml` here, managed mode gives the Go package names; needs `protoc-gen-go` and `protoc-gen-connect-go` on the path). `frontend/src/gen`: TypeScript for Studio's contract only. `pnpm --filter @surfaces-ui/studio gen` writes both.
- `internal/project`: the project store, with tests (`go test ./...`). A project is one folder: `studio.json`, `app.json`, `versions/`, `changes/` (numbered `.sql` files that build the database again), `operations.json`, `context.md`, `services/`, `data/app.duckdb`. A project id is checked against a pattern before it becomes a path.
- `frontend/`: the window (`Studio.tsx`): Build (the chat beside the live app, drawn by `AppView` and checked with `parseApp` and `validateApp` before it is drawn) and the workbench areas Data, Context, Services and History. It talks to a `Backend` (`backend.ts`). The only one written is `sampleBackend` (`sample.ts`): rows in the page, an agent whose one turn is scripted, and made-up services and changes. The window says "Sample project · scripted agent" while that is so. Run in Chromium at 1440 by 900 with no console errors; `screenshots/` are from that run. No browser test, no axe run, and phone width was not looked at.

Not built: the Go server, the DuckDB engine behind `QueryService`, `CatalogService` and `SourceService`, operations, the builder tools Loom reaches over MCP, starting or finding a Loom server, services, export, the Wails shell, and a `Backend` over the Go process.

## Decisions so far

- **An app is an `AppDocument`, not generated React.** The agent sends the whole document with `write_app`; services in Go or Python are for what a document cannot do.
- **Loom reaches Studio's tools as an MCP server** and Studio reaches Loom over its HTTP gateway (`@surfaces-ui/agent-loom`), so nothing of Loom is in this repository (rule 7).
- **Documents are checked in the window**, because the catalog and its validation are TypeScript: the Go process sends `CheckRequested` on the watch stream and waits for `AnswerCheck`.
- **One source, `app`, per project**: its DuckDB file; a database attached to it is a further catalog of the same source.
- The in-memory source reads whole tables only (`SELECT * FROM t`), so every query in the sample app is one.
- A cloud session has no WebKit or GTK libraries, so a Linux Wails window cannot be linked there.
