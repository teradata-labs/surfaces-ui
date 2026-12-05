# `packages/data`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Path | What it is |
|---|---|
| `packages/data` | The `DataSource`, `Discovery` and `Pipelines` interfaces every component uses, Arrow IPC framing (`encodeBatch`, `decodeStream`), `collect`, and `memoryDataSource` for tests and demos. `ModelSettings` (`modelSettings` over backend handles, `memoryModelSettings`): which model each agent backend runs, and the choice of another, with no key in it. `Semantics` (`semantic.ts`): semantic models, a query with dimensions, measures and metrics, each saying who defined it, versioned (`memorySemantics`, `semanticModelProblems`, `semanticModelDataProblems`, `semanticModelJson` / `semanticModelFromJson`, `StaleSemanticModelError`, `SemanticModelError`). A model on a pipeline dataset (`semantic-pipeline.ts`): `semanticModelFromDataset`, `datasetStanding`, `semanticDatasetProblems`, `datasetSql`. `Operations` (`operations.ts`): changes the server defines, with `memoryOperations`, `checkOperationArgs`, `OperationSpec` and `operationDefinitions`. `approvals.ts`: `approvalDigest` and `checkApproval` (moved here from `@surfaces-ui/agent`, which still exports them). |

- **A derived measure is arithmetic over aggregates, done by the engine.** `ViewQuery.derived` (`alias`, `expression`) names this query's aggregate aliases with numbers, + - * / and parentheses, and nothing else. One parser (`parseMeasureExpression` in `@surfaces-ui/data`) is used by the form that checks what a person typed, by `@surfaces-ui/sql` (which writes each name out as its aggregate, divides in floating point because Teradata would divide whole numbers as whole numbers, and guards a division by zero with `NULLIF`), and by `memoryDataSource`. The expression is parsed, never pasted into SQL. A chart measure takes `expression` with `terms`. Never work a rate out per row in SQL and average it, and never divide summarised cells in the browser.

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

`Operations` is to a change what `Forms` is to a submission, and it is separate from `DataSource` for the same reason: it writes. The design is [docs/plans/operations.md](../../docs/plans/operations.md); step 1 (this file's code) is built, the `run` action and the shell are not.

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

- **`memoryOperations` is the one implementation of the checks**, and a server wraps it (`fileOperations` in the dev server) instead of writing them again. The order is fixed: arguments, `allow`, the rows of `matching`, approval, then `run`. Nothing an operation's code does happens before all four pass.
- **The actor is never read from the request.** `runAs(actor, request)` is what a server calls, with who its own session says is signed in; `run` uses the `actor` option. `ApprovalAnswer.decided_by` is ignored for authorisation.
- **Approval takes two calls.** `high` and `irreversible` operations answer `NEEDS_APPROVAL` with an `ApprovalRequest` whose subject is `{ operation, args }` as checked (plus, for `matching`, the source, a digest of the query without its page, and the count of rows) and whose digest is `approvalDigest({ subject })`. The second call must carry the same arguments, the same idempotency key, the same actor and an answer with that digest. A request is answered once; a changed argument, changed rows, an expired request, a reused answer or an answer for another operation is `REFUSED`. A missing reason leaves the request standing so the person can answer again.
- **Risk left out of config is worked out**: `low` for a create or update, `high` for a delete, a call and anything that takes `matching`. A document cannot change it.
- **An idempotency key is kept only for an answer the operation's own code gave** (`DONE`, `PARTIAL`, `STALE`, `FAILED`), per operation and actor, and while the first call is still running, so a double press runs once. `INVALID`, `REFUSED` and `NEEDS_APPROVAL` are not kept: the same press goes on to succeed.
- **`matching` is read again by the server** through the `dataSource` option, read-only, with the client's page dropped and a limit of `batchLimit + 1` (default 1,000). One row past the limit refuses the whole run. `allow` runs once per row; a row it refuses is skipped (`PARTIAL`). A summary, a sample or a query with no rows' key is refused.
- **No argument value goes in the run log or in a message the library writes.** `OperationRun` has no field for one. An error an operation throws is answered with a fixed sentence unless it is an `OperationError` (the developer's sentence for the person) or a `StaleOperationError`; `onError` gets the error, and whoever logs it must not log its message.
- Idempotency keys and waiting approvals live in memory (5,000 of each at most). A server that restarts forgets them.
