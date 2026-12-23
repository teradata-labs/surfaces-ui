---
"@surfaces-ui/agent": minor
"@surfaces-ui/document": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/components": minor
"@surfaces-ui/agent-openai": minor
"@surfaces-ui/mcp": minor
---

A reply that is almost right is now read and drawn, and the agent is told what was put right, where before one stray character lost the whole block.

- **Changed: what `extractSurfaces`, `render_surface` and the OpenAI adapter put right.** A closing `}` or `]` that closes nothing (between messages, after the last, or a `}` where only a list is open), a stray comma, a comma before `}` or `]`, `//` and `/* */` comments, and a byte order mark are left out and reported. A block that could not be read, followed by a complete block for the same surface, is replaced by it. Nothing is guessed: a bracket missing inside a message, single quotes, unquoted keys and a reply cut off inside a message are still refused (the messages before the cut stand). `render_surface` also takes `messages` as one message or as JSON in a string, and says so in its answer.
- **New: the repairs are told.** A repaired reply sends a `repair` event of kind `read` (not an error; `Repair` is new in `agent.proto`), and the agent's next turn lists them as `repair.*` notes under "Your last reply was repaired (it was read as below; write it correctly next time):" (`turnText`). A tool call's result carries them as `repaired`. A host that matched the `error` event `UNREAD_SURFACE` for a block with a trailing comma will no longer see one; a block that really cannot be read still ends in it, now sent late if a later block replaced it.
- **Changed: three things that were refused are valid.** `visibleWhen: { path, empty: false }` (shown once something is there), `DateRangePicker` `presets: []` (all of them, as when it is left out) and a `render_surface` `messages` that is one message.
- **Changed: an unknown key names the closest key** the component takes: `Unrecognized key: "varient". It takes: …. Did you mean: "varient" is probably "variant"?`. A tool or test that matched the whole old text must match the new.
- **Moved: the reader.** `readMessages`, `JsonValueReader`, `readToolMessages`, `readJsonValues`, `repairKind`, `REPAIR_HEADING`, `recoveryLines` and the `Recovery` and `ReadProblem` types are exported from `@surfaces-ui/agent`; the catalog check is a function passed in, so the reader has no catalog in it.
- **Changed: `catalogPrompt` says one thing more**: written as text, a reply's messages go in exactly one code block, never a second to correct the first.
