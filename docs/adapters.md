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
3. **Writes keep their safety rules on the server.** Operations, once built, will have their checks in one function you call from your own handler: arguments checked, approval tied to the exact arguments, a request run only once, a run log with no values in it. You call that function, so you don't rewrite the rules. See [the operations plan](plans/operations.md).

## The interfaces

Implement only what the parts you use need. A read-only dashboard needs one `DataSource`, and nothing else.

| Interface | Package | Used by | Contract | Reference to copy | Ours |
|---|---|---|---|---|---|
| `DataSource` | `@surfaces-ui/data` | Every data component: grids, charts, metrics, filters, the SQL editor, schema browsing | `QueryService` (`query.proto`), `CatalogService` (`catalog.proto`), `SourceService` (`source.proto`) | `memoryDataSource`, the [own-backend recipe](recipes/own-datasource.md) | `@surfaces-ui/client-connect`, `@surfaces-ui/datasource-duckdb-wasm`, the connected page script |
| `Forms` | `@surfaces-ui/data` | `Form` when the backend keeps its submissions | `FormService` (`forms.proto`) | `memoryForms` | `fileForms` on the dev server, the Connect client |
| `Operations` (being built) | `@surfaces-ui/data` | The `run` action: saving, changing and deleting records | `OperationService` (`operations.proto`) | `memoryOperations` | The portable handler, which the dev server wraps |
| `AgentBackend` | `@surfaces-ui/agent` | Chat, agent-drawn components, generating pages and apps | `AgentService` (`agent.proto`) | `scriptedAgent` | `@surfaces-ui/agent-anthropic`, `agent-openai` (any OpenAI-compatible endpoint), `agent-loom` |
| `StateStorage` | `@surfaces-ui/data` | Everything kept between visits: chat threads, theme, layouts, the surface library | Text in, text out, by key (no proto) | `memoryStorage`, `browserStorage` | |
| `SurfaceLibrary` | `@surfaces-ui/data` | Saved pages and apps, with versions | The surface messages in `view.proto` | `memorySurfaceLibrary` | `fileSurfaceLibrary` |
| `Discovery` | `@surfaces-ui/data` | Search, descriptions and context packs for agents | `DiscoveryService`, `ContextService` (`discovery.proto`) | `memoryDiscoveryStore` | `@surfaces-ui/discovery` |
| `Pipelines` | `@surfaces-ui/data` | Pipeline views (optional) | `PipelineService` (`pipeline.proto`) | `memoryPipelines` | `@surfaces-ui/pipelines`, `pipelines-dbt` |
| `Engine` | `@surfaces-ui/engine` | Only if you run our `engine-service` and need a database we don't support | TypeScript interface; `engine-service` puts the protos on top | the DuckDB adapter | DuckDB, Teradata, DataFusion, a database's MCP server |
| A catalog and its renderers | `@surfaces-ui/document`, `@surfaces-ui/runtime` | Drawing documents with your own component library | `defineCatalog` (Zod) and a renderer for each component | the [own-components recipe](recipes/own-components.md) | `@surfaces-ui/spec`'s catalogs and renderers |

Where the app gets each one:
- providers from `@surfaces-ui/components`: `DataSourceProvider`, `FormsProvider`, `DiscoveryProvider` and `PipelinesProvider`;
- `AppView` and `SurfaceView` take the catalog and renderers (and, once built, operations);
- the chat hooks take the agent;
- each part that keeps something takes a `StateStorage`.

## What to give an agent that writes an adapter

An agent can work out an adapter from the repository alone. Point it at these, in this order:

1. **The TypeScript interface:** its doc comments give the rules (for example `packages/data/src/datasource.ts`).
2. **The proto file for the service:** every message and field has a comment (for example `proto/surfaces/v1/query.proto`).
3. **The in-memory implementation:** it's small, it runs, and it's what the tests use (for example `packages/data/src/memory.ts`).
4. **A recipe that does it over HTTP:** [own-backend](recipes/own-datasource.md), and for UI [own-components](recipes/own-components.md).
5. **This page,** for the rules that apply to every adapter.

6. **The conformance suite,** below: it is how the adapter is proved.

Then have it describe your backend: its endpoints, or its schema and its SQL dialect. Ask it to write the adapter, run the suite on it, and fix what the suite names until nothing fails.

## Prove an adapter: the conformance suite

`@surfaces-ui/data/conformance` has one call per interface. Each runs the library's expectations against any adapter and returns a report of checks that passed, failed or were skipped, each with a plain reason. A failure says what was sent, what was expected and what came back:

```
FAIL filter.between  BETWEEN keeps rows from the first value to the second, both included
     Sent a ViewQuery with filters [quantity BETWEEN 3, 12]. Expected 7 rows with id [1, 4, 5, 6, 7, 9, 12];
     got 12 rows with id [1, 2, 3, ...]. The backend must apply every filter itself and return only the rows that match.
```

It imports no test runner, no engine and no server, so it runs in a test, in a script and in a browser. UI packages never import it.

