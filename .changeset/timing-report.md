---
"@surfaces-ui/mcp": minor
"@surfaces-ui/engine-mcp": patch
---

`timing_report`: the Surfaces MCP server now says how long its views took to get their data, split into the wait on the database's own MCP server and what Surfaces adds on top. Sort and page a view, then ask for "the surfaces timing report". It holds method names and numbers only, never a statement or a value. `registerSurfacesApps` takes `around` to time the view's requests, and `@surfaces-ui/engine-mcp` exports `DATABASE_CALL`, the key a host leaves a function under to be told each database call's time.
