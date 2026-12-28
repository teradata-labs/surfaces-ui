# packages/page/src

Notes on the source of `@surfaces-ui/page` that did not fit the package's note, which is at its length limit. Read [the package's note](../AGENTS.md) first.

## Presenting a deck (`document.tsx`)

- **Present is `DeckView` with `presenting`** (keys, notes and the presenter view: [packages/runtime](../../runtime/AGENTS.md)); the page's part is leaving it. Escape returns to the editor (`leave`, as the Edit button does) with focus on the Present button; a report being read does the same from the page's own `keydown`.
- **In the whole screen Escape never reaches the page as a key**: the browser leaves the whole screen and the page is told only `fullscreenchange`. So leaving the whole screen while presenting ends the presenting, unless the page itself did the leaving and set `keepShowing` first: its Full screen button, and a save under a host (which leaves the whole screen so the host's confirmation can be seen: reported 26 December 2026, cause not seen, the reporter said it then worked). Anything new that calls `exitFullscreen` while presenting must set it too, or the deck drops back to the editor. Held by tests with a made-up `fullscreenchange`; not seen in a browser or inside Claude.
- **Presenter view** and two windows kept on one slide (`present/main` in the host's records): the runtime's note.

## What the build runs (`check-bundle.mjs`)

- **A stand-in is only in the built script, so only the built script can show what it broke.** The tests here run the source, where zod is whole. The JSON Schema writers were once stand-ins in the document script too (28 December 2026): a deck opened with a host that gives a model (`sample`) drew nothing, because `DeckChat` builds its prompt as it mounts (`deckEditPrompt`, over `catalogPrompt`, whose prop lines are written with `z.toJSONSchema`), and the string the build looked for (`catalogJson`'s) was not on that path. With no host, and for a report (which has no chat), it drew, so a check with no host would not have seen it.
- **So the build mounts the document script**: a deck and a report, each with no host and with a host that gives a model, in jsdom; nothing may throw and something must be drawn. For the deck with a model it also asks the chat a question and reads the prompt the model was sent: both headings and a prop line. Anything new the document script does only with something a host gives (`db`, `downloads`, `assets`, `mcp`) is worth a host here that gives it.
- **In the page and connected scripts the mark of a JSON Schema writer is `unrepresentable:`**, the option every `z.toJSONSchema` call in the library passes, beside `catalogJson`'s own string. A new call without that option would not be seen: pass it, or add the call's mark.