| Call | What the backend needs first | What it checks |
|---|---|---|
| `checkDataSource(source, { sourceId })` | The standard fixture table, `conformance_items` (below) | Every `FilterOperator`, sorts with null order, the columns asked for, grouping and aggregates, paging and that only the window comes back, values bound and not pasted, the stream's order, counts that agree with `execute`, abort and cancel, the shape of an error, read-only, and that the catalog agrees with `execute`'s columns |
| `checkOperations(client, { anonymous, other })` | `createOperationHandler({ operations: conformanceOperations(), store: yours })` behind your route | Each `OperationStatus`, taken from the handler's own tests: arguments by field, `allow`, approval tied to the digest and used once, idempotency keys, and a run log with no argument value. `client` is the page's client for a signed-in person; `anonymous` and `other` are the same client with nobody, and with a second person |
| `checkForms(forms)` | The form `conformanceForm` | Definitions served whole, values stored as checked, errors by field with nothing stored, one submission per idempotency key, newest first |
| `checkStateStorage(storage)` | Nothing | Text in, the same text out, by key |
| `checkSurfaceLibrary(library)` | Nothing | Versions, `StaleSurfaceError`, lists by kind and tags, delete |
| `checkAgentBackend(agent, { failing })` | A model that answers (about six short turns) | A turn ends with one `done` or `error`, events are well formed, the session id is kept, abort, and a failure arrives as an `error` event |

`Discovery` and `Pipelines` have no suite yet.

### The fixture

`checkDataSource` needs a table whose every row it knows. The standard one is `conformance_items`: twelve rows and six columns (`id`, `name`, `category`, `quantity`, `price`, `added`), with nulls, and with names that are probes: a quote, a condition that is always true if pasted into SQL, LIKE's wildcards, and a second statement. Load it once:

- `conformanceFixtureSql("duckdb" | "postgres" | "teradata")` gives the `CREATE TABLE` and `INSERT` statements, as a list to run in order (a name holds a semicolon, so do not join and split them);
- `conformanceFixtureCsv()` gives the same rows as CSV with a header line, a null as an empty field;
- `conformanceRows` is the rows as objects, for a backend you fill from code.

A backend that cannot load a table names one it already has: `fixture: { table, rows, columns: { key, text, group, number, date? } }`, with every row of that table and which column plays which part.

### Run it

```ts
import { checkDataSource, formatReport } from "@surfaces-ui/data/conformance";

const report = await checkDataSource(myDataSource, { sourceId: "shop", dialect: "postgres" });
console.log(formatReport(report));
process.exitCode = report.ok ? 0 : 1;
```

In a test runner, one test per check, so a broken rule shows by name. Neither runner is imported by the suite: hand its functions in.

```ts
// Vitest
import { beforeAll, describe, it } from "vitest";
import { checkDataSource, dataSourceChecks, vitestConformance } from "@surfaces-ui/data/conformance";
vitestConformance({ beforeAll, describe, it }, "my data source", dataSourceChecks, () => checkDataSource(myDataSource, { sourceId: "shop" }));

// node:test
import { before, describe, it } from "node:test";
import { nodeTestConformance } from "@surfaces-ui/data/conformance";
nodeTestConformance({ before, describe, it }, "my data source", dataSourceChecks, () => checkDataSource(myDataSource, { sourceId: "shop" }));
```

`assertConformance(report)` throws with every failure's reason, for a runner that wants one test.

### What a backend cannot do

A fixed REST API may have no grouping, or no "ends with". The rule is that the adapter refuses in words (it throws an `Error` whose message says what the backend cannot do) and never answers with rows the browser would have to finish. Tell the suite with `unsupported`, as check ids or a group's prefix:

```ts
await checkDataSource(mine, { sourceId: "shop", unsupported: ["group", "count.grouped", "filter.ends-with"] });
```

Each is still tried. A refusal with a message is then a skip; an answer with wrong rows is still a failure. `only: ["filter", "page"]` runs part of the suite while you work.

### What it does and does not prove

The suite only reads through a `DataSource`: the two statements it sends that are not queries (`DELETE ... WHERE 1 = 0`, and two statements in one) change nothing even on a backend that wrongly runs them. `checkForms`, `checkOperations` and `checkSurfaceLibrary` write: submissions to the conformance form, runs of the conformance operations, and two surfaces that are deleted at the end.

It does not check time travel, cursors, buckets, samples, medians and percentiles, derived measures, `listFiles`, a run over `matching`, or how fast anything is. It cannot see whether credentials stay on the server. Passing means the adapter keeps the rules listed above on this fixture; it is not a test of your own data.

Every implementation this repository ships is run through it in its own tests; the results are in [docs/plans/evidence/conformance](plans/evidence/conformance/README.md).

## What still needs a server

A browser can't be trusted with secrets or with deciding a write is allowed. So these need a server of some kind. It can be your own existing app, never one of ours:

- a `DataSource` over a database that needs credentials;
- an `AgentBackend` that holds a model key;
- `Operations`, whose checks must run where the person can't change them.

A page that reads public files (DuckDB in the page), or a database through a connector its host already holds (the connected page script), needs no server at all.
