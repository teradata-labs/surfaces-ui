# Work sessions for the next stage of apps as documents

One brief per session. A session is one person or one agent, one branch, one pull request. The plans the briefs build are [operations](operations.md), [layouts and sites](layouts-and-sites.md), [bring your own library](bring-your-own-library.md) and [record components](record-components.md), on top of [apps as documents](app-documents.md).

The [package split](package-split.md) is another session's and is not briefed here. It is called **S0** below. It moves the document types and checks to `@surfaces-ui/document` and the React shell to `@surfaces-ui/runtime`, with `@surfaces-ui/spec` exporting both. File paths in the briefs are today's (`packages/spec/src/…`); after S0, find the file where the split put it.

## The gaps, ranked

| Rank | Gap | Why here | Sessions |
|---|---|---|---|
| 1 | No writes | Every app that is not a dashboard changes something. Nothing else on this list makes a records app possible without it | S1, S2 |
| 2 | The catalog has no record components | With writes, the record form is the next thing every such app needs | S5, S6, S9, then S7 |
| 3 | `validateApp` does not check SQL columns | A generated app's likeliest fault is a column that does not exist. Small, and it makes every later model run better | S3 |
| 4 | No live model run | The goal is apps a model generates. Nothing says yet how often one does. A baseline now costs little and tells the rest what to fix | S4, then S16 |
| 5 | No layouts, nested routes or dialog routes; site and app are two types | Real apps have a record with tabs and an edit dialog. Also removes the shell's last component import | S8 |
| 6 | No `editApp`, no `SURFACE_KIND_APP` | An agent must resend a whole app to change a label; an app cannot be stored as one | S10 |
| 7 | Bring your own library is unproven | The design allows it; the split makes it possible; a recipe and three tools make it true | S13, S14 |
| 8 | Next.js does not serve apps; no server rendering of an app | Needed to ship an app where teams already deploy. Waits for layouts | S11 |
| 9 | No users, per-route permissions or `keep: "person"` | Operations already check the caller on the server, which is the part that protects data. The rest is presentation and convenience | S12 |
| 10 | No REST or record binding | `DataSource` is already the adapter. A recipe first; a new binding only on evidence | S15 |
| 11 | Logic is deliberately small | It stays small. What to add is decided from what the sessions could not write as a document, not ahead of them | S16 |

## What every session must hand back

A session is not done when its tests pass. It is done when its pull request holds this evidence. A brief adds to the list; it never takes from it.

1. **Run in Chromium.** The work, in a real browser through Playwright (installed; do not install it again), at desktop (1280 × 800) and phone (390 × 844) size, in light and dark. Not jsdom alone. Screenshots of each state the brief names, saved under `docs/plans/evidence/<session>/` (PNG, device scale 1) and shown in the pull request's description.
2. **axe, WCAG 2.2 AA.** Every page and state in the screenshots, checked as `axeViolations` in `apps/e2e/tests/helpers.ts` does (the WCAG 2.2 A and AA tags, and target size). The report gives the number of violations per page. Zero is the bar. Anything axe cannot check that the brief names (focus order, a live region's words, a drag's other way) is checked by hand and said so.
3. **Keyboard.** Each new interaction done with the keyboard alone, in a Playwright test.
4. **Counts and numbers.** Tests added and the totals for each package touched (`pnpm test`), with `pnpm typecheck`, `pnpm check:boundaries`, `pnpm check:notes` and `pnpm docs:gen` clean. Every number the brief asks for, measured, with how it was measured. An estimate is called an estimate.
5. **No console errors** in the browser runs. The count is reported.
6. **What was not run.** A plain list: what was not tested, not run against a real system, not checked by hand, or not built. "Nothing" is an answer only when it is true.
7. **Notes and docs.** The `AGENTS.md` of each folder touched, `docs/status.md`, `docs/getting-started.md`, `docs/agent-integration.md` and `llms.txt` where an exported API changed, a changeset, and the plan's own "built" paragraph in the style of app-documents.md, with the date.

Rules for all sessions: contracts first (a proto change, then `pnpm gen`; never hand-merge `packages/proto/src/gen`, regenerate it after a merge); no model names in commits, code or docs; sentence case in commit messages; no pull request unless asked.

## The order

