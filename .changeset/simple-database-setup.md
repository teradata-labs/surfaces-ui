---
"@surfaces-ui/dev-server": minor
"@surfaces-ui/mcp": minor
---

The MCP server starts when its settings cannot be used, on the sample data, where before it stopped; a new `check_setup` tool says where its data comes from, whether it works and what to do if not. The program that starts a database's MCP server is found even where a desktop app does not pass on a shell's PATH, and a missing one is an error that names the install command.

`@surfaces-ui/dev-server` no longer installs `@surfaces-ui/embedder-local` by default, which made every first start of the MCP server download about 735 MB it did not use. To search by meaning (`discovery: { embedder: "local" }`), install `@surfaces-ui/embedder-local` yourself; without it the server says so and searches by keyword.
