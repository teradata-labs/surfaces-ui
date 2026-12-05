# Operations: writes the server defines

A plan for step 6 of [Apps as documents](app-documents.md). Nothing here is built. It is the first thing to build in the next stage, because every app that is not a dashboard changes something: a record saved, a ticket closed, a row deleted. Today a document can only `setValue`, `navigate` and `openUrl` (`packages/spec/src/functions.ts`), and a `Form` can only append a submission (`FormService.Submit`). Anything else is an `onAction` handler and an API route, which is the code this work removes.

The briefs that build it are in [sessions.md](sessions.md) (S1 and S2).

## The rule

**The server owns every write.** A document names an operation by id and gives it arguments. What the operation does, to which table or service, who may run it, and whether a person must approve, are the server's, in its configuration. A document never holds SQL that changes data, a table name to write to, a URL to call or a handler. **SQL in a document stays read-only**: it still goes through `DataSource` and `QueryService`, which this plan does not touch.

This is the pattern `FormService` already follows (`proto/surfaces/v1/forms.proto`: "a client names a form and sends values; it never sends SQL, a table name or a path"). Operations are the same idea for any change, not only an append.

## What is there now

| Already in place | Where | What it gives this plan |
|---|---|---|
| `FormService`, `FormField`, `FieldError`, `checkSubmission` | `forms.proto`, `packages/data/src/forms.ts` | An operation's arguments are `FormField`s, checked by the code that checks a form |
| `Forms`, `memoryForms`, `FormSpec` in the config | `packages/data/src/forms.ts`, `packages/dev-server/src/config.ts` | The shape to copy: an interface in `data`, an in-memory one for tests, plain config on the server |
| `ApprovalRequest`, `ApprovalAnswer`, `ApprovalRisk`, `Actor` | `agent.proto` | The approval messages, with a digest of what was shown |
| `approvalDigest`, `withDigest`, `checkApproval` | `packages/agent/src/approvals.ts` | The check that what runs is what a person saw; it already handles expiry, a required reason and more than one approver |
| `useConfirm`, `ActionReceipt` | `packages/components` | The dialog that asks, and the receipt that says what happened and whom it skipped |
| Action functions through `ResolveContext.act` (`write`, `send`) | `packages/spec/src/dynamic.ts` | How `run` reaches outside its surface: it sends an event, as `navigate` does |
| `AppView` handling `navigate` before the host sees it | `packages/spec/src/react/app.tsx` | Where `run` is handled |
| `notBefore` on a row window | `packages/components/src/data/useRowWindow.ts` | How a view reads again after a write |
| The manage-records recipe | `apps/recipes/src/manage-records` | The app to convert: its `api.ts` is two calls, a list and an action over ids or a search |

Not there: any write path on `Engine` except `materialize` (how pipelines build a table). Forms on the dev server are stored as files (`fileForms`), not in a database. So an operation's body is a function the developer writes on the server. Generated `INSERT`, `UPDATE` and `DELETE` are a later step (see "Not in this plan").

## The contract

A new file, `proto/surfaces/v1/operations.proto`, then `pnpm gen`. It imports `forms.proto` for `FormField` and `FieldError` and `agent.proto` for the approval messages; all three are in `surfaces.v1`.

