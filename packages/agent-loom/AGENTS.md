# `packages/agent-loom`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Path | What it is |
|---|---|
| `packages/agent-loom` | Loom adapter for Surfaces UI chat: talks to a Loom server over its HTTP gateway. Rule 7 in the root file says what it may and may not do. |

- A turn whose signal is already aborted yields `CANCELLED` and calls nothing. A listener added to a signal that has already fired never runs, so the check is made at the start of `send` (found by the conformance suite, `src/conformance.test.ts`, which runs on recorded calls).
- **Retry reaches Loom as words.** A failed tool call whose error reads as passing (`transientError`) is sent `retryable`; Retry arrives as a control, which `turnText` writes as a request to run the step again (with the chat's `about`). Loom's new call has a new id, and the chat draws it in the failed row as attempt 2 when it calls the same tool with the same input. A `revise_answer` call (`LOOM_REVISE_TOOL`: `find`, `replace`, `reason`) becomes a `textEdit`, not a step; the Loom agent must be given a tool by that name (it need do nothing), and until it is, a corrected conclusion from Loom is a new paragraph.
- **A step id made up here carries its turn** (`LoomTurnState.turn`): Loom sends some calls with no `tool_call_id`, the count starts again each turn, and a chat updates a step by id in any reply, so `run_sql#0` from a retry's turn once could change the first turn's step.
