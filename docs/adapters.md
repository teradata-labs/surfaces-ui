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
| `Discovery` | `@surfaces-ui/data` | Search, descriptions and context packs for agents | `DiscoveryService`, `ContextService` (`discovery.proto`) | `createDiscovery({ dataSource })` in `@surfaces-ui/discovery`, which works over any `DataSource` | `@surfaces-ui/discovery`; `connectDiscovery` |
| `Semantics` | `@surfaces-ui/data` | Semantic models: `Explorer` and `ReportBuilder` given a `model`, `SemanticModelEditor` (optional) | `SemanticService` (`semantic.proto`) | `memorySemantics` | The dev server, one JSON file per model; `connectSemantics` |
| `Alerts` | `@surfaces-ui/data` | `AlertList`, `AlertEditor` (optional) | `AlertService` (`alerts.proto`) | `memoryAlerts`; call `checkAlert(rule, dataSource)` from your own scheduler and send your own notifications | None yet: no dev server or Connect implementation |
| `Lineage` | `@surfaces-ui/data` | `ColumnLineageView` (optional; `ColumnLineage` takes plain data and needs none) | `LineageService` (`lineage.proto`) | `memoryLineage`; answer from the lineage you already hold, with `sliceColumnLineage(lineage, table, column, options)` if you hold the whole graph | None yet: no dev server or Connect implementation |
| `Pipelines` | `@surfaces-ui/data` | Pipeline views (optional) | `PipelineService` (`pipeline.proto`) | `memoryPipelines` | `@surfaces-ui/pipelines`, `pipelines-dbt` |
| `Engine` | `@surfaces-ui/engine` | Only if you run our `engine-service` and need a database we don't support | TypeScript interface; `engine-service` puts the protos on top | the DuckDB adapter | DuckDB, Teradata, DataFusion, a database's MCP server |
| A catalog and its renderers | `@surfaces-ui/document`, `@surfaces-ui/runtime` | Drawing documents with your own component library | `defineCatalog` (Zod) and a renderer for each component | the [own-components recipe](recipes/own-components.md) | `@surfaces-ui/spec`'s catalogs and renderers |

Where the app gets each one:
- providers from `@surfaces-ui/components`: `DataSourceProvider`, `FormsProvider`, `DiscoveryProvider`, `PipelinesProvider` and `SemanticsProvider`;
- `AppView` and `SurfaceView` take the catalog and renderers; `AppView` and `mountApp` take `operations`, and a surface outside an app uses `operationRunner(operations, options)` as its `onAction`; a page's `record` and a `RecordForm` read through the same `DataSource` (two rows at most, the key as a filter) and save through the same `Operations`, from which the form also asks `getOperation` for its fields;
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

`Discovery`, `Pipelines`, `Semantics`, `Alerts` and `Lineage` have no suite yet.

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

In TypeScript, `node:test`'s own `it` does not fit the type the suite asks for (its body must return nothing). Until that is fixed, hand it in wrapped: `it: (name, body) => it(name, async (t) => void (await body(t)))`. Plain JavaScript and Vitest need nothing.

`assertConformance(report)` throws with every failure's reason, for a runner that wants one test.

### The checks, by group

A check's id is its group, a dot and a name (`filter.between`). `dataSourceChecks` lists them all with their titles. The groups of `checkDataSource`:

| Group | Checks |
|---|---|
| `methods` | `required`, `optional` |
| `fixture` | `rows`: the base query returns the fixture's rows, every column and value |
| `stream` | `order`, `header`, `footer`, `batch-rows`, `empty` |
| `filter` | `eq`, `neq`, `lt`, `lte`, `gt`, `gte`, `in`, `not-in`, `between`, `contains`, `starts-with`, `ends-with`, `is-null`, `is-not-null`, `and`, `date`, `missing-column` |
| `bind` | `probes`, `in`, `wildcards`, `wrong-type` |
| `sort` | `asc-nulls-last`, `asc-nulls-first`, `desc-nulls-last`, `desc-nulls-first`, `several`, `missing-column` |
| `columns` | `subset`, `missing` |
| `group` | `count`, `sum-avg`, `min-max`, `count-distinct`, `none`, `filter-first` |
| `page` | `first`, `offset`, `walk`, `past-end`, `with-filter` |
| `count` | `all`, `filtered`, `ignores-page`, `grouped` |
| `abort`, `cancel` | `abort.before`, `abort.during`, `abort.count`, `cancel.unknown` |
| `error` | `unknown-table`, `syntax` |
| `readonly` | `write`, `several` |
| `catalog` | `sources`, `tables`, `describe`, `missing-table`, `browse`, `explain`, `test-source` |

Two skip by themselves, with no `unsupported` entry: `catalog.explain` when `explain` rejects with a message (a backend with no plan says so), and `catalog.test-source` when the adapter has no `testSource`.