```proto
// OperationService runs changes the server defines. It is separate from
// QueryService because it writes. A client names an operation and sends
// arguments. It never sends SQL, a table name, a path or an address.
service OperationService {
  rpc ListOperations(ListOperationsRequest) returns (ListOperationsResponse);
  rpc GetOperation(GetOperationRequest) returns (GetOperationResponse);
  // Run checks the arguments, checks that the caller may run it, asks for
  // approval where the operation needs it, and runs it.
  rpc Run(RunOperationRequest) returns (RunOperationResponse);
  // ListOperationRuns returns what ran, newest first: who, which operation,
  // when and how it ended. Never the argument values.
  rpc ListOperationRuns(ListOperationRunsRequest) returns (ListOperationRunsResponse);
}

enum OperationEffect {
  OPERATION_EFFECT_UNSPECIFIED = 0;
  OPERATION_EFFECT_CREATE = 1;
  OPERATION_EFFECT_UPDATE = 2;
  OPERATION_EFFECT_DELETE = 3;
  // Calls something outside the data: sends a message, starts a job.
  OPERATION_EFFECT_CALL = 4;
}

message OperationDefinition {
  string id = 1;
  string title = 2;
  // What it does, for the person who is asked to approve and for an agent
  // choosing an operation.
  string description = 3;
  // The arguments, checked like a form's fields.
  repeated FormField args = 4;
  OperationEffect effect = 5;
  // What it changes, shown so a person knows: a source and table, a service.
  string target = 6;
  // LOW runs on a press. HIGH and IRREVERSIBLE need a person's approval.
  ApprovalRisk risk = 7;
  bool reason_required = 8;
  // Sources whose views should read again after it runs.
  repeated string refreshes = 9;
  // May be given `matching` in place of a list of keys.
  bool takes_matching = 10;
}

message RunOperationRequest {
  string operation_id = 1;
  google.protobuf.Struct args = 2;
  // The surface and route it was run from, for the record.
  string surface_id = 3;
  string route = 4;
  // One per press. The server runs a key once and answers a repeat with the
  // first answer.
  string idempotency_key = 5;
  // The answer to the approval this operation asked for.
  ApprovalAnswer approval = 6;
  // "Everyone who matches": the read-only query whose rows it applies to,
  // run again by the server. Only where the operation takes it.
  ViewQuery matching = 7;
  string matching_source_id = 8;
}

enum OperationStatus {
  OPERATION_STATUS_UNSPECIFIED = 0;
  OPERATION_STATUS_DONE = 1;
  // Some rows were left alone; `skipped` says which and why.
  OPERATION_STATUS_PARTIAL = 2;
  // The arguments did not pass; `errors` says why. Nothing ran.
  OPERATION_STATUS_INVALID = 3;
  // The caller may not run it. Nothing ran.
  OPERATION_STATUS_REFUSED = 4;
  // A person must approve first; `approval` is what to show. Nothing ran.
  OPERATION_STATUS_NEEDS_APPROVAL = 5;
  // The record changed since it was read. Nothing ran.
  OPERATION_STATUS_STALE = 6;
  OPERATION_STATUS_FAILED = 7;
}

message RunOperationResponse {
  OperationStatus status = 1;
  repeated FieldError errors = 2;
  // A sentence for the person.
  string message = 3;
  // Small: the key of what was made, a count. Never rows.
  google.protobuf.Struct result = 4;
  uint64 affected = 5;
  repeated SkippedRow skipped = 6;
  ApprovalRequest approval = 7;
  string run_id = 8;
}

message SkippedRow {
  string key = 1;
  string reason = 2;
}
```

`buf lint` must stay clean, and nothing published changes. The list, get and runs messages follow `forms.proto`.

### In TypeScript

- `Operations` in `@surfaces-ui/data` (`operations.ts`), beside `Forms`: `listOperations`, `getOperation`, `run`, `listRuns`. It is separate from `DataSource` because it writes, as `Forms` is.
- `memoryOperations({ operations })` for tests and demos, with each operation's `run` given as a function, and `runs()` to read what ran.
- `checkOperationArgs(definition, args)`: `checkSubmission` over the operation's `args`, so a field means the same in a form and an operation (rule 5).
- `OperationSpec` for `surfaces.config.ts`, beside `FormSpec`:

```ts
operations: [
  {
    id: "close-ticket",
    title: "Close ticket",
    effect: "update",
    target: "support.tickets",
    args: [
      { name: "id", label: "Ticket", type: "text", required: true },
      { name: "resolution", label: "Resolution", type: "longtext", required: true },
    ],
    risk: "low",
    refreshes: ["support"],
    // The developer's own code. `ctx.actor` is who the server says is signed in.
    allow: (ctx) => ctx.actor !== undefined,
    run: async (args, ctx) => {
      await tickets.close(args.id, args.resolution, ctx.actor);
      return { affected: 1 };
    },
  },
],
```

