---
"@surfaces-ui/agent": minor
"@surfaces-ui/chat": minor
"@surfaces-ui/proto": minor
"@surfaces-ui/trace": minor
"@surfaces-ui/devtools": minor
---

A reply the catalog refuses is now corrected once without anyone asking, which costs one more model call when it happens and nothing when it does not.

- **New: `withRepair(agent, { catalog, maxRepairs })`** in `@surfaces-ui/agent`. A turn runs as it always did and its surfaces stream as they arrive. When the turn is done and some message has a problem with the catalog (or a block could not be read), the agent is called again in the same session with the problems as `surface_errors` and the repair notes, and its corrected surfaces replace the failed ones: a `createSurface` for a surface the first attempt created is preceded by a `deleteSurface`, so a person may see the failed surface, with its notice, for a moment before it is corrected. `maxRepairs` is 1 by default, `0` returns the agent as it is, and at most 3 are made. It does not retry a turn that stopped on an error, one waiting on an approval or one that was aborted, and a repair call that fails leaves what the first attempt drew. Usage is summed across the calls, the repair call's own words are dropped when the first attempt already spoke, and a `toolCallingAgent` with `checkSurface` already corrects in the turn, so nothing changes for it.
- **Changed: `useChat`, `Chat`, `usePageStudio` and `PageStudio` apply it by default.** This is one more model call, with the conversation so far, on a turn whose reply is refused. Turn it off with `maxRepairs={0}` (or the option of the same name). A test that expects a refusal to stay on the page must do the same.
- **New: what happened is on the message.** The `repair` events (`retry`, `retried`, `read`; new in `agent.proto`) are kept as `ChatMessage.repairs`, a `StudioChange` has `corrected: true` when the first reply needed it, a trace turn lists them and the dev tools show both attempts' problems under "Repairs".
- **Changed: a block that could not be read is reported late.** The `UNREAD_SURFACE` error is held until the turn is done and sent only if the last attempt still has it.