The options of `checkDataSource`: `sourceId`; `fixture` and `baseSql` (default `SELECT * FROM conformance_items`); `catalog` and `schema`, where the table is in a source that has several; `dialect` and `subject`, which only name the run in the report; and, as for every suite, `unsupported`, `only`, `timeoutMs` (30 seconds a check) and `onResult`.

### What a backend cannot do

A fixed REST API may have no grouping, or no "ends with". The rule is that the adapter refuses in words (it throws an `Error` whose message says what the backend cannot do) and never answers with rows the browser would have to finish. Tell the suite with `unsupported`, as check ids or a group's prefix:

```ts
await checkDataSource(mine, { sourceId: "shop", unsupported: ["group", "count.grouped", "filter.ends-with"] });
```

Each is still tried. A refusal with a message is then a skip; an answer with wrong rows is still a failure. `only: ["filter", "page"]` runs part of the suite while you work.

A test runner shows a skipped test without its reason. To read the reasons, print `formatReport(report)`, or write the report to a file from the function that makes it.

### What the interface leaves to you

Things an adapter's author has to decide, and what the suite accepts. An agent that wrote an adapter from this page had to guess each of them.

- **The base query, on a backend with no SQL.** Components send `SELECT * FROM <table>` as `base_sql`, and the suite does too. Accept that form (a name may be quoted, or have a catalog and schema in front), read the table's name from it, and refuse anything else with an error. That is also what makes such an adapter read-only.
- **Building the result.** Make an Arrow `Table` with a type for each column, also when there are no rows, and frame it with `encodeTable(table, request.batchRows)` from `@surfaces-ui/data`: its `schema` goes in the header's `arrowSchema` and each of its `batches` in a batch part. `header.columns` has one entry per column, in the same order, and `header.queryId` echoes the request's.
- **Errors.** Throw an `Error` with a message a person can read. `QueryError` from `@surfaces-ui/data` adds a `code` (`SYNTAX`, `NOT_READ_ONLY`, `MULTIPLE_STATEMENTS`, `UNKNOWN_COLUMN`, `PERMISSION`, `TIMEOUT`, `CANCELLED`, `ENGINE`; empty when unknown) and the `line` and `column` in the SQL, so an editor can mark the place. For what the backend cannot do there is no code of its own: `ENGINE` and a plain sentence.
- **A filter on a column the rows do not have.** Reject it, or leave it out and add a notice with the code `FILTER_COLUMN_MISSING` to the header. Never return the rows unfiltered with nothing said. A sort or a column that is not there is rejected.
- **A sort that does not say.** A direction left unspecified is ascending, in every implementation here. Null order left unspecified is the backend's own; the suite always says which.
- **Text operators.** `CONTAINS`, `STARTS_WITH` and `ENDS_WITH` ignore case, and `%` and `_` in the value are text. Whether `EQ` on text folds case is the backend's own collation, and is not checked.
- **A null** matches only `IS_NULL`: it is never equal, unequal, in or not in anything.
- **`count`** applies the filters and the grouping and ignores the sort and the page. The footer's `totalRowsReturned` is the rows in that stream, not the rows that match.
- **Abort and cancel.** An aborted signal makes the call throw (any error; `fetch`'s own `AbortError` will do), and a stream stops handing over parts. `cancel` of a query that is not running answers `{ cancelled: false }`.
- **A backend with no catalogs or schemas** returns one of each under any name, or an empty list. `listSnapshots` answers an empty list where there is no time travel. `listTables` applies `search` itself.

### What it does and does not prove

The suite only reads through a `DataSource`: the two statements it sends that are not queries (`DELETE ... WHERE 1 = 0`, and two statements in one) change nothing even on a backend that wrongly runs them. `checkForms`, `checkOperations` and `checkSurfaceLibrary` write: submissions to the conformance form, runs of the conformance operations, and two surfaces that are deleted at the end.

It does not check time travel, cursors, buckets, samples, medians and percentiles, derived measures, `listFiles`, a run over `matching`, or how fast anything is. It cannot see whether credentials stay on the server. Passing means the adapter keeps the rules listed above on this fixture; it is not a test of your own data.

These are run through it in their own tests: the in-memory implementations, the dev server over DuckDB (and over Postgres through DuckDB, when a database is given), its file-backed forms, operations and surface library, DuckDB in the page, the three agent adapters on recorded replies, and the own-datasource, own-operations and rest-datasource recipes. The results are in [docs/plans/evidence/conformance](plans/evidence/conformance/README.md). The Teradata, DataFusion and MCP engines have not been run through it.

## What still needs a server

A browser can't be trusted with secrets or with deciding a write is allowed. So these need a server of some kind. It can be your own existing app, never one of ours:

- a `DataSource` over a database that needs credentials;
- an `AgentBackend` that holds a model key;
- `Operations`, whose checks must run where the person can't change them.

A page that reads public files (DuckDB in the page), or a database through a connector its host already holds (the connected page script), needs no server at all.