- The dev server serves `OperationService` from that config and keeps the run log in its store. It has no sign-in, so `ctx.actor` is undefined there unless the config gives a way to find one; an operation whose `allow` needs an actor is refused on a plain dev server, and the reply says so.
- `@surfaces-ui/client-connect` gives `connectOperations(transport)`, as it gives the forms client.

## Production needs no Surfaces server

`Operations` follows `DataSource`: it is an interface a team implements over its own backend. `memoryOperations` is for demos and tests, and the dev server's Connect service is one implementation, for development. Nothing that has to be installed as a Surfaces server goes to production.

The server's rules are one plain function, the portable handler `createOperationHandler({ operations, store })`, in `@surfaces-ui/data/server`. It takes no dependency on the dev server, Connect or an engine, and runs in any Node or edge handler that has Web Crypto. A team's route finds who is signed in from its own session and calls `handler.runAs(actor, request)`. What the handler keeps between calls is a small interface, `OperationStore` (answers by idempotency key, waiting approvals, the run log), with `memoryOperationStore` for one process. The recipe [Run operations from your own backend](../recipes/own-operations.md) is a plain `Request` to `Response` handler and an `Operations` over `fetch`, with no Surfaces server.

It lives in `@surfaces-ui/data`, under its own entry, and not in a new package, because `memoryOperations` has to behave exactly as a server does and so must be the same code, and the UI layer may import nothing but `data` for it. The entry is separate so that the UI layer can be stopped from importing the handler: `pnpm check:boundaries` fails on `@surfaces-ui/data/server` in a UI package.

## The `run` action

A fourth action function in `standardFunctions`, marked `action: true`:

```json
{
  "id": "close",
  "component": "Button",
  "label": "Close ticket",
  "action": {
    "functionCall": {
      "@call": "run",
      "args": {
        "operation": "close-ticket",
        "args": { "id": { "@path": "/@route/id" }, "resolution": { "@path": "/draft/resolution" } },
        "then": { "@call": "navigate", "args": { "to": "/tickets" } }
      }
    }
  }
}
```

| Argument | What it is |
|---|---|
| `operation` | The operation's id. A literal, never a binding, so every `run` in a document can be checked before it is drawn |
| `args` | The operation's arguments, each a literal or a binding |
| `matching` | Optional: the id of a data component on the page. The operation applies to every row its query matches, sent as the query, not as keys |
| `then` | Optional: one action function that runs once the operation is done (`navigate` or `setValue`) |

How it runs:

1. The function resolves its arguments and sends the event `run` through `act.send`, as `navigate` sends `navigate`. It does nothing else, and it never runs when a page is drawn: only functions marked `action: true` run, and only from a control a person used.
2. `AppView` takes the event before the host does, when it is given `operations` (an `Operations`). A surface outside an app does the same through one helper, `operationRunner(operations, options)`, which returns an `onAction` handler. With no `operations` the event goes to the host's `onAction`, as an undeclared action does now.
3. While it runs, the page's data holds `/@run/<component id>` as `{ status: "running" }`; the control that ran it is `aria-disabled` and says it is working. A second press sends nothing.
4. `INVALID`: the errors go to `/@run/<id>/errors` by field, and a record form shows each beside its field ([record components](record-components.md)). Focus moves to the first.
5. `NEEDS_APPROVAL`: see below.
6. `DONE` or `PARTIAL`: the result goes to `/@run/<id>/result`, every data component on a source the operation `refreshes` reads again (the shell holds one time per source and gives it to them as `notBefore`), a polite live region says the operation's `message`, and `then` runs. `PARTIAL` shows an `ActionReceipt` with what was skipped before `then`.
7. `REFUSED`, `STALE`, `FAILED`: the message is shown where the control is, with `role="alert"`, and nothing else changes. `STALE` offers to read the record again.

