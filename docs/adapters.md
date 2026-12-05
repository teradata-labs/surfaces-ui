# Running on your own backend: the adapters

Nothing an app needs in production requires a Surfaces UI server. Every service the components and the app shell use is an interface. You implement each one over the backend you already have: a REST or GraphQL API, a Next.js route or server action, a serverless function, Supabase or a warehouse. Our packages are reference implementations of those interfaces. The dev server (`pnpm serve`) is a development tool.

This page lists the interfaces, says how much work each is, and says what an agent needs to read to write one for you.

## Is an adapter just a mapping?

Mostly, yes. Each interface is a small set of methods, and every request and reply is a protobuf message from `proto/surfaces/v1`. Writing one usually means mapping your backend's calls and shapes onto those messages. In TypeScript the messages are generated in `@surfaces-ui/proto`. Over HTTP they can travel as protobuf JSON (`toJson` and `fromJson` from `@bufbuild/protobuf`), which any server language can read without our code.

There are three things a mapping alone won't cover:

1. **A `DataSource` does query work, not only mapping.** Components send a `ViewQuery` (filters, sorts, the columns wanted, grouping, aggregates and the page of rows), and expect back only that window of rows. Your backend has to apply it (rule 2: never in the browser). How hard that is depends on what you have:
   - **You have SQL.** Run `@surfaces-ui/engine-service` inside your own server, or call `@surfaces-ui/sql` to rewrite the base SQL in your dialect, Teradata included. This is the least work.
   - **You have a fixed REST API.** Translate the parts of `ViewQuery` it supports into its parameters. Answer anything it can't do with an error that says so, never with rows filtered in the browser.
   - **You have files and no server.** Use `@surfaces-ui/datasource-duckdb-wasm` in the page.
2. **Some rules aren't in the protos.** These hold for every adapter:
   - queries are read-only;
   - filter values are bound as parameters, never pasted into SQL;
   - only the requested window of rows is returned;
   - credentials stay on the server;
   - errors come back in the shape the interface's comment gives;
   - a stream comes in its stated order: one header, then batches, then one footer.

   They're written in the interface's doc comments, in this page, and in [the own-backend recipe](recipes/own-datasource.md).
3. **Writes keep their safety rules on the server.** Operations have their checks in one function you call from your own handler (`createOperationHandler` in `@surfaces-ui/data/server`): arguments checked, approval tied to the exact arguments, a request run only once, a run log with no values in it. You call that function, so you don't rewrite the rules. The page's side takes whatever `Operations` you give it and trusts none of it: it recomputes the digest of what it is about to show before it offers approval. See [the operations plan](plans/operations.md) and [the recipe](recipes/own-operations.md).

## The interfaces

Implement only what the parts you use need. A read-only dashboard needs one `DataSource`, and nothing else.

| Interface | Package | Used by | Contract | Reference to copy | Ours |
|---|---|---|---|---|---|
| `DataSource` | `@surfaces-ui/data` | Every data component: grids, charts, metrics, filters, the SQL editor, schema browsing | `QueryService` (`query.proto`), `CatalogService` (`catalog.proto`), `SourceService` (`source.proto`) | `memoryDataSource`, the [own-backend recipe](recipes/own-datasource.md) | `@surfaces-ui/client-connect`, `@surfaces-ui/datasource-duckdb-wasm`, the connected page script |
| `Forms` | `@surfaces-ui/data` | `Form` when the backend keeps its submissions | `FormService` (`forms.proto`) | `memoryForms` | `fileForms` on the dev server, the Connect client |
| `Operations` | `@surfaces-ui/data` | The `run` action: saving, changing and deleting records | `OperationService` (`operations.proto`) | `memoryOperations`, the [own-operations recipe](recipes/own-operations.md) | The portable handler, which the dev server wraps; `connectOperations` |
| `AgentBackend` | `@surfaces-ui/agent` | Chat, agent-drawn components, generating pages and apps | `AgentService` (`agent.proto`) | `scriptedAgent` | `@surfaces-ui/agent-anthropic`, `agent-openai` (any OpenAI-compatible endpoint), `agent-loom` |
| `StateStorage` | `@surfaces-ui/data` | Everything kept between visits: chat threads, theme, layouts, the surface library | Text in, text out, by key (no proto) | `memoryStorage`, `browserStorage` | |
| `SurfaceLibrary` | `@surfaces-ui/data` | Saved pages and apps, with versions | The surface messages in `view.proto` | `memorySurfaceLibrary` | `fileSurfaceLibrary` |
| `Discovery` | `@surfaces-ui/data` | Search, descriptions and context packs for agents | `DiscoveryService`, `ContextService` (`discovery.proto`) | `memoryDiscoveryStore` | `@surfaces-ui/discovery` |
| `Pipelines` | `@surfaces-ui/data` | Pipeline views (optional) | `PipelineService` (`pipeline.proto`) | `memoryPipelines` | `@surfaces-ui/pipelines`, `pipelines-dbt` |
| `Engine` | `@surfaces-ui/engine` | Only if you run our `engine-service` and need a database we don't support | TypeScript interface; `engine-service` puts the protos on top | the DuckDB adapter | DuckDB, Teradata, DataFusion, a database's MCP server |
| A catalog and its renderers | `@surfaces-ui/document`, `@surfaces-ui/runtime` | Drawing documents with your own component library | `defineCatalog` (Zod) and a renderer for each component | the [own-components recipe](recipes/own-components.md) | `@surfaces-ui/spec`'s catalogs and renderers |

Where the app gets each one:
- providers from `@surfaces-ui/components`: `DataSourceProvider`, `FormsProvider`, `DiscoveryProvider` and `PipelinesProvider`;
- `AppView` and `SurfaceView` take the catalog and renderers; `AppView` and `mountApp` take `operations`, and a surface outside an app uses `operationRunner(operations, options)` as its `onAction`;
- the chat hooks take the agent;
- each part that keeps something takes a `StateStorage`.

## What to give an agent that writes an adapter

An agent can work out an adapter from the repository alone. Point it at these, in this order:

1. **The TypeScript interface:** its doc comments give the rules (for example `packages/data/src/datasource.ts`).
2. **The proto file for the service:** every message and field has a comment (for example `proto/surfaces/v1/query.proto`).
3. **The in-memory implementation:** it's small, it runs, and it's what the tests use (for example `packages/data/src/memory.ts`).
4. **A recipe that does it over HTTP:** [own-backend](recipes/own-datasource.md), and for UI [own-components](recipes/own-components.md).
5. **This page,** for the rules that apply to every adapter.

Then have it describe your backend: its endpoints, or its schema and its SQL dialect. Ask it to write the adapter and test it against the same cases the in-memory one passes.

**Not built yet: a shared conformance suite.** There's no single `checkDataSource(adapter)` (or the same for each interface) that runs the library's expectations against any adapter and names what's wrong. That would make "an agent writes it, then proves it" one command. Until it exists, an adapter is checked by its own tests and by running the app.

## What still needs a server

A browser can't be trusted with secrets or with deciding a write is allowed. So these need a server of some kind. It can be your own existing app, never one of ours:

- a `DataSource` over a database that needs credentials;
- an `AgentBackend` that holds a model key;
- `Operations`, whose checks must run where the person can't change them.

A page that reads public files (DuckDB in the page), or a database through a connector its host already holds (the connected page script), needs no server at all.
