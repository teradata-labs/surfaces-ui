# `packages/data`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

**What the package exports is chosen in `src/index.ts`, by name, for every module.** A module's `export` makes a name available to this package's own files and tests, not to the people who install it: `contentDigest`, `formFields`, `operationNeedsApproval`, `pageTables` and `alertStateFor` are internal, and a test imports them from their module. Add a name to the index only when someone outside the package is meant to call it, and say why in [docs/api-stability.md](../../docs/api-stability.md), which lists what was removed in 0.15.0 and what is kept on purpose with nothing outside using it. `@surfaces-ui/components`, `agent`, `state` and `page` pass some of this package's names on (`FILTER_OPS` and `sinceStart` among them), which the usage report does not count as a use: search for `from "@surfaces-ui/data"` in an `export` before removing one. The order of the index's lines is held by the recorded API: it numbers the private types of one name (`Unary_2`, `Row_2`) in the order it meets them, so `operations-handler.js` stays first and a new module goes at the end. The conformance entry (`src/conformance/index.ts`) is by name too: what a check is written with (`fail`, `skip`, `calling`, `runChecks`, `Check`) is the suite's own.

| Path | What it is |
|---|---|
| `packages/data` | The `DataSource`, `Discovery` and `Pipelines` interfaces every component uses, Arrow IPC framing (`encodeBatch`, `decodeStream`), `collect`, and `memoryDataSource` for tests and demos. `ModelSettings` (`modelSettings` over backend handles, `memoryModelSettings`): which model each agent backend runs, and the choice of another, with no key in it. `Semantics` (`semantic.ts`): semantic models, a query with dimensions, measures and metrics, each saying who defined it, versioned (`memorySemantics`, `semanticModelProblems`, `semanticModelDataProblems`, `semanticModelJson` / `semanticModelFromJson`, `StaleSemanticModelError`, `SemanticModelError`). A model on a pipeline dataset (`semantic-pipeline.ts`): `semanticModelFromDataset`, `datasetStanding`, `semanticDatasetProblems`, `datasetSql`. `Operations` (`operations.ts`): changes the server defines, with `memoryOperations`, `checkOperationArgs`, `OperationSpec` and `operationDefinitions`; the server's side is the entry `@surfaces-ui/data/server` (`createOperationHandler`, `OperationStore`, `memoryOperationStore`). `approvals.ts`: `approvalDigest`, `checkApproval`, `CONFIRM_WORD` and `needsTypedConfirmation` (moved here from `@surfaces-ui/agent`, which still exports them). The adapter conformance suite (`src/conformance`, the entry `@surfaces-ui/data/conformance`): see below. |

- **A derived measure is arithmetic over aggregates, done by the engine.** `ViewQuery.derived` (`alias`, `expression`) names this query's aggregate aliases with numbers, + - * / and parentheses, and nothing else. One parser (`parseMeasureExpression` in `@surfaces-ui/data`) is used by the form that checks what a person typed, by `@surfaces-ui/sql` (which writes each name out as its aggregate, divides in floating point because Teradata would divide whole numbers as whole numbers, and guards a division by zero with `NULLIF`), and by `memoryDataSource`. The expression is parsed, never pasted into SQL. A chart measure takes `expression` with `terms`. Never work a rate out per row in SQL and average it, and never divide summarised cells in the browser.
- **Arrow columns from plain values are built by `vectorOf` and `tableOf` (`vectors.ts`), never by Arrow's `vectorFromArray` or `tableFromArrays`.** Arrow writes its test for a missing value as source text and runs it (`new Function`), which a page under a Content Security Policy without `'unsafe-eval'` refuses: a page carrying its own rows (`pageDataSource`, so `memoryDataSource`) drew nothing in a locked-down web view (found in Weaver's mini-apps, whose pages allow no evaluated text). Ours set the same builders' test as a function, and a test compares their columns with Arrow's and runs them with `Function` refused. A column of lists or objects with no type given still goes to Arrow.

## Querying data

```ts
import { collect, toRows } from "@surfaces-ui/data";
import { connectDataSource } from "@surfaces-ui/client-connect"; // or memoryDataSource, or your own DataSource

const data = connectDataSource({ baseUrl: "http://localhost:5220" });
const result = await collect(
  data.execute({
    sourceId: "lake",
    query: {
      baseSql: "SELECT * FROM orders",                       // the user's SQL, untouched
      sorts: [{ column: "amount", direction: SortDirection.DESC }],
      filters: [{ column: "region", operator: FilterOperator.EQ, values: [{ kind: { case: "stringValue", value: "Europe" } }] }],
      page: { limit: 50, offset: 0n },
    },
  }),
);
result.table;               // Arrow table holding only this page
result.header.executedSql;  // what the engine ran, for "show SQL"
result.header.notices;      // e.g. UNSTABLE_PAGE_ORDER
```