`/@run` joins `/@route`, `/@event` and `/@rows` as a place the shell fills in. A page's own `data` cannot hold it, and `setValue` cannot write it.

## Approval

An operation with `risk` HIGH or IRREVERSIBLE needs a person to say yes, each time, and the server is the one that insists:

1. The first `Run` carries no approval. The server checks the arguments and the caller, then answers `NEEDS_APPROVAL` with an `ApprovalRequest`: the title, what will happen, the `subject` (`{ operation, args }` as checked, and the count of rows for `matching`), its `digest`, the `risk`, and `expires_at`.
2. The shell recomputes the digest from what it shows (`approvalDigest`) and refuses to offer approval when they differ. It asks with `useConfirm`'s dialog, the button named for the action. For IRREVERSIBLE the person types a word first (`needsTypedConfirmation`).
3. The second `Run` carries the same arguments, the same idempotency key and the `ApprovalAnswer` with the digest.
4. The server runs `checkApproval` and compares the digest with what it is about to run. A changed argument, an expired request or a reused answer is refused.

A document cannot turn approval off, lower a risk or approve for the person. An agent cannot press the button: `run` only runs from a person's control.

The runtime needs a confirm dialog and must not import `@surfaces-ui/components` after the [package split](package-split.md). So `AppView` and `operationRunner` take `confirm(request): Promise<ApprovalAnswer | undefined>`. `@surfaces-ui/spec/react` passes one built on `useConfirm`; a team with its own library passes its own dialog.

## What `validateApp` checks

`AppDocument` gains `operations?: string[]`, the ids the app uses, as the app documents plan has it. `validateApp(app, catalog, { operations? })` takes the server's definitions when the caller has them (`write_app`'s `check`, `mountApp`, a CLI).

Always:

