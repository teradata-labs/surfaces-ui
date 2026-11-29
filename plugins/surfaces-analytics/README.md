# surfaces-analytics

Data and analytics work with [Surfaces UI](https://surfaces-ui.com): the judgment an agent needs to chart, clean, model and present data well, and a server that draws live tables, charts and dashboards over your own data inside the conversation.

It is for anyone working with data through an agent, not only for people building an app: an analyst asking a question of a warehouse, an analytics engineer reviewing a transformation, a data steward deciding how a column of personal data is treated, a designer checking a dashboard, a developer putting Surfaces UI components into a product.

## What is in it

| Skill | Use it when |
|---|---|
| `chart-standards` | Drawing, choosing or reviewing a chart, sparkline or headline number, after Edward Tufte and Stephen Few |
| `dashboard-design` | Laying out a dashboard or report so it can be read at a glance |
| `human-in-the-loop` | Anything that changes data, or a decision a person must make, with an approval they can read and edit |
| `connect-and-onboard` | Connecting a source and getting to know a dataset |
| `data-cleaning` | Finding and fixing data problems, as a plan a person reviews |
| `personal-data` | Reviewing columns for personal data and choosing a treatment for each |
| `data-transformations` | Writing and reviewing transformations and pipeline datasets |
| `artifact-pages` | Showing data as a page in a Claude artifact: a dashboard, report or table drawn by Surfaces UI components, over rows in the page or a live database through one of your connectors, with nothing installed |
| `responsive-accessible-ui` | Making a page work on any screen and for everyone, to WCAG 2.2 AA |

The **Surfaces MCP server** gives the agent tools to list and describe tables and to show a data grid, a chart, a pivot table, a query result, a SQL editor, a schema explorer or a whole dashboard. Tools for the model return names, types and descriptions, never rows; the rows a person sees are fetched by the page for the window on screen. Queries are read-only.

## Your rows stay out of the model

When the plugin's server draws a table, chart or dashboard from your database, the rows go from the database to the view on your screen. They are not given to Claude.

- **What Claude gets:** table and column names, their types and descriptions, how many rows a query returned, and whether it ran.
- **What Claude does not get:** the values. It can ask for "revenue by region as a bar chart" and never see a figure.
- **How:** the server has one channel that carries rows, and it is marked for the view alone. Every tool Claude can call answers without them.

This is tested: a table is filled with marker values that appear nowhere else, every tool Claude can call is called, and none of the markers may appear in any answer (`packages/mcp/src/rows-stay-out.test.ts` in the repository).

What it does not cover, so you can judge it for your own data:

- **What you choose in a view is told to Claude**, so it can follow along: the bar you clicked, the value you filtered on.
- **Other tools are not affected.** If Claude queries your database through another connector, those rows go to Claude as they always did.
- **A page made with `artifact-pages` from rows is different:** there Claude reads a summary and writes it into the page. Summarise before you build one from sensitive data.
- **The rows pass through the Claude app** on their way to the view, as any tool result does. The MCP Apps design keeps a view-only tool's results out of the model's context; that this holds in each Claude app is not something this plugin can test for you. The steps below let you check it yourself.

To check it in your own session: ask for a table as a data grid using the Surfaces tools, then ask Claude, without calling any more tools, to name three values from it. It should say it has not seen them.

## Install

In Claude Code:

```
/plugin marketplace add teradata-labs/surfaces-ui
/plugin install surfaces-analytics@surfaces-ui
```

In another agent:

- **Skills.** Each folder under `skills/` is a standard Agent Skill (`SKILL.md` with `name` and `description`). Copy the ones you want into your agent's skills folder.
- **MCP server.** Add it to any MCP client as a local server: command `npx`, arguments `-y @surfaces-ui/mcp`. In a repository, `npx surfaces-mcp install --dir .` writes that into `.mcp.json` for you.

## Try it

- "What tables are in the sample data? Show me revenue by month as a chart."
- "Here are last quarter's support tickets. Make me a dashboard I can share with the team." (needs no server: the page is a Claude artifact)
- "Review this dashboard against the chart standards and tell me what to fix."
- "This customers table has emails and birth dates. Walk me through a personal data review before we share it."

## Where it works

| Where | Skills | Interactive views and your data |
|---|---|---|
| Claude Code, and the Code tab of the Claude desktop app | Yes | Yes. You are asked for the settings below when you install. |
| Cowork in the desktop app, in a session that runs on your computer | Yes | Yes, with the sample data. Cowork does not ask for settings, so for your own data keep a config in the `.surfaces` folder of your home directory (see below). |
| Chat (desktop, web and mobile) | Yes | Not from this plugin: a chat does not start a plugin's local server. In the desktop app you can add the server yourself, under Settings, Developer, Edit Config (see below). |

This follows Anthropic's published table of what each app loads from a plugin. The plugin has been installed and run in Claude Code; it has not yet been tried in Cowork or in a desktop chat.

## Your own data

With no configuration the server serves six synthetic sample datasets (retail, healthcare, fraud, telco, transportation, manufacturing), so everything works straight after install. To use your own data, put a `surfaces.config.ts` in the project you open, naming your sources: Parquet, CSV or JSON files, Delta and Iceberg tables, a Postgres database, Teradata or DataFusion. The `connect-and-onboard` skill walks through it. Credentials are named in the config and read from the environment or a git-ignored `.env.local` beside it; they are never written into the config or shown to the model.

### Connect your Teradata database

Three things to type, in the plugin's **Settings** tab (Plugins, Surfaces analytics, Settings):

| Setting | What to enter |
|---|---|
| Database type | `teradata` |
| Host | Your database's address, such as `mycompany.teradata.com` |
| User name | The user name you sign in with |
| Password | Your password. It goes to your computer's credential store, never to Claude. |

Then start a new session and ask: **"Check my data setup."** Claude runs the plugin's own check and tells you either that it works and which databases it can see, or exactly what is wrong and what to do.

What happens for you:

- **Teradata's MCP server is downloaded and started automatically** the first time, so there is no command to enter and nothing to configure for it. The first start can take a minute.
- **The one thing you may need to install is `uv`**, the small program that runs it. If it is missing, the check says so and gives the command (`brew install uv` on a Mac). Ask Claude to do it and it will, after asking you.
- **Charts and tables are then drawn from your database.** Sorting, filtering and totals run in Teradata, and rows never pass through the model.

If the check says it does not work, the usual causes, in order:

1. A typo in the host, user name or password. Fix it in Settings, then start a new session.
2. Your computer cannot reach the database. Many need a VPN.
3. It was the first start and the download had not finished. Ask again after a minute.

Never type a password into the conversation. The Settings tab is the only place it goes.

### Other databases

Postgres, MySQL and DuckDB work the same way and need one more setting, because there is no single MCP server everyone uses for them:

| Setting | What to enter |
|---|---|
| Database type | `postgres`, `mysql` or `duckdb` |
| Advanced: the database's MCP server | The command that starts that database's MCP server, or its `https://` address |
| Host, User name, Password | As above, when that server reads one connection string. Or use **Advanced: a whole connection string or token** for a form of your own. |
| Advanced: name the connection string is passed under | `DATABASE_URI` unless that server reads another name |

Run so far against Postgres, MariaDB and DuckDB through their MCP servers, and against Teradata through Teradata's.

Left as they are, the settings give you the sample data.

### Dashboards with Surfaces UI

Claude has a dashboard type of its own, and for a plain "make me a dashboard" it uses that, whatever skills are installed. To get Surfaces UI components instead:

- ask for it by name ("use the artifact-pages skill", or `/artifact-pages`), or
- turn on the setting **Use Surfaces UI for dashboards**. Claude then builds dashboards, reports and data pages with `artifact-pages` unless you ask for something else. It works in Cowork and in the Code tab. A chat does not read plugin settings, so there you ask by name.

The setting is off until you turn it on.

### With no project folder

The server looks for `surfaces.config.ts` (or `.mjs`) in the folder it is started in, and then in `.surfaces` in your home directory. Put a config there, with a `.env.local` beside it for the connection string, to use your own data where there is no project and no settings screen.

### In a desktop chat

Add the server under Settings, Developer, Edit Config, with the same settings as environment variables:

```json
{ "mcpServers": { "surfaces": {
  "command": "npx", "args": ["-y", "@surfaces-ui/mcp"],
  "env": { "SURFACES_SOURCE_DIALECT": "teradata", "SURFACES_SOURCE_HOST": "your host", "SURFACES_SOURCE_USER": "your user name", "SURFACES_SOURCE_PASSWORD": "your password" } } } }
```

That file is plain text on your computer, so anyone who can read it can read the password; the `.surfaces` folder with a `.env.local` keeps it out of that file.

## What it runs, reads and sends

- **Skills** are text. They run nothing on your machine. A page made with `artifact-pages` is a Claude artifact: when someone opens it, their browser loads two scripts from the jsDelivr CDN, [ECharts](https://www.npmjs.com/package/echarts) and [`@surfaces-ui/page`](https://www.npmjs.com/package/@surfaces-ui/page), each at one exact version. A page built from rows holds a copy of those rows, visible to whoever the artifact is shared with. A live page holds no rows; it queries your database through a claude.ai connector as the person viewing it, after Claude asks them, and sends the rows nowhere else.
- **The MCP server** is started on your machine by `npx -y @surfaces-ui/mcp@<version>`, pinned to one exact version of the [`@surfaces-ui/mcp`](https://www.npmjs.com/package/@surfaces-ui/mcp) package. The first start downloads that package and its dependencies from the npm registry; Node 22 or later is needed. It reads `surfaces.config.ts` and `.env.local` in the project folder or in `.surfaces` in your home directory, and connects only to the data sources that config or the plugin's settings name. When a setting names a database's MCP server, it starts that server (or calls its address) and hands it the connection string you entered, and nothing else of your environment. It sends nothing to Anthropic or to the plugin's authors, and has no telemetry. Table names, column names, types and descriptions go to the model through the tools you see it call; row values do not, unless you ask the agent to read them some other way.
- **One hook**, at the start of a session. It runs a small Node script from this plugin (`skills/artifact-pages/scripts/prefer-pages.mjs`) that reads one setting, "Use Surfaces UI for dashboards", and does nothing unless you turned it on. When on, it adds a few lines to the session asking Claude to build dashboards and reports with the `artifact-pages` skill in place of its built-in dashboard, unless you ask for something else. It reads no files, calls nothing and sends nothing. The setting is off until you turn it on.

## Support

Questions and problems: https://github.com/teradata-labs/surfaces-ui/issues. Guides: https://surfaces-ui.com.

Apache License 2.0.
