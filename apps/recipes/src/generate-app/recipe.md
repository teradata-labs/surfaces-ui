# Generate a whole app with Claude

Have Claude write a whole app, several pages with navigation, a list that opens each record, shared filters and forms, as one `AppDocument`, and run it with no code per screen. The document is JSON: you can save it, review it, change it by hand, or ask Claude to change it.

How it fits together:

- `appAgentPrompt(catalog, options)` from `@surfaces-ui/spec` is the system prompt: the app format (routes, `/app` state, `/@route` values, `navigate`, a grid row that opens a record), a worked example that itself passes the checks, and the catalog. `components: commonAnalyticsComponents` writes the common components in full and lists the rest, which Claude reads with `component_docs` when it needs one.
- `appTool` from `@surfaces-ui/agent` is the `write_app` tool. It runs your check (`parseApp`, then `validateApp`, then `validateAppData` against the data), and when the app has problems it returns every one to Claude as the tool's error: a link to a route that does not exist, a route value it does not give, a binding to state it never declared, a component the catalog refuses, and from the data: a source that is not there, SQL that fails, a column its query does not have, with the columns it does. Claude fixes them and sends the app again in the same turn. Only an app with no problems reaches `onApp`.
- `dataTools` gives Claude `list_tables` and `describe_table` (names, types and keys, never values), so the SQL it writes uses real tables and columns.

The agent:

{{file: agent.ts}}

To run what Claude wrote, give the document to `AppView` from `@surfaces-ui/spec/react` with your router's location, or `useHashLocation()` for none; or, in a plain HTML page, `surfaces.mountApp(element, app, { dataSource })` from `@surfaces-ui/page`. A route that needs something a document cannot hold, such as a chat connected to an agent, is a slot (`{ "route": "/chat", "slot": "chat", "title": "Chat" }`) that you fill with `slots` on `AppView`. `create-surfaces` writes an app laid out this way: `src/app.json` and one shell file.

`validateAppData` runs each distinct statement once, for one row, and reads only the header that lists its columns: no row is read, and the same SQL used by five components is one query. `sql` that is a binding cannot be run; it is listed in the report's `skipped`, not in `problems`.

The test drives the real Anthropic adapter with a transport that replays scripted replies, so the model here is scripted. Its first app links to `/customer/[id]` where the route is `/customers/[id]`, and filters on `/app/filters` without declaring it; both problems go back. Its second app is a sound document that totals `lifetime_val`, a column the table does not have: the data check says so and names the columns there are. The third app is kept, and that app is then run: the list opens a customer, whose page shows that customer's lifetime value. It needs no API key and no network.

The scripted model:

{{file: script.ts}}

The test:

{{file: generate-app.test.tsx}}

The same turn can be watched in a browser: `pnpm --filter @surfaces-ui/recipes exec vite src/generate-app` serves a page (`Page.tsx`) that runs it on a press and lists what `write_app` answered each time, above the kept app. The app `create-surfaces` writes is checked against the retail sample the same way in `retail.test.ts`, on DuckDB behind the dev server.

Run against the live API on 5 December 2026 ([the eval](../evals/app-generation.md)): over six briefs, every app Sonnet 5.5, Opus 5.5 and Fable 5.2 had kept ran in a browser with right figures, and about half of first attempts were refused, always for one of two reasons the prompt now covers. `eval/` beside this recipe is the harness; `pnpm eval:apps` runs it with a key, and it is skipped without one.