- A `run` whose `operation` is not a literal string, or is not in the app's `operations`.
- An id in `operations` that no `run` uses (a warning in the prompt's terms: remove it).
- `then` that is not `navigate` or `setValue`, or a `navigate` there that `validateApp` would refuse anywhere else.
- `matching` that names no data component on the page.
- A `setValue` to `/@run`, or a page whose `data` holds `@run`.

With definitions:

- An operation the server does not have. The message lists the ones it has.
- A required argument not given, an argument the operation does not take, and a literal that does not pass its field (`checkOperationArgs` on the literals; a binding is checked when it runs).
- `matching` on an operation that does not take it.

`appAgentPrompt` gains a section listing each operation's id, description and arguments, from the definitions the host passes, and one rule: use only these; never invent an operation. An agent never adds or changes an operation.

## The security model

| Threat | What stops it |
|---|---|
| A document from an agent or from storage holds a write | It cannot: there is no place in a document for SQL that writes, a table, an address or code. `QueryService` still accepts one read-only `SELECT` or `WITH` |
| A document runs an operation with arguments the author chose | Every argument is checked on the server against its field. Each operation must be safe for any caller its `allow` admits, with any valid arguments; that is the developer's contract and the doc says so |
| A person runs what they may not | `allow(ctx, args)` runs on the server for every call, and for every row of a batch. The actor comes from the server's own session, never from the request (`ApprovalAnswer.decided_by` is shown, not trusted) |
| A page runs an operation with no person | `run` is an action function: it runs only from a control. Nothing runs on load, on a binding or from an agent's message |
| What runs is not what was approved | The digest of `{ operation, args }` is made by the server, recomputed by the client, and checked again before it runs |
| A double press, or a retry after a lost reply, runs twice | The idempotency key |
| A stale edit overwrites a newer one | The operation takes a version argument and answers `STALE`; the record form sends it |
| "Everyone who matches" reaches further than the person saw | The server runs the query again, read-only, bounds the batch (it refuses one past its limit and never runs part of one), and applies `allow` per row |
| Values leak through logs or traces | The run log and `@surfaces-ui/trace` record the operation, the actor, the status and the digest, never the argument values |
| A request forged from another site | The host's transport: the same session and origin rules as its other calls. The dev server is for development and says so |

## Steps

1. **The contract and the server** (S1): `operations.proto`, `Operations`, `memoryOperations`, `checkOperationArgs`, `OperationSpec`, the dev server's service and run log, the Connect client.

   **Built (5 December 2026).** `proto/surfaces/v1/operations.proto`; `Operations`, `memoryOperations`, `checkOperationArgs`, `OperationSpec` and `operationDefinitions` in `@surfaces-ui/data` (`operations.ts`); `fileOperations`, `operations` and `operationActor` in the dev server; `connectOperations`. Changed from the plan above:
   - The call is `RunOperation(RunOperationRequest)`, not `Run`: `buf lint` wants a request named for its call. In TypeScript it is still `run`.
   - The run log message is `OperationRun`, and it logs every call to a defined operation, refusals and bad arguments included. It has the approver's reason; it has no argument value and no skipped key.
   - `approvalDigest` and `checkApproval` moved to `@surfaces-ui/data` (`@surfaces-ui/agent` still exports them), because `memoryOperations` runs the check and `data` cannot import `agent`.
   - A server calls `runAs(actor, request)`; the actor never comes from the request. An approval is also tied to the actor and the idempotency key it was asked under, and is answered once.
   - The approval's subject for `matching` holds the source, a digest of the query (its page left out) and the counts of rows that will change and that were skipped, so rows that changed after the person saw the count are refused.
   - `OperationSpec` adds `matchingKey` (the column that is a row's key), and risk left out is `low` for a create or update and `high` otherwise.
   - `STALE` and a failure with a sentence for the person are thrown: `StaleOperationError`, `OperationError`. Any other error is answered with a fixed sentence.
   - An idempotency key keeps only an answer the operation's own code gave. Keys and waiting approvals are in memory on the dev server.

   - The rules are `createOperationHandler` in `@surfaces-ui/data/server`, over an `OperationStore`; `memoryOperations` and the dev server both wrap it (see "Production needs no Surfaces server").

   Tested: 40 tests in `packages/data/src/operations.test.ts`, at least one per `OperationStatus` and five of the handler over a shared store; 7 in the dev server over Connect, one of which reads the log file for a value; 7 in the own-operations recipe through a plain route handler. In Chromium against a running `pnpm serve`, and against the recipe's route handler with no Surfaces server ([evidence/S1](evidence/S1/README.md)). Not done: `@surfaces-ui/trace` records nothing about operations yet (step 2, where the shell calls them); no operation here writes to a database.
2. **The action and the shell** (S2): `run`, `/@run`, `operationRunner`, `AppView`'s `operations` and `confirm`, refresh after a write, the `validateApp` checks, the prompt's section, `mountApp`'s option.

   **Built (5 December 2026).** `run` and `RUN_THEN` in `@surfaces-ui/document` (`functions.ts`), `AppDocument.operations` and the checks in `validateApp(app, catalog, options)`, the section and second example in `appAgentPrompt`; `operationRunner`, `useOperationRuns`, `OperationScope`, `useRunState`, `useRunFieldError`, `useRefreshedAt` and `AppView`'s `operations`, `confirm`, `digest`, `receipt` and `matchingQuery` in `@surfaces-ui/runtime` (`operations.tsx`); `useOperationConfirm`, `OperationReceipt`, `refreshing`, `componentMatchingQuery` and `appOperationChecks` in `@surfaces-ui/spec`; `typedWord` and `reason` on `ConfirmDialog`; `operations` and `operationDefinitions` on `mountApp`. Changed from the plan above:
   - **The runtime and the document import neither `@surfaces-ui/data` nor the generated contract**, which the package split forbids them. The runtime names the fields of `Operations` it reads and writes (`RunOperations` and the rest), so any implementation passes as it is; `validateApp` reads an `AppOperation` and is handed `checkOperationArgs` (`options.checkArgs`). Tests in `packages/spec`, which has both sides, hold the status and risk numbers to the generated enums and run the checks through the real function. The digest is `approvalDigest`, handed in as `digest`: with none, approval is never offered.
   - `then` is not sent in the event. `run` hands it to `act.send` as a third argument, unresolved, and the surface runs it when the handler says so (`onAction(action, more)`, `more.then()`), over the data as it is then with `/@run/<id>` laid in. So `then` can read the operation's `result`: a `navigate` to the record just made.
   - The event carries `fields`: where each argument was read from. That is how an error for an argument reaches the input bound to the same place; the record form (S5) can use the same.
   - What a function sends through `act.send` is no longer resolved a second time, so a value that looks like a binding is never read as one.
   - A person's no is sent to the server (it logs `REFUSED` and the approval is used up) and said in the live region; it is not an alert. Leaving with no answer cannot happen in this library's dialog (Cancel and Escape are both "no"); a host's own `confirm` may resolve with nothing, and then nothing is sent.
   - Before approval is offered the shell also checks that the subject names the operation that was pressed and that the request has not expired.
   - A partial run's receipt takes focus, the views read again at once, and `then` waits for "Continue".
   - `matching` sends the data component's query as written (`sql` and `filters`, bindings read from the page). What a person sorted or filtered inside the grid by hand is not in it; that is for S6.
   - `/@run/<id>` is `{ status, operation, message, errors, fields, result, affected, skipped, at }`, with `status` in words (`running`, `approving`, `done`, `partial`, `invalid`, `refused`, `stale`, `failed`).
   - `write_app`'s `check` did not change: the host passes `validateApp` the definitions.

   Tested: 21 tests in `packages/document` (the function, every check that needs no definitions, the prompt), 20 in `packages/runtime` with a made-up catalog and plain HTML (every status, a tampered subject, a double press, the trace), 18 in `packages/spec` against `memoryOperations` (every check that needs definitions, the prompt's example, each state with this library's components), 2 in `packages/page` (`mountApp` with no `onAction`), 3 in `packages/components` (the dialog). In Chromium: [evidence/S2](evidence/S2/README.md). Not done: nothing here was run against the dev server or a team's own backend from a page, with sign-in, or over a database write; no live model wrote an app with operations; no browser test in `apps/e2e` (the playground has no page that runs an operation yet).
3. **The proof** (S9): the manage-records recipe as an app document with no `api.ts` call in the page, and a record page in the `create-surfaces` template.

## Decisions to make

1. **Reuse `ApprovalRequest`, or a smaller message.** Recommended: reuse. `checkApproval`, the digest and the approval UI are then one thing, and an operation an agent proposes in chat and one a person presses in an app are approved the same way. The cost is fields an operation never sets (`sql`, `options`, `kind`).
2. **Approval in one call or two.** Recommended: two calls, as above, because only the server can say what will be approved after it has checked the arguments. One call with a digest the client made up would approve whatever the client says it showed.
3. **`operation` as a literal only.** Recommended: yes. A bound operation id cannot be checked before it is drawn.
4. **Where LOW ends.** Recommended: a create or an update of one record a person can see and change back is LOW; any delete, any batch and any call outside the data is HIGH; a delete that cannot be undone is IRREVERSIBLE. The server decides; this is the guidance.

## Not in this plan

- Generated writes (`tableOperations({ source, table, key })` giving create, update and delete). They need a write path on `Engine` and SQL in every dialect, Teradata included (rule 3). They come after hand-written operations have been used in three apps.
- Transactions across operations, and offline queues.
- An agent running operations in a chat turn. A tool with `approval` in `toolCallingAgent` already covers that path; joining the two is later.
- Sign-in. `ctx.actor` is whatever the host's server says it is ([sessions.md](sessions.md), S12).
