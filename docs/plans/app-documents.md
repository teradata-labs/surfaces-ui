# Apps as documents

The goal: developers stop writing a static page of code for each screen and describe their app as documents instead. One shell, written once in this library, reads an app document and runs it: its routes, layouts, pages, state and actions. A developer's own code shrinks to what a document must never hold: sign-in, the server's operations, and components the catalog does not have.

The next stage is planned in [operations](operations.md), [layouts and sites](layouts-and-sites.md), [record components](record-components.md) and [bring your own library](bring-your-own-library.md), with a brief per work session in [sessions](sessions.md).

Nothing in this plan is built yet except where "What is there now" says so. It extends [the sites plan](sites.md) (steps 4 and 5) rather than starting beside it: a site is an app with no state of its own.

## Why

A page is already a document. `PageDocument` is what an agent writes, what a person arranges, what is stored and versioned, and what `SurfaceView`, `mountPage`, `@surfaces-ui/next` and the MCP app all draw. But an app is more than its pages, and everything between the pages is still code. The app `create-surfaces` writes shows it: the dashboard is a `PageDocument`, and the tab that switches between it and the chat is `useState` in `App.tsx`.

So today a developer who wants two screens, a value carried from a list to a detail page, a filter kept in the address, or a button that moves a form to its next step writes React for each. That code is where apps differ from one another, so it is also what an agent cannot change, what a person cannot rearrange, and what has to be reviewed, built and deployed for every change.

Documents cost less to change, too. Measured on this repository's 30 sample pages (see [Getting started](../getting-started.md#which-way-to-write-a-page)), a change to a 12-component dashboard is about 70 tokens as A2UI, and the agent prompt for one kind of page can be 75 to 83% smaller than the full catalog's. An app made of documents is one an agent can keep changing cheaply.

## What a developer writes, before and after

| Part of an app | Today | With app documents |
|---|---|---|
| A screen | A `.tsx` file, or a `PageDocument` wrapped in one | A `PageDocument` in the app document, written as JSON, as JSX markup (`Ui.`) compiled at build time, or by an agent |
| Moving between screens | A router and its route files | `routes` in the document, with `navigate` and `Link` to a route |
| Shared header, side navigation | A layout component | A `layout` whose regions are `PageDocument`s (sites plan, step 4) |
| A value shared by screens | `createStore`, a context, or props | A declared value under `/app` in every page's data model |
| Keeping a filter or a choice | `persist`, `syncUrl` and code that wires them | `keep: "url" \| "session" \| "person"` on the declared value |
| A button that changes the page | An `onAction` handler | An action in the document: `setValue`, `navigate`, `submit`, `run` |
| Saving or changing records | An API route and a handler | An operation the server defines, named by id in the document |
| Theme, locale, catalog | Props in code | Fields of the document |
| Data sources, agents, forms, operations | `surfaces.config.ts` | Unchanged: the server's configuration, never the document |
| Sign-in, permissions, a custom component | Code | Still code |

Developers who prefer JSX keep it. `Ui.` markup already compiles to catalog components (`markupComponents`); a build step that turns each page's markup into its `PageDocument` lets a team write in TSX and ship documents. What changes is what the code is: a description that compiles to a document, not a component with its own state and effects.

## What is there now

| Already in place | Where | What it gives this plan |
|---|---|---|
| `PageDocument`, `validatePage`, `editPage`, `upgradePage` | `packages/spec/src/page.ts` | Pages, their checks, edits and versions. Nothing that takes a page changes |
| The data model, `@path` bindings, `visibleWhen`, inputs, `Form` | `packages/spec` | State inside one page, and conditions on it |
| `createStore`, `derive`, `persist`, `syncUrl`, `withHistory`, `createViewState` | `packages/state` | Every mechanism the shell needs to keep and restore state; the shell wires them from the document |
| Personal layouts (`layoutEdits`, `personalisePage`) | `packages/spec/src/personal.ts` | A person's arrangement replayed over a shipped page on load |
| Routes with values at `/@route`, server rendering that hydrates | `packages/next` (`SitePage`, `siteParams`) | Routes from a document and the first paint on the server, for the site catalog |
| `mountPage` | `packages/page` | One script and one stylesheet; the place for `mountApp` |
| Forms the server owns | `FormService`, `forms` in the config | The pattern for server-defined operations: the document names an id, the server owns the rest |
| Saved surfaces with versions | `view.proto` (`SurfaceKind`) | Storage for app documents with no new service |
| The older `App`, `Page`, `Panel`, `Layout` messages | `view.proto`; `getApp` and `saveApp` are unbuilt on the dev server | Not reused, as the sites plan decided. Mark deprecated; do not remove, since they are published |
| The site document design | [sites.md](sites.md), step 4 | Routes, layouts, page meta and `navigate`; this plan adds state and actions to the same document |

