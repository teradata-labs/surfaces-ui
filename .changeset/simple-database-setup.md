---
"@surfaces-ui/dev-server": minor
"@surfaces-ui/mcp": minor
---

Setting up a database from a plugin's settings is now three fields for Teradata: host, user name and password. Teradata's own MCP server is the default and is started for you, the connection string is built from the parts, and the program that starts it is found even where a desktop app does not pass on a shell's PATH. The MCP server has a `check_setup` tool that says where the data comes from, whether it works and what to do if not, and it now starts on the sample data when settings cannot be used, with the reason in that tool, where before it stopped.

`@surfaces-ui/dev-server` no longer installs `@surfaces-ui/embedder-local` by default, which made every first start of the MCP server download about 735 MB it did not use. To search by meaning (`discovery: { embedder: "local" }`), install `@surfaces-ui/embedder-local` yourself; without it the server says so and searches by keyword.
