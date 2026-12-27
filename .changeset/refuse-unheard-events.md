---
"@surfaces-ui/document": minor
"@surfaces-ui/spec": minor
---

A page with no agent can say so when it is checked: `validatePage(page, catalog, { events: [] })` reports every control that only sends an event, since pressing it would do nothing, and says to run `setValue` in its place. Pass the names your host handles to allow those. `unheardEvents(components, heard)` is the same check for a host that reads A2UI messages itself. Without `events`, nothing changes.