## The app document

One document type: the sites plan's `SiteDocument`, with three fields added. A site leaves them out.

```ts
interface AppDocument extends SiteDocument {
  /** Values shared by every page, under /app in each page's data model. */
  state?: Record<string, StateValue>;
  /** Operations and forms the server defines, by id, so `validateApp` can check every `run` and `submit`. */
  operations?: string[];
  /** Where navigation for the whole app comes from: drawn in a layout region from the routes. */
  nav?: Array<{ label: string; to: string; icon?: string }>;
}

interface StateValue {
  type: "string" | "number" | "boolean" | "object" | "array";
  default?: unknown;
  /** Where the value is kept between visits. */
  keep?: "none" | "url" | "session" | "person";
  /** For "url": the query parameter's name. Defaults to the value's own. */
  param?: string;
}
```

### State, in three scopes

Every page's data model holds three things, all read and written with `{ "@path": … }`, so nothing in the catalog changes:

- `/app/...`: the declared app values. Shared by every page; checked against their declared `type` on every write and on load.
- `/@route/...`: the values in the address (`/customers/:id` gives `/@route/id`). Read-only.
- Everything else: the page's own, as now.

Rows are never state. A data component reads its rows through `DataSource`, and a value bound into state is a choice, an id or a draft, never a result set. This rule already holds for surfaces and stays.

### Actions instead of handlers

A control's action can call these, each a catalog function marked `action: true`, so they are checked like any other:

| Action | What it does | Needs |
|---|---|---|
| `setValue(path, value)` | Writes into the page's or the app's state | Nothing outside the page |
| `navigate(to, values?)` | Goes to a route, with values for its parameters | A router: `mountApp`'s hash router, `AppRouter`, or Next.js |
| `submit(formId)` | Sends a `Form` to the forms backend (as now), then optionally `navigate` | The forms backend |
| `run(operationId, args)` | Asks the server to run an operation it defines (update, delete, call a service), with a person's approval where the server requires it | The operations service (step 6) |

An action the document does not declare still goes to the host through `onAction`, as now. The document never holds a handler, a script or an expression that runs code. That is what makes one from storage or an agent safe to draw.

### Hydration

When an app opens, its state is built in this order. A later step wins over an earlier one:

1. The app document, moved to the current version (`upgradeApp`, as `upgradePage` does for a page).
2. The declared defaults.
3. Values kept for this person (`keep: "person"`, from the server) and this session (`keep: "session"`).
4. Values in the address (`keep: "url"`).
5. The route's values, at `/@route`.
6. The person's layout edits, replayed over each page (`personalisePage`).

A kept value that no longer fits its declared type is dropped and the rest stand, as `persist` already does. On a server (Next.js, static export) steps 1, 2, 4 and 5 run before the first paint, so the page arrives complete and hydrates without a mismatch; steps 3 and 6 need the person and run on the server when it knows them, in the browser otherwise.

### Storage and versions

An app document is a saved surface of a new kind (`SURFACE_KIND_APP` in `view.proto`, `pnpm gen`), kept as JSON with versions like pages and conversations. Values kept per person, and personal layouts, are stored per person beside it on the server, never in the document.

### Agents

An agent changing one page of an app gets that page kind's components (the trimmed prompt, step 1), the app's declared state and its routes: a few hundred tokens for the app, not the whole document. An agent may add a page, a route or a state value through edits checked by `validateApp`, the same way it edits a page today.

## Where code stays

These limits are deliberate:

- **No code in a document.** No custom hooks, effects or expressions. Pure functions (`formatNumber` and the rest) and the actions above are all a document can call.
- **The server owns every write.** A document names an operation; the server defines what it does, checks it and asks for approval. SQL in a document stays read-only.
- **Sign-in and permissions are the host's.** A document can say which role a page is for; only the server can enforce it.
- **A component the catalog does not have is code:** a catalog entry and a renderer, through `extendCatalog`.
- **State is small.** Choices, ids and drafts. Data always comes from queries.

## Steps

Each step lands, and is useful, on its own.

### 1. A trimmed prompt in the agent path

