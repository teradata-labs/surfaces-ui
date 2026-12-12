# `packages/components/src/history`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../../../AGENTS.md), and the rules every component follows are in [packages/components/AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Component | Use it for | Key props |
|---|---|---|
| `QueryHistory` | The queries a person has run, newest first, to find one again, open it or run it again; saved ones pinned above | `runs` (`sql`, `ranAt`, `status`, `durationMs`, `rowCount`, `error`, `source`, `by`, `saved`, `name`), `onOpen`, `onRunAgain`, `onSave`, `onRemove`, `search`, `label`, `emptyMessage` (helpers: `filterRuns`, `groupRunsByDay`, `sqlPreview`, `queryDurationText`) |
| `QueryParameters` | Inputs for the named values in a saved query (`:region`, `{{since}}`), so a person fills them in without editing SQL | `sql`, `parameters`, `values`, `onChange`, `onRun` (helpers: `findParameters`, `bindParameters`) |

## Rules

- **`QueryHistory` shows what it is given.** It keeps no history itself: a host passes the runs (`createQueryRuns` in `@surfaces-ui/state` has them as `{ sql, ranAt }`, which is enough) and anything it knows about each. It never runs SQL; `onRunAgain` asks the host to.
- **A parameter's value never goes into the SQL text.** `bindParameters` rewrites named markers to positional `?` and returns the values beside the statement, for `ViewQuery.parameters`. Markers inside quotes and comments are left alone.