```
now            S0 package split (not briefed)    S1 operations: contract and server    S4 model baseline
after S0       S2 run action and shell    S3 data checks    S13 view query and linter    S15 REST recipe
after S2       S5 record form    S8 layouts and one document    S14 own-library recipe (also needs S13)
after S5       S6 lists that act    S7a board    S7b calendar    S7c tree    S7d steps
after S8       S10 editApp and storage    S11 Next.js and the server    S12 viewer and person state
after S5, S6   S9 the proof
last           S16 model run and the logic audit
```

Sessions on one line can run at the same time unless a brief says otherwise. `AppView` (`react/app.tsx`) and `app.ts` are touched by S2, S8, S11 and S12; those four never run at the same time as one another.

---

## S1. Operations: the contract and the server

**Builds:** [operations.md](operations.md), step 1.
**Depends on:** nothing. It touches no file the split moves.
**Alongside:** S0, S4.
**Files:** `proto/surfaces/v1/operations.proto` (new); `packages/proto` (generated); `packages/data/src/operations.ts` (new: `Operations`, `memoryOperations`, `checkOperationArgs`, `OperationSpec`, `operationDefinitions`); `packages/dev-server/src/config.ts`, `server.ts` (where `FormService` is served today), `stores.ts`; `packages/client-connect/src/index.ts`; `proto/AGENTS.md` and each package's note.
**Done means:**
- `buf lint` clean; no published message changed.
- `memoryOperations` passes tests for every status in `OperationStatus`: invalid arguments name each field; `allow` refusing; a HIGH operation answering `NEEDS_APPROVAL` then running only with an answer whose digest matches; a changed argument after approval refused; an expired approval refused; the same idempotency key run once; a batch past the limit refused whole; `PARTIAL` naming what was skipped.
- The dev server serves `OperationService` from `operations` in `surfaces.config.ts`, and the run log holds no argument values (a test reads the log file and looks for one).
- A browser, through the Connect client, runs an operation against the dev server.
**Evidence, besides the common list:** a Playwright run that opens a small page, calls `connectOperations(...).run` for a LOW and a HIGH operation against a running `pnpm serve`, and shows the replies (a screenshot of the page that prints them is enough; there is no UI yet). The run log's content. The count of tests per status.
**Say what was not run:** any engine other than the one the handler used; sign-in (there is none on the dev server).

## S2. Operations: the `run` action and the shell