**Built.** `surfaceAgentPrompt(catalog, { components })` (and `catalogPrompt`) writes only the named components, plus a one-line index of the rest; `componentDocs(catalog, names)` writes any of them, and `componentDocsTool` in `@surfaces-ui/agent` gives the model that as `component_docs` (read-only, at most 8 at a time). Changed from the first draft: one fixed set, `commonAnalyticsComponents` (19 of 70: layout, forms, metrics, charts and tables), instead of `PageStudio` picking a set per page kind, because the system prompt is one cached string per agent and a prompt that changes by page would be written to the cache again each time. A page kind's own set (75% smaller for a dashboard, 83% for a form) is still the better choice for a host with one kind of page. Measured on 5 December 2026 with a word-and-symbol estimate, not a tokenizer: the repo's agent prompt went from about 43,700 to 18,400 tokens (42%); the index is about 2,400; reading Explorer costs about 1,700 once, in the turn that needs it. Wired into the repo's `surfaces.config.ts` and the `create-surfaces` template. Tested with a scripted model (it reads Explorer, then draws one that passes the catalog); in the app generation eval of 5 December 2026 live models called `component_docs` 27 times in 42 runs (Sonnet 5.5 8 times, Opus 5.5 14, Fable 5.2 5) and no kept app held a component the catalog refused; whether a surface agent does the same has not been run.

### 2. `setValue` and `navigate`

Two catalog functions marked `action: true`. `setValue` writes into the surface's data model with no host. `navigate` sends a `navigate` event with the route until a router exists (step 4), then goes there. With `setValue` alone, a multi-step form or a wizard needs no host code.

**Built.** `setValue` takes `{ path, value }`, and `value` may be a binding (copy one value to another). `navigate` takes `{ to, values? }` and only a path of this app (`/…`, never `//`, a scheme or a relative path). A surface runs both through `ResolveContext.act`. When the control that ran `setValue` is gone after the change (a step hid it), focus moves to the first control the change showed, else the surface's first control, else the surface itself (WCAG 2.4.3); found in the browser, where focus fell to the page's body. Tested: a three-step wizard as a `PageDocument` (`actions.test.tsx`), and the same document in Chromium through `mountPage`, where it moved through its steps, refused Next until the store was filled, and sent the host only the submit.

### 3. The app document

`AppDocument` in `@surfaces-ui/spec` with `parseApp`, `validateApp`, `upgradeApp` and `editApp`, built with the sites plan's step 4 (routes, layouts, meta) rather than after it. `validateApp` also reports a binding to an undeclared `/app` value, a `navigate` to a route that does not exist and a `run` of an operation not listed. `SURFACE_KIND_APP` in `view.proto`; deprecate the older `App`, `Page`, `Panel` and `Layout` messages.

**Partly built (5 December 2026).** `AppDocument`, `parseApp`, `validateApp` and `upgradeApp` in `@surfaces-ui/spec` (`app.ts`), with route parsing moved there from `@surfaces-ui/next` (`routes.ts`; `next` exports the same names). Built: pages on routes, `state` with `keep` (`none`, `url`, `session`), `nav`, and **slot pages** (`{ route, slot, title }`), routes the host draws with its own component, added because a chat connected to an agent cannot be a document. `validateApp` reports routes, nav targets, every `navigate` (its route and the values it needs), every `Link` to a path, bindings to undeclared `/app` values or to route values the page's route does not take, writes to `/@route`, and each page as `validatePage` sees it. To make list-to-record apps possible with no code: a `DataGrid` takes `rowKey` and an `action`, run when a row is opened with the key at `/@event/key` (any function-call action can now read what its component adds at `/@event`); a filter value may be a binding (`/@route/id`), bound as a parameter; `navigate` fills a route's brackets from its values. Not built: `editApp`, layouts (the shell draws `nav` as a `SideNav`), `operations`, `SURFACE_KIND_APP`, and sites sharing this document.

### 4. Running an app

- `mountApp(element, app, options)` in `@surfaces-ui/page`, with hash routing: an app from one script and one stylesheet.
- `AppRouter` in `@surfaces-ui/spec/react` for a React host with no router: the host gives it the location and a way to change it.
- `@surfaces-ui/next` serves an app document's routes for any catalog, not only the site catalog (today's limit).
- The hydration order above, with server rendering where the host has a server.

**Partly built.** `AppView` in `@surfaces-ui/spec/react` (the `AppRouter` above: the host gives `location` and `onNavigate`), `useHashLocation()` for a React host with no router, and `mountApp` in `@surfaces-ui/page`, which refuses an app `validateApp` finds problems in. Hydration is steps 1, 2, 4 and 5 (document, defaults, session, address, route values). A move focuses the page's `main` (WCAG 2.4.3); an address with no page says so with a link to `/`. Run in Chromium from a plain HTML page through `mountApp` (navigation, a row opening its record, Back and Forward, a shared link to a record, a value kept in the address through a reload, a form moving on, phone width, an unknown address; no console errors, and no axe WCAG 2.2 AA violations on any page at desktop or phone width). Not built: `@surfaces-ui/next` serving app documents, server rendering of an app, personal layouts replayed per page.

