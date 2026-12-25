---
"@surfaces-ui/page": minor
"@surfaces-ui/spec": patch
---

Add `surfaces-document.js` to `@surfaces-ui/page`: `surfaces.mountDocument(element, file, { host })` draws a deck or a report to work on, with its editor, a presenting view and its files. With a host that keeps records (a Claude artifact) the document is kept a record for each slide or block, so a person's change and an agent's are each one small write. `DeckEditor` takes `print={false}` for a host whose pages cannot print.

The new `surfaces-documents` plugin publishes a document this way from Claude.
