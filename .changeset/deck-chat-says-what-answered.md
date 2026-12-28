---
"@surfaces-ui/spec": minor
"@surfaces-ui/page": minor
---

The deck's chat says what answered. A `DeckAsk` may resolve with `{ text, model }` in place of the text alone, and `DeckChat` then writes "Answered by …" under that answer. A document in a Claude artifact shows what the host reports: the kind of model ("Claude, default model") when the host chose, since it gives no name then, and the model's own name when the page named one with the new `model` option of `mountDocument` and it answered.

Saving a file while presenting works in a Claude artifact: the page leaves the whole screen first, so the host's confirmation can be seen, and stays in the presenting view.
