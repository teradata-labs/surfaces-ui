---
"@surfaces-ui/dev-server": patch
"@surfaces-ui/mcp": patch
---

A source set up from settings no longer needs its database type: it is told from the command that starts the database's MCP server, or from the scheme of the connection string, and asked for only when neither names a database. A typed one is read loosely ("PostgreSQL", "Teradata Vantage").
