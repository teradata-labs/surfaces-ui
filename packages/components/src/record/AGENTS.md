# `packages/components/src/record`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `RecordForm` | One record, shown and changed: a ticket, a customer, a booking. Its fields come from the operation that saves it | `label`, `definition` (or `operationId` and `operations`), `sourceId`, `sql`, `recordKey`, `fields`, `version`, `mode`, `draft` / `onDraftChange`, `onSave(args)`, `save`, `onReread`, `back` |
| `recordReader(dataSource)` | Reading the one row a key picks, over any `DataSource` | `{ sourceId, sql, key: { column, value }, notBefore }` |

Plan: [docs/plans/record-components.md](../../../../docs/plans/record-components.md), section 1.

## Rules

- **The form never writes and never runs an operation.** Saving calls `onSave(args)`; whoever holds the app's `Operations` runs it (in a document, the shell's `run`, with its approval, idempotency key and receipt) and reports back through `save`, which has the shape of the shell's run state. From `operations` the form only ever calls `getOperation`. Do not add a second write path here.
- **The fields are the operation's `args`, never described again** (`fieldSpec`, `recordPlan`). `fields` only chooses and orders. A name the operation does not take, and the key and the version, are shown to read. The contract has one text type, so text longer than `LONG_TEXT` (120) gets a box of several lines.
- **The draft is only what differs from the record** (`draftWith`, `sameValue`): a field set back is no longer a change, and an empty draft means nothing to save.
- **A save sends the record whole, as the operation takes it** (`recordSave`), not only the changes: every backend checks a call whole and hands the operation `null` for an argument that was not sent, so an operation cannot tell "not sent" from "emptied". For the same reason an argument the record's `sql` does not read is refused before anything is sent. The check before sending is `checkOperationArgs`, the one every backend runs.
- **The key is a filter the engine binds**, never text in the SQL (`recordReader`, two rows at most: none is "not found", two is an error shown in place).
- **Errors:** each beside its field (`FieldInput` ties it with `aria-describedby` and `aria-invalid`); with more than one, or one that has no field on screen, a list above the fields with a link to each, which takes focus; with exactly one, focus goes to the field. Save is `aria-disabled` while a save is out, never `disabled`. The status is a polite live region; with `announced` (a shell says each finished operation itself) "Saved" is shown and not said twice.
- **A stale save keeps the draft.** "Read it again" reads the record, calls `onReread`, and then each changed field says what is saved now, until the next save.
- **A server render has the fields** when `definition` is given (and `record`, for one that exists): nothing is drawn from an effect that the first render could have drawn.
- A note goes to `onContext` when a save is done, with the names of the fields changed and never a value.
