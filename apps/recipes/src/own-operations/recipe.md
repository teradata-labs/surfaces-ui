# Run operations from your own backend

An operation is how a page changes something: a ticket closed, a record deleted. The page sends an operation's id and arguments; your server decides what that does, who may do it and whether a person must approve it. **Production needs no Surfaces server for this.** `Operations` is an interface, as `DataSource` is: you serve it from the backend you already have, and the dev server (`pnpm serve`) is one implementation, for development.

Two pieces, both small:

- On your server, `createOperationHandler` from `@surfaces-ui/data/server`. It is one function with every rule in it and no server: it imports no Connect, no engine and nothing of the dev server, and runs in any Node, edge or worker handler.
- In the page, an `Operations` written over `fetch` to your own route.

## What the handler does for you

In this order, for every call:

1. Checks each argument against its field, as a form's values are checked. An argument the operation does not declare is an error.
2. Asks your `allow(ctx, args)`. `ctx.actor` is who **you** say is signed in. Nothing in the request is asked.
3. For a run over "everyone who matches", reads the rows again itself through your `DataSource`, refuses the whole run past its limit, and asks `allow` for each row.
4. For an operation whose risk is `high` or `irreversible`, answers `NEEDS_APPROVAL` with exactly what would run and a digest of it. The second call runs only with an answer carrying that digest, from the same person, under the same idempotency key, before it expires, and once.
5. Runs your code, once per idempotency key, and writes a line to the run log. The log never holds an argument value.

## The operations

Everything about a change is declared on the server, with your own code for the change itself:

{{file: operations.ts}}

`memoryOperationStore()` keeps answers, waiting approvals and the run log in the process. In production give `store` your own `OperationStore`: seven small methods over your database or key-value store (`getAnswer`, `putAnswer`, `getApproval`, `putApproval`, `takeApproval`, `appendRun`, `listRuns`). `takeApproval` must be true for one caller only, such as a delete that reports its count, so an approval is used once even when two servers get it together.

## The route

A handler from `Request` to `Response`. In Next.js it is `app/api/operations/route.ts`:

```ts
import { operationsRoute } from "./route";
import { ticketHandler } from "./operations";
import { currentUser } from "@/auth"; // your own sign-in

export const POST = operationsRoute(ticketHandler(), async (request) => currentUser(request));
```

The same function is what a worker's `fetch`, `Bun.serve` or `Deno.serve` takes as it is.

{{file: route.ts}}

The wire format is a choice, not a rule: here one `POST` with `{ call, request }`, the request and the reply as protobuf JSON (`toJson` and `fromJson` from `@bufbuild/protobuf`), so a server in another language can read it without the generated code. What is a rule: the actor comes from your session, on the server.

## The page's side

{{file: httpOperations.ts}}

Everything a person can cause comes back as a status in the reply: `DONE`, `PARTIAL` (rows left alone, named), `INVALID` (an error per field), `REFUSED`, `NEEDS_APPROVAL`, `STALE` (the record changed since it was read), `FAILED`. A thrown error means the call itself could not be made.

```ts
const operations = httpOperations({ url: "/api/operations" });
const key = crypto.randomUUID(); // one per press, sent again on a retry
const reply = await operations.run({ operationId: "close-ticket", args: { id: "T-1", resolution, version }, idempotencyKey: key });
if (reply.status === OperationStatus.NEEDS_APPROVAL) {
  // Show reply.approval to the person. Work its digest out again from what you show (approvalDigest) and only then offer the button.
  await operations.run({ operationId, args, idempotencyKey: key, approval: { id: reply.approval.id, allow: true, digest: reply.approval.digest, reason } });
}
```

## What is yours to do

- **Each operation must be safe for any caller its `allow` admits, with any arguments that pass their fields.** The handler checks shape and order; it cannot know that this person may close that ticket unless `allow` or `run` says so.
- **Requests forged from another site.** The route above takes only `application/json`, which a form on another site cannot send; your session cookie's `SameSite` setting and your own CSRF rules still apply, as for your other routes.
- **A store that outlives the process**, for more than one server or a restart between a press and its retry.
- **Do not log an error's message from `onError`.** It may hold a value. Log its kind and the run's id.

In an app document a button does this with no code of yours: its action is `run` with the operation's id and arguments. Give `AppView` or `mountApp` this `operations`, and the shell asks for approval in a dialog after working the digest out again, says a refused value beside its field and has the page read its data again ([Apps as documents](../getting-started.md#apps-as-documents)). In code of your own, a page calls `operations.run` as above.

## Prove your route

The handler keeps the rules, but your route, your session and your store sit between it and the page, and each can lose something: an idempotency key dropped on the way, an actor taken from the request, an approval a second server cannot see. `checkOperations` from `@surfaces-ui/data/conformance` runs the handler's own cases through the page's client. Mount `conformanceOperations()` in your handler, give it the client for a signed-in person, for nobody and for a second person, and read the report.

{{file: conformance.test.ts}}
