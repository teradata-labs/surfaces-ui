# Diorama Stream

Watch Claude Code work as a small animated story. Each prompt you type starts a scene, each tool call is a visit to a building (Terminal, Files, Search, Web, or the MCP server it belongs to), each subagent walks on as a character of its own, a permission prompt stops the story with a spotlight until you answer, and a failure gets sparks and an alarm. The story plays in [Diorama](https://github.com/teradata-labs/surfaces-ui/tree/main/apps/diorama)'s "Watch agents" mode, where you can open any moment and see what happened.

The plugin also starts a small MCP server with one tool, `story_event`, so an agent in any harness that speaks MCP can tell the same story about itself.

## Use it

1. Start Diorama: `pnpm --filter @surfaces-ui/diorama dev` in a clone of Surfaces UI, or open the desktop app.
2. Open `http://127.0.0.1:5230/?mode=agents&source=feed`.
3. Install the plugin: `/plugin marketplace add teradata-labs/surfaces-ui`, then `/plugin install diorama-stream@surfaces-ui`.
4. Work as usual. The story follows along.

## Settings

- **Where Diorama runs**: `http://127.0.0.1:5230` by default.
- **Show what you asked**: `short` sends the first 200 characters of each prompt, so a scene can say what you asked; `off` sends none.

## What it runs, reads and sends

- **Runs** a Node script (`scripts/post-hook.mjs`) on each hook (a prompt, each tool call before and after, a notification, a subagent starting and stopping, the end of a turn), and a Node MCP server (`scripts/story-mcp.mjs`) with no dependencies. Neither installs anything.
- **Reads** the hook's own payload on standard input.
- **Sends**, to the address in settings on your own computer and nowhere else: the hook's name, the session id, the tool's name and call id, whether it failed and the first line of its error, a subagent's type, id and short description, a notification's text, and the first 200 characters of a prompt you typed unless you turned that off. When a background subagent reports back, Claude Code hands its result in as a prompt; that is sent only as "a subagent reported back" with the call id it answers, never its text. It never sends what a tool was given or returned, file contents, the transcript or your working folder. The MCP tool sends only what the agent passes to it, cut short.
- If Diorama is not running, nothing is sent and nothing slows down: each post gives up after a second, prints nothing and never stops a hook.

Held for a reviewer by design: hooks run a Node script, which the directory's validator cannot follow.
