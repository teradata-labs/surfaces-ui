# Surfaces UI for the Claude desktop app

One file that adds Surfaces UI to the Claude desktop app, on a Mac or on Windows: tables, charts, pivots and a report builder drawn inline in the conversation.

The wider guide, with the other ways to show data in Claude and what Claude is given on each: [Surfaces UI in Claude](../../../docs/claude.md).

## Install

1. Download `surfaces.mcpb` from the newest release named "Surfaces UI for Claude desktop" on the [releases page](https://github.com/teradata-labs/surfaces-ui/releases). The library's own releases, named "Surfaces UI", do not carry the file.
2. Double-click it, or drag it onto the Claude window. Claude shows what it is and asks to install.
3. Leave the settings as they are to try the sample data, or fill in the two below for your own database.
4. Start a new chat and ask: "Use the surfaces tools to show a chart of the sample retail data."

Node.js 22 or later must be installed ([nodejs.org](https://nodejs.org)). The first start downloads the server and can take a minute.

## Your own database

| Setting | What to enter |
|---|---|
| Your database's MCP server | The command that starts it, for example `uvx teradata-mcp-server` |
| Database URI (connection string) | The one line that server signs in with, the value it calls `DATABASE_URI`, also called a database URL. For Teradata it starts with `teradata://`. |
| Database type (usually not needed) | Worked out from the two above. Fill it in only if Surfaces says it could not tell: `teradata`, `postgres`, `mysql` or `duckdb`. |

The connection string is kept in your computer's secure store (Keychain on a Mac) and handed only to your database's MCP server. If Claude already has that database's server set up, these are the same command and the same connection string you gave it.

Then ask: "Use the surfaces tools to list my tables", and "show <a table> as a grid".

Not supported yet: a database server that signs in with several separate settings (a host, a user and a password each on their own) or through a browser, and databases other than the four above.

## What Claude sees

Claude is given table names, column names, types and row counts through this extension's tools, never row values. Rows go from your database to the view on your screen. A test in this repository draws marker values through every tool Claude can call and fails if one appears in an answer.

This covers this extension's tools only. If the same database is also connected to Claude another way, Claude can read rows through that.

## What it runs, reads and sends

It runs `npx -y @surfaces-ui/mcp` at one exact version, downloaded from the npm registry on first start. With your database set up, that server starts your database's MCP server and hands it the connection string, and nothing else of your environment. It sends nothing to Anthropic or to the authors, and has no telemetry.

## Update or remove

A new version is a new `surfaces.mcpb`: download it and install it over the old one. To remove it, use the extension's own screen in the Claude app.

To see whether it is fast enough, sort and page a grid a few times, then ask Claude for "the surfaces timing report": it says how long the views took, how much of that was your database, and how much Surfaces added. It holds numbers only.

If something does not work, ask Claude to "check the data setup": it says where the data comes from, whether the database answered, and what to check.
