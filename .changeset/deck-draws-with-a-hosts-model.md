---
"@surfaces-ui/page": patch
---

`surfaces-document.js` draws a deck again when its host gives a model. The script had been built without the code that writes a component's props as JSON Schema, which the deck editor's chat needs for its prompt, so a deck opened in a Claude artifact drew an empty page and the error "This script does not write JSON Schema". That code is back in the document script (about 6 KB gzipped); the page and connected scripts still leave it out. The build now mounts a deck and a report in the built script, with and without a host's model, and fails if either throws or draws nothing.
