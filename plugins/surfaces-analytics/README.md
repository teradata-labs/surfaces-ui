# Surfaces Analytics

Work with data in Claude the way a careful analyst would: charts that follow Tufte and Few, dashboards you can read at a glance, cleaning and personal-data reviews a person approves, and live tables, charts and pages drawn over your own database by [Surfaces UI](https://surfaces-ui.com) components.

It is for anyone working with data through an agent: an analyst, an analytics engineer, a data steward, a designer, a developer.

## What you can ask

- "What tables are in the sample data? Show me revenue by month as a chart."
- "Build a live page of `sales.orders` I can sort and filter."
- "Make me a dashboard of last quarter's support tickets that I can share."
- "Review this dashboard against the chart standards and tell me what to fix."
- "This customers table has emails and birth dates. Walk me through a personal data review."

## What is in it

**Nine skills**

| Skill | Use it for |
|---|---|
| `chart-standards` | Drawing, choosing or reviewing a chart or headline number |
| `dashboard-design` | Laying out a dashboard or report |
| `artifact-pages` | A dashboard, report or table as a page you can keep and share, over a live database or rows in the page |
| `connect-and-onboard` | Connecting a source and getting to know a dataset |
| `data-cleaning` | Finding and fixing data problems, as a plan you review |
| `personal-data` | Reviewing columns for personal data and choosing a treatment |
| `data-transformations` | Writing and reviewing transformations and pipeline datasets |
| `human-in-the-loop` | Anything that changes data, with an approval you can read and edit |
| `responsive-accessible-ui` | Pages that work on any screen and for everyone, to WCAG 2.2 AA |

**A server that draws views in the conversation**: a data grid, chart, pivot table, query result, SQL editor, schema explorer or whole dashboard. Sorting, filtering and paging run in your database. It starts on six sample datasets, so it works straight after install.

## You decide what Claude reads

Claude is given table names, column names, types and row counts. The rows you see go from your database to your screen, not through Claude.

When you do want Claude to analyse the data, the setting **What Claude may read from your data** sets the ceiling: `structure only`, `summaries` (grouped totals, small groups left out) or `rows`. Left at `ask`, Claude starts from names and types and asks first.

This is an instruction Claude follows, not a lock on your database. For a limit that must hold, set it on the database account. How it works, what has been tested and what has not: [Where the rows go](https://github.com/teradata-labs/surfaces-ui/blob/main/docs/data-boundary.md).

## Install

```
/plugin marketplace add teradata-labs/surfaces-ui
/plugin install surfaces-analytics@surfaces-ui
```

## Where it works

| Where | Pages you keep and share | Views inside the conversation | The two settings below |
|---|---|---|---|
| Chat, on the web or a phone | Yes. Ask for the skill by name: "use artifact-pages to ..." | No | No |
| Chat, in the Claude desktop app | Yes, the same way | Yes, with the [desktop extension](https://github.com/teradata-labs/surfaces-ui/blob/main/packages/mcp/desktop/README.md): one file you download and double-click | No |
| Code tab of the desktop app, and Claude Code | Yes | Views draw; in the Code tab they cannot load rows yet | Yes |
| Cowork | Yes | Not yet tried | Yes |

A chat loads a plugin's skills and nothing else, so the views and the settings come from elsewhere there. That is how Claude's apps treat every plugin.

Set it up:

- [Surfaces UI in Claude](https://github.com/teradata-labs/surfaces-ui/blob/main/docs/claude.md#what-to-install): the guide, starting from what you want to do
- [The desktop extension](https://github.com/teradata-labs/surfaces-ui/releases): download `surfaces.mcpb` for views inside a desktop chat
- [Every setting, and bringing your own data](https://github.com/teradata-labs/surfaces-ui/blob/main/docs/surfaces-analytics.md#your-own-data)

## Your own data

- **A database Claude already has a connector for** (Teradata, Postgres, MySQL, DuckDB): nothing to set up. Ask for a live page.
- **Files, lake tables, or a config in your project**: see the full reference.

Two settings worth knowing: **Use Surfaces UI for dashboards**, which makes Claude build dashboards with this plugin and not its built-in type (on unless you turn it off), and **What Claude may read from your data**, above. Both take effect in the Code tab, Claude Code and Cowork. In a chat, ask for the skill by name, and Claude asks before reading more than names and types.

## What it runs, reads and sends

- **Skills** are text and run nothing. A page made with `artifact-pages` is a Claude artifact whose viewer's browser loads two scripts from the jsDelivr CDN, ECharts and `@surfaces-ui/page`, each at one exact version. A live page holds no rows: it queries your database through a claude.ai connector as the person viewing it, after they agree.
- **The server** is started on your computer by `npx -y @surfaces-ui/mcp` at one exact, pinned version, downloaded from the npm registry on first start. Node 22 or later is needed. It connects only to the data sources you name, read-only. For Delta or Iceberg tables, remote files or a Postgres catalog named in a config, DuckDB downloads its own extension from `extensions.duckdb.org`. It sends nothing to Anthropic or to the authors and has no telemetry.
- **Two small scripts at the start of a session** read the two settings above and add a few lines to the session when one is on. They read no file, call nothing and send nothing.

The exact detail of each is in the [full reference](https://github.com/teradata-labs/surfaces-ui/blob/main/docs/surfaces-analytics.md#what-it-runs-reads-and-sends).

## More

- [Surfaces UI in Claude](https://github.com/teradata-labs/surfaces-ui/blob/main/docs/claude.md): what to install and every way to show data
- [Full reference for this plugin](https://github.com/teradata-labs/surfaces-ui/blob/main/docs/surfaces-analytics.md): every setting, where it works, bringing your own data
- [Where the rows go](https://github.com/teradata-labs/surfaces-ui/blob/main/docs/data-boundary.md): the architecture, the evidence and the open gaps
- For slide decks and reports, the [`surfaces-documents`](https://github.com/teradata-labs/surfaces-ui/blob/main/plugins/surfaces-documents/README.md) plugin, from the same marketplace. It installs on its own.
- Questions and problems: https://github.com/teradata-labs/surfaces-ui/issues

Apache License 2.0.
