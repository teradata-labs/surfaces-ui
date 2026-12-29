# packages/page/src

Notes on the source of `@surfaces-ui/page` that did not fit the package's note, which is at its length limit. Read [the package's note](../AGENTS.md) first.

## Presenting a deck (`document.tsx`)

- **Present is `DeckView` with `presenting`** (keys, notes and the presenter view: [packages/runtime](../../runtime/AGENTS.md)); the page's part is leaving it. Escape returns to the editor (`leave`, as the Edit button does) with focus on the Present button; a report being read does the same from the page's own `keydown`.
- **In the whole screen Escape never reaches the page as a key**: the browser leaves the whole screen and the page is told only `fullscreenchange`. So leaving the whole screen while presenting ends the presenting, unless the page itself did the leaving and set `keepShowing` first: its Full screen button, and a save under a host (which leaves the whole screen so the host's confirmation can be seen: reported 26 December 2026, cause not seen, the reporter said it then worked). Anything new that calls `exitFullscreen` while presenting must set it too, or the deck drops back to the editor. Held by tests with a made-up `fullscreenchange`; not seen in a browser or inside Claude.
- **Presenter view** and two windows kept on one slide (`present/main` in the host's records): the runtime's note.
- **`<sf-badge>`'s host is an inline block and not a size container** (`elements.tsx`). Every other element's host is a block and a container (`sf-container`), which has no width of its own: in a flex row or a line of text a badge was 0 wide and its words wrapped over the figure beside it. Measured in Chromium: 0 px before, the width of its words after.