- Components take a `DataSource` prop or context; they never construct a client themselves.
- Change sort, filter or page by sending a new `ViewQuery`. Never sort or filter `result.table` in the browser unless it is the complete result.
- `ViewQuery` also carries `group_by`, `aggregates` (sum, avg, count, distinct, min, max, median, stddev, variance, percentile, approximate distinct), `buckets` (time grain or bin width) and `sample`. Each has a DuckDB and a Teradata form in `@surfaces-ui/sql`; add both, with golden tests, when extending it.
- **Kept results.** When an engine implements `store`, the server runs a non-trivial base query once into a temporary table and serves sorts, filters, pages, counts and charts from it (`ResultHeader.stored` says so and gives the time the data is as of). Plain `SELECT * FROM table` is never kept; results over `storedResults.maxRows` (250,000) fall back to live queries. Kept results are shared by everyone who can reach the server, so a multi-user server must add the user to the key.
- Filter values go in `Filter.values` and are always bound as parameters. Never build SQL by concatenating user input.
- Time travel: `timeTravel: { at: { case: "snapshotId", value }, table }` with an ID from `listSnapshots`.

## Operations: the server owns every write

`Operations` is to a change what `Forms` is to a submission, and it is separate from `DataSource` for the same reason: it writes. The design is [docs/plans/operations.md](../../docs/plans/operations.md); step 1 (this file's code) and step 2 (the `run` action in `@surfaces-ui/document`, the shell in `@surfaces-ui/runtime`) are built. The shell takes any `Operations` as a prop and reads only the fields it names, so nothing here may assume which UI calls it.

**Production needs no Surfaces server.** `Operations` is an interface a team implements over its own backend, as `DataSource` is. Logic a backend must keep ships as a plain function any handler can call, not as part of a server. For operations that function is the portable handler, `createOperationHandler({ operations, store })` in `operations-handler.ts`, exported from `@surfaces-ui/data/server`. It imports only `@surfaces-ui/proto`, `@bufbuild/protobuf` and this package's own files (a test follows its imports and fails on anything else), and runs wherever Web Crypto does. A team calls `handler.runAs(actorFromTheirSession, request)` from its own route; the own-operations recipe is that, in a `Request` to `Response` handler. `memoryOperations` is the handler over `memoryOperationStore`, for tests, demos and a page with no server. The dev server's `OperationService` is the handler over a store that writes the log to a file. Never write a rule in a second place.

- **Why it is in this package and not a new one:** `memoryOperations` must behave exactly as a server does, the UI layer may import only this package for it, and the handler needs nothing this package does not already have. A separate package would have meant the rules in two places or `data` depending on it.
- **UI packages never import `@surfaces-ui/data/server`** (`pnpm check:boundaries` fails on it). A page reaches operations through the `Operations` interface.
- **`OperationStore`** is what the handler keeps between calls: `getAnswer`/`putAnswer` (by idempotency key), `getApproval`/`putApproval`/`takeApproval` and `appendRun`/`listRuns`. `takeApproval` must be true for one caller only, so an approval is used once across servers. A double press inside one process is also held by a map of calls still running; across processes it is the store's answer that stops the second.
- A run log line that cannot be written goes to `onError` and does not change the answer: by then the operation may have run.

```ts
const operations = memoryOperations({
  operations: [
    {
      id: "close-ticket", effect: "update", target: "support.tickets",
      args: [{ name: "id", label: "Ticket", type: "text", required: true }],   // FormSpec fields, checked by checkSubmission
      allow: (ctx) => ctx.actor !== undefined,                                 // on the server, every call
      run: async (args, ctx) => ({ affected: 1 }),                             // the developer's own code
    },
  ],
});
const reply = await operations.run({ operationId: "close-ticket", args: { id: "T-1" }, idempotencyKey: crypto.randomUUID() });
reply.status; // OperationStatus: DONE, PARTIAL, INVALID, REFUSED, NEEDS_APPROVAL, STALE, FAILED
```

- **`createOperationHandler` is the one implementation of the checks**; `memoryOperations` and the dev server's `fileOperations` both wrap it. The order is fixed: arguments, `allow`, the rows of `matching`, approval, then `run`. Nothing an operation's code does happens before all four pass.
- **The actor is never read from the request.** `runAs(actor, request)` is what a server calls, with who its own session says is signed in; `run` uses the `actor` option. `ApprovalAnswer.decided_by` is ignored for authorisation.
- **Approval takes two calls.** `high` and `irreversible` operations answer `NEEDS_APPROVAL` with an `ApprovalRequest` whose subject is `{ operation, args }` as checked (plus, for `matching`, the source, a digest of the query without its page, and the count of rows) and whose digest is `approvalDigest({ subject })`. The second call must carry the same arguments, the same idempotency key, the same actor and an answer with that digest. A request is answered once; a changed argument, changed rows, an expired request, a reused answer or an answer for another operation is `REFUSED`. A missing reason leaves the request standing so the person can answer again.
- **Risk left out of config is worked out**: `low` for a create or update, `high` for a delete, a call and anything that takes `matching`. A document cannot change it.
- **An idempotency key is kept only for an answer the operation's own code gave** (`DONE`, `PARTIAL`, `STALE`, `FAILED`), per operation and actor, and while the first call is still running, so a double press runs once. `INVALID`, `REFUSED` and `NEEDS_APPROVAL` are not kept: the same press goes on to succeed.
- **`matching` is read again by the server** through the `dataSource` option, read-only, with the client's page dropped and a limit of `batchLimit + 1` (default 1,000). One row past the limit refuses the whole run. `allow` runs once per row; a row it refuses is skipped (`PARTIAL`). A summary, a sample or a query with no rows' key is refused.
- **No argument value goes in the run log or in a message the library writes.** `OperationRun` has no field for one. An error an operation throws is answered with a fixed sentence unless it is an `OperationError` (the developer's sentence for the person) or a `StaleOperationError`; `onError` gets the error, and whoever logs it must not log its message.
- `memoryOperationStore` keeps 5,000 of each thing at most and forgets them on a restart. A server that restarts or runs as several copies gives the handler its own store.

## The conformance suite (`src/conformance`, the entry `@surfaces-ui/data/conformance`)

One call per interface (`checkDataSource`, `checkOperations`, `checkForms`, `checkStateStorage`, `checkSurfaceLibrary`, `checkAgentBackend`) that runs the library's expectations against any adapter and returns a `ConformanceReport`. A person's guide is in [docs/adapters.md](../../docs/adapters.md).

- **It imports no test runner, engine or server**: only `@surfaces-ui/proto`, `@bufbuild/protobuf`, `apache-arrow` and this package's own files. `vitestConformance` and `nodeTestConformance` are handed the runner's functions. `VitestLike` and `NodeTestLike` must take the runners' real `describe`, `it` and `before`/`beforeAll` uncast under strict TypeScript: `node:test` types a test's body as returning `void | Promise<void>`, so `TestBodyLike` returns that and not `unknown`, and its context is `TestContextLike` (`skip` alone), not `any`. `conformance/runners.test.ts` hands both runners' own functions in, and `pnpm typecheck` is what fails if they stop fitting. `AgentBackendLike` is `AgentBackend` written out structurally, because `@surfaces-ui/agent` depends on this package.
- **UI packages never import it** outside their tests, and nothing else in this package imports `./conformance` (`pnpm check:boundaries`). It is not exported from the main entry, so a page's bundle never holds it.
- **The entry names what it exports from `report.ts`** (`conformance/index.ts`), so a helper added there stays inside the suite until it is listed. `messageOf` is not listed: `@surfaces-ui/components` exports a `messageOf` that reads an error another way, and one name means one thing across the stable packages.
- **A check is `{ id, title, run }`** in a list (`datasource.ts` and the rest); `runChecks` in `report.ts` runs them in order, one at a time, since they share the backend's state. A check throws `fail(sentence)` or `skip(sentence)`, and returns a sentence saying what it saw. Call the adapter through `calling(name, fn)` so that what the adapter throws is told apart from what the check found: that is what makes `unsupported` work (a refusal in words is a skip, wrong rows are still a failure).
- **A failure message is the product.** It says what was sent, what was expected, what came back and the rule, so the fix can be found from the message alone. An agent given only the docs and the suite wrote a REST adapter from these messages (the rest-datasource recipe); when a message was not enough, the message was changed. Keep ids stable: people list them under `unsupported` and `only`.
- **Expected rows are worked out from the fixture's rows** by a small reference evaluator in `datasource.ts` (`keeps`, `ordered`, `summary`), never from another adapter. A null matches only `IS_NULL`; text operators ignore case; `BETWEEN` includes both ends.
- **Only what every dialect agrees on is checked.** No check depends on a collation, on whether text equality folds case, or on where nulls go when a sort does not say. Medians, percentiles, buckets, samples, derived measures, cursors and time travel are not covered.
- **`checkDataSource` only reads.** Its two statements that are not queries (`DELETE ... WHERE 1 = 0`, two statements in one) change nothing even where a backend wrongly runs them. Keep it so: it is run against real databases.
- **Every implementation the repository ships has a `conformance.test.ts`** beside it (this package's `conformance/memory.test.ts`, the dev server, DuckDB-wasm, the agent packages, the recipes). `docs/plans/evidence/conformance/collect.sh` runs them all and writes the table of results. A new implementation of one of these interfaces gets one.
- **What it found in this package when first run** (all fixed, each with a test): `memoryDataSource` compared a date filter with a `temporalValue` as text and matched nothing, sorted by a column the rows lack without saying so, and answered `count` after its signal was aborted. Found later by an eval, outside the suite: a date written as plain text, as a filter in its plain form writes it (`{ op: "between", values: ["2025-05-01", "2026-04-30"] }`, a `stringValue`), was still compared as text against a date column, so a page carrying its own rows went blank under any date filter a page or an agent set. `memoryDataSource` now reads ISO date text as a time when the column is a date or a timestamp, by the column's Arrow type.

## Alerts: a rule, a check and a record (`alerts.ts`)

`Alerts` is the interface (`AlertService`, `alerts.proto`); `memoryAlerts({ dataSource, rules, events, now, onChange })` is the reference, for tests, demos and a page with no server. There is no dev server or Connect implementation yet, and no conformance suite.

- **`checkAlert(rule, dataSource)` is the one place a rule is decided**: one aggregate (aliased `alert_value`) over the rule's query with its filters, limit 1, read with its decimal scale, held against the limits by `alertStateFor`. A backend calls it from its own scheduler; `memoryAlerts` calls it for "check now". It never throws: a failed query is `ERROR` with a sentence, no rows or a null is `NO_DATA`. Never work the number out from rows in the browser.
- **The library keeps no time and sends nothing.** `every` is what the rule asks for (`alertEveryMinutes` reads it); the backend's scheduler decides. `onChange(rule, event)` is called when an unmuted rule starts or stops firing, and is where a backend tells `subscribers`. A muted rule is still checked and recorded.
- **State is the server's.** A save keeps `state`, `lastValue`, `lastChecked` and `since` from what the checks found, whatever the client sent, and is refused when `expectedVersion` is not the stored version (`AlertRuleError`, code `stale`). A subscription change makes no new version. A draft check records nothing.
- `alertRuleProblems` is the one validation, used by the editor before it sends and by the backend before it stores; its sentences are what a person reads.

## Lineage: which columns a column is made from (`lineage.ts`)

`Lineage` is the interface (`LineageService`, `lineage.proto`): one call, `getColumnLineage`. `memoryLineage({ lineage })` holds a whole lineage per source id, for tests, demos and a backend that already has the graph. There is no dev server or Connect implementation yet, no conformance suite, and nothing here works a lineage out: it comes from what a backend knows (its pipelines' queries, a dbt manifest, a catalog).

- **`traceColumns(lineage, start, { direction, depth })` is the walk**: upstream through what each column is made from and downstream through what is made from it, as two separate walks, so a sibling is never reached. It reports the columns, the edges by index, each column's distance (`steps`, negative upstream) and `truncated` when `depth` stopped it. A loop does not hang it.
- **`sliceColumnLineage(lineage, table, column, options)` is what a backend answers with**: the tables that hold a reached column, with only those columns, and the edges walked. An empty `column` starts from every column of the table. A backend with the whole graph calls it; one with a lineage store of its own answers the same shape.
- `lineageProblems` is the one check (an edge to a table or column that is not there, a table id used twice); its sentences are what a person reads.
- A column is keyed by `lineageKey(table, column)`, never `table.column`: a table's id may hold a dot.
- **A calculation written with aggregate calls is read as its terms** (`liftAggregateCalls` in `measure.ts`): `SUM(a) / SUM(b)` becomes an expression over named terms, for arithmetic over `SUM`, `AVG`, `MIN`, `MAX`, `COUNT` or `MEDIAN` of one column; anything else is left as it was. `Chart` uses it for a measure with an `expression` and no `terms`.

- `type-text.ts` (`withoutDictionaries`, used by `typeFamily`) is read in one pass and is not exported from the package: a type's text comes from a backend, and the pattern it replaced was slow on a long one.
