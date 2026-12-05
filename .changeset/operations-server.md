---
"@surfaces-ui/proto": minor
"@surfaces-ui/data": minor
"@surfaces-ui/dev-server": minor
"@surfaces-ui/client-connect": minor
"@surfaces-ui/agent": patch
---

Operations: how an app will save, change and delete records, with the server owning every write. `OperationService` (`operations.proto`) lists operations and runs one by id with arguments; a client never sends SQL, a table or an address. `Operations`, `memoryOperations`, `checkOperationArgs`, `OperationSpec` and `operationDefinitions` in `@surfaces-ui/data`: arguments are checked as form fields, `allow` decides the caller on the server, a `high` or `irreversible` operation answers `NEEDS_APPROVAL` and runs only with an answer whose digest matches exactly the arguments (and matching rows) it would run with, an expired, reused or changed approval is refused, an idempotency key runs once, and a run over "everyone who matches" is read again by the server and refused whole past its limit. Production needs no Surfaces server: the rules are one function, `createOperationHandler({ operations, store })` from the new entry `@surfaces-ui/data/server`, which imports no Connect, engine or dev server and runs in any Node or edge route handler over a small `OperationStore`; `memoryOperations` and the dev server both wrap it. For development, the dev server serves it from `operations` in `surfaces.config.ts` and logs every call to `<storeDir>/operations/runs.jsonl` without argument values; `connectOperations` reaches it from a browser. `approvalDigest` and `checkApproval` moved to `@surfaces-ui/data`; `@surfaces-ui/agent` exports the same names. The `run` action in a page and the approval dialog are not in this release.
