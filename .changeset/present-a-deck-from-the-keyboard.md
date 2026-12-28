---
"@surfaces-ui/runtime": minor
"@surfaces-ui/components": patch
"@surfaces-ui/page": patch
---

Present a deck from the keyboard, and see its speaker notes.

- **`DeckView` takes `presenting`**: the deck takes focus when drawn and its keys work wherever focus is, with no click first. Right, Down, Space and Page Down go forward (a slide's build first), Left, Up, Shift+Space and Page Up go back, Home and End as before. Keys are still left alone while a person types, and Space is left to a button it would press.
- **Speaker notes**: while presenting, a Notes button and the N key show the slide's `notes` as plain text under the slide. They start closed, so a shared screen shows them only when the presenter asks; a slide with none says so.
- **Presenter view**: `DeckView` takes `presenter` (the notes always open at half the height, with what comes next and the time since it began) and `step` with `onStep`, so a host can hold two views of a deck on the same step. In the document page a Presenter view button turns it on, and every window presenting the same deck stays on the same slide and step: through the host's records (`present/main`) in a Claude artifact, where a page cannot open a window, and between a browser's own windows otherwise. The room's window shows the slide alone.
- **Escape**: `DeckView` calls `onExit`. In the document page (`surfaces-document.js`) Escape leaves Present, or Read for a report, and returns to the editor whether or not the whole screen was on, with focus back on the button that began it.