### 5. Kept state

`keep: "url"` and `"session"` through `syncUrl` and `persist`. `keep: "person"` through a new call on the server, stored per person and app version, so a person's filters follow them between devices. Personal layouts, which each host keeps for itself today, move to the same place.

**`url` and `session` built** in `AppView` itself rather than through `syncUrl` and `persist`, which hold a store per key: an app's kept values are a few typed fields read and written together. A kept value that no longer fits its type is dropped. `person` is not built.

### 6. Operations the server defines

An `OperationService` in `proto/` (contracts first), shaped like `FormService`: the server's config defines each operation (what it changes, its arguments and their rules, whether a person must approve), and a document names it by id. This is what lets an app that edits records drop its API routes.

### 7. The developer path

- `create-surfaces` writes an app document and the one shell, with no `App.tsx` of the app's own.
- A build step that compiles `Ui.` markup files to the app's `PageDocument`s, for teams that write JSX.
- `surfaces validate` (a CLI) runs `validateApp` in CI, so a broken route or binding fails the build.
- A recipe that turns an app with three screens (a list, a detail page, a form) from TSX into a document, with its test, and the recipes that only need documents rewritten as documents.
- Getting started opens with the app document; per-screen TSX becomes the exception it describes.

**Partly built.** `create-surfaces` now writes `src/app.json` (a dashboard, an orders list that opens each order, the order's page, and the chat as a slot) and one shell, `src/main.tsx`; no `App.tsx` and no file per screen. Created from this checkout with `--from-repo`, installed, typechecked, built with Vite and run in Chromium against the DuckDB data server with the retail sample: the dashboard drew, an order opened from the list showed $233.25, which the database gives for that order, the link back and the chat slot worked, and a shared link opened an order. Agents write apps too: `appAgentPrompt` (about 20,000 tokens trimmed, its example checked by a test) and `appTool` (`write_app`, which returns every problem to the model), in the generate-app recipe, tested through the real Anthropic adapter with scripted replies. **Run against live models on 5 December 2026** ([the eval](../evals/app-generation.md)): 68 runs over six briefs on Sonnet 5.5, Opus 5.5 and Fable 5.2. All 64 kept apps drew clean in Chromium and all 113 figures compared matched the database; before two prompt fixes, 25 of 42 first attempts were refused, each for a table under 160 pixels tall or a filter list kept in the address, and each was fixed in one round. Not built: the markup build step, `surfaces validate`, and moving the other recipes to documents.

## Order and size

| Step | Depends on | Size | Done when |
|---|---|---|---|
| 1. Trimmed prompt (built) | — | Small | An agent fetches a component it was not given, and the prompt is under half its size |
| 2. `setValue`, `navigate` (built) | — | Small | A three-step form works in `mountPage` with no host code |
| 3. App document (partly built) | sites step 4 (built together) | Large | `validateApp` is tested on every recipe's app; a site document is an app document |
| 4. Running an app (partly built: no Next.js) | 3 | Large | The same app document runs in `mountApp`, `AppRouter` and Next.js, and a route's values reach its page |
| 5. Kept state (`url`, `session` built) | 3, 4 | Medium | A filter kept per person is there on another browser; one in the URL survives a reload and a shared link |
| 6. Operations | — (proto first) | Medium | The manage-records recipe runs as a document with no API route |
| 7. Developer path (partly built) | 3, 4 | Medium | `create-surfaces` writes an app with no TSX of its own, and the three-screen recipe has none |

Steps 1, 2 and 6 can start now and in parallel. For the goal, step 7's "done when" is the measure: a new app has no per-screen code.

## Decisions to make

1. **One document or two.** Recommended: one (`AppDocument` extends `SiteDocument`, and a site is an app with no state), so routes, layouts and their tools are built once. The alternative keeps sites simpler to read but builds routing and layouts twice.
2. **Where `keep: "person"` values live.** Recommended: on the server beside personal layouts, per person and app version, so they follow a person between devices; the browser keeps only `session`.
3. **JSX as an authoring path for whole apps.** Recommended: yes, compiled to documents at build time, never run as components with state of their own. It is what makes the move cheap for teams that write TSX today.
4. **How much an agent may change.** Pages, yes. Routes and state: recommended yes, through `editApp`, each change shown to a person before it is kept, as `PageStudio` does for pages. Operations: never; they are the server's.

## Not in this plan

- Code in documents in any form: expressions, scripts, custom hooks.
- Sign-in, roles and permissions, which stay with the host and the server.
- A visual app builder; `PageStudio` and Surfaces Studio grow toward one on top of this.
- Nested layouts and nested routes beyond one level of parameters.