**Builds:** [operations.md](operations.md), step 2.
**Depends on:** S0, S1.
**Alongside:** S3, S13, S15. Not S8, S11 or S12.
**Files:** `packages/spec/src/functions.ts` (`run`), `dynamic.ts` only if `act` must grow, `app.ts` (`operations`, the `validateApp` checks), `app-prompt.ts`, `react/app.tsx` (`operations`, `confirm`, `/@run`, refresh), a new `react/operations.tsx` (`operationRunner`), the renderers that must pass `notBefore`; `packages/agent/src/app-tool.ts` if `check` must take definitions; `packages/page/src/index.tsx` (`mountApp`'s `operations`).
**Done means:**
- An app document with a button that runs a LOW operation, one that runs a HIGH one, and one with `then: navigate`, works in `mountApp` against `memoryOperations` with no `onAction` handler.
- `validateApp` reports each case listed in the plan, with a test per case, and the app prompt's example with a `run` passes `validateApp`.
- After an operation that `refreshes` a source, a `DataGrid` on that source shows the change with no reload.
- The approval dialog recomputes the digest and refuses to offer approval when it differs (a test tampers with the subject).
**Evidence, besides the common list:** screenshots of: the button working; a field error beside its field; the approval dialog (HIGH, and IRREVERSIBLE with its typed word); the receipt for a partial batch; a refused run. Keyboard: the whole approve flow, with where focus is before, during and after. The live region's words, read from the DOM. Time from press to the grid showing the change, measured over 20 runs against `memoryOperations` (median and worst).
**Say what was not run:** a real server's sign-in; a real database write.

## S3. `validateApp` checks the data

There is no plan document for this one; the design is here.

`validateApp` checks routes, bindings and components but not whether a column exists. `validateAppData(app, catalog, dataSource)` is new and async, beside it:

- Every `sourceId` is one `listSources` gives.
- Every `sql` is run through the source for its columns only (`explain`, or `execute` with a page limit of 0 or 1; the session finds which every `DataSource` answers, `memoryDataSource` included, and uses that), with a limit on how many run at once.
- Against those columns: each filter's and sort's `column`, a `DataGrid`'s `rowKey`, a chart's fields, a `RowList` child's relative paths, a `RecordForm`'s key and fields (once S5 lands).
- A SQL error comes back as a problem at the component, with the backend's message and position.
- `sql` that is a binding is skipped and said to be skipped.

`appTool`'s `check` may return a promise, so `write_app` gives a model the wrong column in the same turn.

**Depends on:** S0.
**Alongside:** S2, S13, S15 (it adds a file; it does not edit `validateApp`).
**Files:** `packages/spec/src/app-data.ts` (new) and its test; `packages/agent/src/app-tool.ts`; `apps/recipes/src/generate-app`; `packages/create-surfaces/template` if its check should run it.
**Done means:** the template's `app.json` passes against the retail sample; a copy with one wrong column, one wrong table, one wrong `rowKey` and one wrong source fails with four problems that name them; the scripted model in the generate-app recipe is given a wrong column and corrects it.
**Evidence, besides the common list:** the four problems as printed. Time to check the template's app against DuckDB in the page and against the dev server (number of queries, total time). In Chromium: the generate-app recipe's page showing the model corrected after the problem (the scripted model; say so).
**Say what was not run:** Teradata, DataFusion and MCP sources, unless a live one was available; then say which.

**Built (5 December 2026).** `validateAppData(app, catalog, dataSource, { concurrency, timeoutMs, signal })` is in `@surfaces-ui/document` (`app-data.ts`), where the split put `validateApp`, and gives `{ problems, skipped, queries, elapsedMs }`. Changed from the brief in two ways. The data source is a shape of two calls (`AppDataSource`: `listSources`, `execute`) that every `DataSource` fits, because `document` may import nothing but zod and tokens. And which props name columns is not written in the check: a catalog's component says so with `query` on its definition (paths with `*`, and `rowChild` for a component drawn per row), since `document` may name no catalog's components; the analytics catalog declares it for Metric, DataGrid, Chart, PivotTable, QueryResult, RowList, Sparkline, BulletGraph, FilterBar, ReportBuilder, Explorer and QueryPlan. Columns come from the header of `execute` with a page limit of 1, the stream left there: `explain` returns a plan and no columns on every source, and a limit of 0 means every row to `memoryDataSource`. A statement shared by several components runs once; 4 run at a time. `appTool`'s `check` may be async; the generate-app recipe's scripted model is given a wrong column, told the columns there are, and corrects it; the `create-surfaces` shell runs the check while developing. Measured on the template's app (8 data components, 3 distinct statements) against the retail sample: 3 queries and 226 ms on DuckDB behind the dev server over Connect (the first check after the server started, in Node on this machine), and 3 queries, 219 ms the first time and 35 ms the second, on DuckDB in the page (Chromium, `performance.now()` around the call). Run in Chromium at 1280 × 800 and 390 × 844, light and dark, with no axe WCAG 2.2 AA violations and no console errors; screenshots in `docs/plans/evidence/S3/`. Not built: `RecordForm`'s key and fields (S5 has not landed), the keys of a grid's `columns.widths` and `columns.labels`, and a check of `ReportBuilder` and `Explorer` shelves against their pills. Not run: Teradata, DataFusion, an MCP source, Postgres or S3; a live model.

## S4. A live model baseline

No plan document; the design is here. `appAgentPrompt` and `write_app` are tested with scripted replies only. This session finds out what a real model does, before the work above changes the answer.

- **Ask for the key first** through the environment's credential request; never put one in a file, a commit or the chat. With no key, the session writes the harness and the prompts, runs them against the scripted model, and reports that the live run was not done.
- **The harness** (`apps/recipes/src/generate-app/eval.ts`): for each prompt, one conversation through the real adapter with `write_app` and the data tools against the retail sample; it records turns until an app passes, problems per turn by kind, input and output tokens, time, and the final document.
- **Twelve prompts**, written down in the repo: four dashboards, four list-and-record apps, four that need what does not exist yet (a record edited, a board, a wizard that saves, a sign-in). The last four measure how a model fails when the catalog cannot do it: does it say so, or invent?
- **Each passing app is opened in Chromium** through `mountApp` against DuckDB in the page: every route visited, console errors and axe violations counted, a screenshot of each first page.

**Depends on:** nothing.
**Alongside:** everything.
**Files:** `apps/recipes/src/generate-app/` (harness, prompts, results); `docs/plans/evidence/S4/`.
**Done means:** a results table in the pull request: per prompt, passed or not, turns, tokens, the kinds of problem, whether the drawn app showed data, axe violations. And a short list: the five most common problems, each with what would prevent it (a prompt line, a check, a component).
**Evidence, besides the common list:** the table; the raw records; the screenshots; the cost in tokens. Which adapter and model id were used goes in the pull request text, not in the repo.
**Say what was not run:** any model not run; any prompt run fewer than three times (run each three times if the budget allows, and give the spread).

## S5. The record form

**Builds:** [record-components.md](record-components.md), section 1 and "Which catalog they go in".
**Depends on:** S2.
**Alongside:** S8 (different files, except that both add to `validateApp`; S5 keeps its checks in `validatePage` and its own file). S14.
**Files:** `packages/spec/src/records.ts` (new: `recordComponents`, `appCatalog`), `react/records.tsx` (new), `page.ts` (`record` on a page), `analytics.ts` (lists the set), `index.ts`; `packages/components/src/form` (what `RecordForm` needs from `FieldInput`); a new folder `packages/components/src/record` with its note; `docs/catalog` (generated); the playground's Components area.
**Done means:**
- A record page reads one record once (`record` on the page), shows it, and `RecordForm` saves a change through an operation; a new record is created and the app moves to its page; a stale save is refused and the draft is kept; a field the server refuses says so beside the field.
- The loaded record is never in the surface's data that `onDataChange` or an agent's turn is given (a test looks for a value).
- Leaving with changes asks first.
- `appCatalog` exists; a record component means the same under `appCatalog` and `analyticsCatalog` (the basics' test, extended).
**Evidence, besides the common list:** screenshots of read mode, edit mode, a field error, the error summary, saving, saved, stale, not found, and the leave prompt. Keyboard: fill, fail, fix and save with no pointer. By hand with a screen reader if one is available, else say it was not: each error announced, the status announced. Prompt size before and after for `analyticsCatalog` (full and trimmed) and for `appCatalog`, by the repo's estimate. The form's HTML from a server render (`renderToString`) showing its fields.
**Say what was not run:** a real database behind the operation, unless the dev server's was used.

## S6. Lists that act

**Builds:** [record-components.md](record-components.md), section 2.
**Depends on:** S5 (the `records.ts` files exist), S2.
**Alongside:** S7a to S7d, S10, S11, S12.
**Files:** `packages/spec/src/analytics.ts` (`DataGrid`'s `selection`, `bulk`, `rowActions`; `RowList`'s `empty`, `columns`, `selection`, paging), `records.ts` (`EmptyState`, `Menu`, `StatusBadge`, `Pagination`), the renderers; `packages/components/src/grid`, `rows`, `table`, `menu`.
**Done means:** in an app document, a person ticks rows and runs an operation on them; chooses "all N that match" and the server receives the query, not keys (a test reads the request); a row's menu runs an action; an empty list shows its empty state; a list of 5,000 rows pages past 200 with each page a query.
**Evidence, besides the common list:** screenshots of each. The requests sent for "all that match", printed. Keyboard: choose rows, open a row's menu and run a bulk action. Rows held in memory after paging to the end of 5,000 (a number, and how it was read).
**Say what was not run:** lists past the size tested.

## S7a. Board · S7b. Calendar · S7c. Tree · S7d. Steps

Four sessions with one brief. **Builds:** [record-components.md](record-components.md), sections 3 to 6.
**Depends on:** S5. S7a to S7c also on S2 (they move things by running an operation).
**Alongside:** each other, S6, S10, S11, S12. Each adds one component folder and one block in `records.ts` and `react/records.tsx`; add at the end of those files to keep merges simple.
**Files:** `packages/components/src/board` (or `calendar`, `tree`, `steps`) with its `AGENTS.md` and `CLAUDE.md` and a line in the components index; `records.ts`, `react/records.tsx`; `patterns.ts` for S7d's wizard.
**Done means:** the component's section of the plan, and:
- **Board:** each column pages on its own; a card moves by drag and by "Move to…"; a refused move goes back and says why.
- **Calendar:** month, week and agenda over one query per range; a narrow container shows the agenda; an event moves by its menu.
- **Tree:** one query per level; the ARIA tree keys.
- **Steps:** the wizard pattern is valid against the catalog, ends in a `run`, and passes the patterns test.
**Evidence, besides the common list:** screenshots of each view and state, narrow and wide. The queries sent while using it, printed, to show nothing loads a whole table (the count and each one's limit). The drag's other way done by keyboard in a test (WCAG 2.5.7). For the calendar: one date near midnight shown correctly in two time zones. `chartAdvice` does not apply; say so.
**Say what was not run:** data sizes past those tested; right-to-left, unless tested.

## S8. Layouts, nested and dialog routes, one document

**Builds:** [layouts-and-sites.md](layouts-and-sites.md), step 1.
**Depends on:** S0, S2 (both change `app.ts` and `AppView`; S2 goes first).
**Alongside:** S5, S14. Not S11 or S12.
**Files:** `packages/spec/src/app.ts` (`layouts`, `meta`, `present`, `over`, the checks), `routes.ts` only if a check needs it, `react/app.tsx`, a new `react/layout-shell.tsx`, `basics.ts` and `site.ts` (`SideNav`, `NavBar` and `Tabs` listing routes), `app-prompt.ts`; `packages/next/src/routes.ts` (`SiteRoutes` as a view of the one document); `packages/page`; `packages/components/src/styles.css` (the shell's grid, the dialog).
**Done means:**
- The template's `app.json`, unchanged, draws the same as before (compare screenshots pixel for pixel, or name each difference).
- `AppView` imports nothing from `@surfaces-ui/components`.
- A record with three tabbed child routes keeps its header's state while moving between them.
- A dialog route opens over its page, closes with Escape, the close button and Back, and a shared link to it draws both.
- `validateApp` reports each case in the plan, a test per case.
- The nextjs-site recipe still builds (`SURFACES_TEST_NEXT=1`).
**Evidence, besides the common list:** before and after screenshots of the template app. Screenshots of each layout preset, the nested record and the dialog, wide and narrow (the drawer open and closed). Keyboard: the skip link, the drawer, the dialog's focus on open and on close (the element focused, read in the test). Landmarks listed from the accessibility tree. The real `next build` result for the site recipe.
**Say what was not run:** an app document served by Next.js (that is S11); a dialog over a dialog (not built).

## S9. The proof: records with no API route

**Builds:** [operations.md](operations.md), step 3, and the "done when" of step 6 in app-documents.md.
**Depends on:** S5, S6.
**Alongside:** S7, S10, S11, S12.
**Files:** `apps/recipes/src/manage-records` (a document version beside the TSX one, with a test, and the prose saying when to use which); `packages/create-surfaces/template` (`app.json` gains an editable order page; `surfaces.config.ts` gains its operations); `packages/seeds` if a sample needs an operation; `docs/recipes` (generated).
**Done means:** the accounts page as an app document does what `Accounts.tsx` does (search, filter, sort and page on the server; one account changed from its row; many at once, "everyone who matches" included; the receipt naming who was skipped; a confirm before turning accounts off) with no component file of its own. A created app (`create-surfaces --from-repo`), installed and built, edits an order against the DuckDB dev server and the list shows the change.
**Evidence, besides the common list:** lines of app-specific code before and after (the TSX recipe against the document; counted, with what was counted). Screenshots of both versions side by side. The created app in Chromium: the edit, the value in the database read back by SQL after the save.
**Say what was not run:** anything `Accounts.tsx` does that the document version could not, each with why. This list feeds S16.

## S10. `editApp` and storage

**Builds:** [layouts-and-sites.md](layouts-and-sites.md), "`editApp` and storage".
**Depends on:** S8.
**Alongside:** S6, S7, S9, S11 (no shared files), S12 only if S12 does not touch `view.proto` at the same time.
**Files:** `packages/spec/src/app-edit.ts` (new); `packages/agent/src/app-tool.ts` (`edit_app`); `app-prompt.ts`; `proto/surfaces/v1/view.proto` (`SURFACE_KIND_APP = 9`, deprecation comments), `packages/proto`; `packages/data/src/library.ts`; the dev server's store.
**Done means:** every edit in the plan has a test, a refused one included; `setRoute` rewrites every `navigate`, `Link` and nav item (a test with all three); an app is saved, listed, opened and rolled back to a version through the library on the dev server; a scripted model changes one label with `edit_app`.
**Evidence, besides the common list:** tokens for a one-label change with `write_app` against `edit_app` on the template app (the repo's estimate, and the numbers). In Chromium: an app opened from the dev server's library, changed, saved, reloaded.
**Say what was not run:** a live model using `edit_app` (S16).

## S11. Next.js and the server

**Builds:** [layouts-and-sites.md](layouts-and-sites.md), step 3.
**Depends on:** S8.
**Alongside:** S6, S7, S9, S10. Not S12.
**Files:** `packages/next/src` (`AppPage`, `appClient` in `client.tsx`, `appParams`, `appMetadata`); `packages/spec/src/react/app.tsx` (no storage read while rendering); `packages/page` (`renderApp`, history routing); a new recipe `apps/recipes/src/nextjs-app`; CI's `nextjs` job.
**Done means:** the template's app document runs in a Next.js app from a real `next build`, as a static export and with a server; the HTML of each route holds its layout, text and form fields before any script runs; hydration reports no mismatch with a session-kept and a URL-kept value set; the question in the plan (does a region keep its state across a move under one catch-all page) is answered by a test, and the answer and the design chosen are written into the plan.
**Evidence, besides the common list:** the Next.js version built with. The served HTML of two routes, with scripts off, as screenshots. Console output of a hydration run (zero warnings is the bar). With a kept filter: whether the first paint shows the default first, and for how long, measured from a trace over 10 loads. Size of the client JavaScript for the app route. Back, Forward and a shared link to a record and to a dialog route.
**Say what was not run:** the Pages Router; hosting anywhere real; older Next.js versions.

## S12. The viewer, per-route roles and `keep: "person"`

No plan document; the design is here. Sign-in stays the host's. This session gives a document a way to know who is looking and to keep their choices.

- **`viewer`** on `AppView`, `mountApp` and `AppPage`: `{ id, name, roles }`, given by the host from its own sign-in. Read-only at `/@viewer` in every page and region.
- **`roles` on a page and a nav item**: the shell does not draw a page the viewer has no role for (it says so, with a link to the start) and leaves it out of the navigation. **This is presentation.** It hides; it does not protect. The data is protected by the server: operations' `allow`, and whatever the host's `DataSource` checks. The docs, the prompt and the type's comment all say so in those words.
- **`keep: "person"`**: a new contract first (`proto`): get and set the kept values for an app and a person, the person taken from the server's session. A `PersonState` interface in `@surfaces-ui/data` with a memory one. Values are checked against the declared type on the way in and out, as session values are. Personal layouts (`personalisePage`) use the same store, replayed per page as the hydration order's step 6.
- `validateApp`: a `keep: "person"` value on an app whose host gives no store is a warning at mount, not a refusal.

**Depends on:** S8.
**Alongside:** S6, S7, S9. Not S2, S8 or S11. Coordinate `view.proto` with S10.
**Files:** `proto/surfaces/v1` (a new file or `view.proto`); `packages/data`; `packages/spec/src/app.ts`, `react/app.tsx`; `packages/dev-server`; `packages/page`; `packages/next`.
**Done means:** a filter kept per person is there in a second browser profile signed in as the same person and absent for another; a page with a role is not drawn and not listed for a viewer without it, and a direct link says so; a kept value of the wrong type is dropped.
**Evidence, besides the common list:** two browser contexts in one Playwright test showing the kept filter follow the person. Screenshots of the not-allowed page. A test that the hidden page's operation is still refused by the server when called directly, to show where protection is.
**Say what was not run:** any real identity provider. The dev server's stand-in for sign-in is a stand-in; say what it is.

## S13. Bring your own library: `useViewQuery` and the linter

**Builds:** [bring-your-own-library.md](bring-your-own-library.md): the hook, the linter, `checkRenderers`, `routes` on a definition, the exported prop schemas.
**Depends on:** S0.
**Alongside:** S2, S3, S15.
**Files:** the runtime package's new `query` entry and its `package.json` exports; `packages/spec/src/catalog.ts` (`routes` on a definition), a new `lint.ts`; `app.ts` only for the `Link` generalisation (coordinate with S2: one small edit, made after S2 merges); `scripts/check-boundaries.mjs` if the split has not added the rule.
**Done means:** `useViewQuery` passes tests against `memoryDataSource`: a sort, a filter and a page each send a new `ViewQuery`; the hook never holds more than a page; a document-set sort wins; a newer query aborts the older; a refresh after `notBefore` moves. `lintCatalog` has a test per check, and run on this repository's three catalogs it reports no errors (or the catalogs are fixed, or the check is wrong: say which). One real table library's server mode is checked against its current docs and written as a tested example.
**Evidence, besides the common list:** in Chromium, a plain HTML table driven by the hook over 100,000 rows in DuckDB in the page: time per page, rows held, requests per sort (numbers). The linter's output on the three catalogs. Which library and version the adapter example was checked against.
**Say what was not run:** other table libraries; engines other than DuckDB in the page.

## S14. Bring your own library: theming and the recipe

**Builds:** [bring-your-own-library.md](bring-your-own-library.md): "Theming" and "The recipe".
**Depends on:** S13, S2 (the recipe runs an operation with its own confirm dialog).
**Alongside:** S5, S8.
**Files:** `apps/recipes/src/own-design-system` (new); the runtime's `styles.css` and its `theme` adapter; `packages/tokens/src/host.ts` (`themeFromTokens`) with a contrast test; `docs/recipes` (generated).
**Done means:** the recipe's app runs with no module from `@surfaces-ui/components` or `@surfaces-ui/icons` in its bundle (a test reads the bundle's module list); the runtime's stylesheet uses only the listed `--sf-*` variables and no literal colour (a test); `themeFromTokens` output passes the presets' contrast tests; a page with Plain's components and this library's `Chart` is themed as one.
**Evidence, besides the common list:** the bundle's size and module list. Screenshots of the Plain app, wide and narrow, light and dark, and of the mixed page. axe on Plain's pages, with a note that Plain's own contrast is Plain's. The linter and `checkRenderers` output for Plain's catalog.
**Say what was not run:** Vue, Web Components, React Native, Arrange with Plain's layout, `mountApp` with Plain's catalog. Each is in the plan's "not covered"; say whether anything was tried.

## S15. Records over a REST API

**Builds:** [record-components.md](record-components.md), "Records that are not in SQL".
**Depends on:** S0 only for imports; S1 if the recipe includes a write.
**Alongside:** S2, S3, S13.
**Files:** `apps/recipes/src/rest-datasource` (new); `docs/recipes` (generated).
**Done means:** a `DataSource` over a small REST API written in the recipe (resources, query parameters for filter, sort and page) draws a list and a record from an app document; a sort or a page is one HTTP request with the right parameters (a test reads them); a filter the API cannot do is refused with a message, never done in the browser.
**Evidence, besides the common list:** the requests printed for a sort, a filter and a page. Screenshots. A written answer to the plan's question: did the SQL shape get in the way, where, and is a `resource` binding worth building.
**Say what was not run:** any real third-party API.

## S16. A live model run on the whole, and the logic audit

No plan document; the design is here.

**The run.** S4's harness and twelve prompts again, with what has been built since (operations, record components, layouts, data checks, `edit_app`), plus four prompts that change an existing app. Same measures, same table, beside S4's.

**The logic audit.** Logic in a document is deliberately small: bindings, `visibleWhen`, pure functions and four actions. This session does not add to it. It collects every place a session or a model could not say something as a document: from S9's list, from each brief's "not run", and from the failed prompts. For each: what was wanted, how often, and the smallest thing that would allow it. The candidates known now, to be confirmed or dropped: a condition with `all`, `any` and `not`; a comparison other than equals; a value worked out from two others. An expression language, scripts and custom hooks stay out, whatever the audit finds; if a need can only be met by one of those, it is a component or an operation, and the audit says which.

**Depends on:** everything else, or whatever has landed when it runs.
**Alongside:** nothing needs to wait for it.
**Files:** `apps/recipes/src/generate-app`; `docs/plans/evidence/S16/`; a short `docs/plans/logic.md` holding the audit and a recommendation.
**Done means:** the two tables side by side; the audit; a recommendation of at most three additions, each with the cases that need it.
**Evidence, besides the common list:** as S4. For each generated app that passes: every route opened in Chromium, a record edited where there is one, console errors and axe violations counted.
**Say what was not run:** as S4.

---

## Decisions these briefs assume

Each plan lists its own. The ones a session will meet first:

1. Screenshots are committed under `docs/plans/evidence/`. If the repository should not hold images, they go in the pull request only and the briefs' paths are dropped.
2. Record components are a set listed by `analyticsCatalog` and by a new `appCatalog` (record-components.md).
3. Nesting is by a layout's parent, not a route tree (layouts-and-sites.md).
4. An operation's approval takes two calls and reuses `ApprovalRequest` (operations.md).
5. `useViewQuery` is a subpath of the runtime package (bring-your-own-library.md); where exactly depends on what the split decides about `@surfaces-ui/data`.
