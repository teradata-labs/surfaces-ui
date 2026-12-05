---
"@surfaces-ui/spec": patch
---

Fixes from the first live run of models writing whole apps. `appAgentPrompt` now says that only a string, number or boolean can be kept in the address (a filter list takes `session`), that a data component's `height` is in pixels and 160 at the least, and that an app only reads data. Every number in a catalog prompt states its range (`height`: "integer, 160 to 1200"), and the refusals for a height out of range and for a list kept in the address say how to correct them.
