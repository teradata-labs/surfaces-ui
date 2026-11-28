---
"@surfaces-ui/page": minor
"@surfaces-ui/engine-mcp": minor
"@surfaces-ui/sql": minor
---

Live data in a Claude artifact, with no server. `@surfaces-ui/page` ships a second script, `surfaces-connected.js`, whose `surfaces.mountConnectedPage(el, page, { sources })` reads a real database through a connector the viewer already has (Postgres, MySQL, DuckDB or Teradata). Sorting, filtering, paging and totals still run in the database. `@surfaces-ui/engine-mcp/hosted` runs the MCP engine over a connection something else holds (`createMcpEngineOver`, `sqlOver`, `ToolCaller`). `@surfaces-ui/sql` can be built with its parser left out: base queries are then checked as text and wrapped as written.
