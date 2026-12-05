# Record components: what apps that are not dashboards need

A plan for the components an app document needs to be a ticket queue, an admin page, a booking tool or a small CRM. Nothing here is built. The briefs are in [sessions.md](sessions.md) (S5, S6, S7, S9 and S15).

It depends on [operations](operations.md): a component that changes a record does it by running an operation, never by itself.

## The gap

The catalog was built for analytics. Read from `docs/catalog/components`, it has 70 components, and for records it has:

| A records app needs | The catalog has | What is missing |
|---|---|---|
| A list that opens a record | `DataGrid` with `rowKey` and an `action` (built for app documents) | Choosing rows, and an action on the chosen ones |
| A list of cards | `RowList`: one child per row, the database sorts, filters and pages, up to 200 rows | Pages beyond 200, an empty state, choosing |
| One record, shown | `KeyValue`, `Text`, `Metric`, each bound to a path | A record loaded once for the whole page: today each component runs its own query |
| One record, edited | `Form`, which appends a submission to a form the server defines | Loading the record into the fields, saving changes, a stale edit, leaving with changes unsaved |
| Steps | `setValue` with `visibleWhen` (a three-step wizard is tested); `StepFlow` shows where agent work stands | A person's own progress through steps |
| A board, a calendar, a tree | Nothing | All of it |
| Row actions, confirm, a receipt | `ActionReceipt` in the catalog; `DataTable`, `SelectionBar`, `Pagination`, `useConfirm`, `StatusBadge` in `@surfaces-ui/components` (the manage-records recipe) but not in the catalog | Catalog entries, and `run` |

## Rules these components keep

They are the repository's rules, restated where a record component is most likely to break them.

- **Rows stay out of the data model.** `RowList` already lays each row into a copy of the model at `/@rows/…`, so the surface's data, and what an agent is sent, never holds rows. A record form does the same: the loaded record lives at `/@record/<id>`, which the shell fills and which is never sent to an agent or kept. Only what a person changed is a draft, and a draft is state.
- **Sort, filter and page in SQL** (rule 2). A board's column, a calendar's month and a tree's level are each a bounded query. None loads a table and arranges it in the browser.
- **A component writes nothing itself.** It runs an operation; the server checks, approves and writes.
- **Every drag has another way** (WCAG 2.5.7). A card moved between columns, an event moved to another day and a node moved in a tree each have a menu and keyboard form. The drag is the shortcut.
- **Dates are UTC** in queries and values, shown in the person's locale.
- **Respond to the container** (rule 11), tokens only (rule 4), Teradata has a form for any SQL the library generates (rule 3).
- **Catalog entry, renderer, example, test against `memoryDataSource`, docs page, playground page.** A component is not done without them (`packages/spec/AGENTS.md`).

## 1. The record form (first)

`RecordForm` shows one record and lets a person change it.

```json
{
  "id": "ticket",
  "component": "RecordForm",
  "sourceId": "support",
  "sql": "SELECT id, subject, status, assignee, resolution, version FROM tickets",
  "key": { "column": "id", "value": { "@path": "/@route/id" } },
  "fields": ["subject", "status", "assignee", "resolution"],
  "save": { "operation": "update-ticket", "then": { "@call": "navigate", "args": { "to": "/tickets" } } },
  "version": "version"
}
```

- **Reading.** The `sql` is one read-only `SELECT`. The key is a filter bound as a parameter (as a `DataGrid`'s filter on `/@route/id` is today), never spliced into the text. More than one row is an error shown in place; none is "not found" with a link back.
- **The fields come from the operation.** `save.operation`'s `args` are `FormField`s: label, type, required, options, limits, `visible_when`. `fields` only chooses which to show and in what order. A field is not described twice (rule 5), and what the form checks is what the server checks (`checkOperationArgs`). A column the operation does not take is shown read-only.
- **Editing.** The record is at `/@record/<id>`; changes are a draft at a path the document names (default `/draft/<id>`), holding only changed fields. "Changed" is draft against record, so setting a field back clears it.
- **Saving** runs the operation with the key, the changed fields and the version, through the same path as `run`: `/@run/<id>` holds the status, field errors show beside their fields, `STALE` offers "Read again" and keeps the draft so the person can compare, and `then` runs when it is done.
- **A new record.** With no `key`, the form starts empty and `save` names a create operation. Its result's key can fill the next route (`then: navigate` with a value from `/@run/<id>/result/id`).
- **Read first, then edit**, with `mode: "read" | "edit"` (default `edit`). In `read` the fields are a description list (what `KeyValue` draws), and an Edit button switches when the person may run the operation.
- **Leaving with changes.** A move away while the draft is not empty asks first. The shell owns this: `AppView` asks every surface for unsaved drafts before a `navigate`, and the browser's own prompt covers closing the tab.
- **Deleting** is not part of the form. It is a `Button` with `run` on a delete operation, which the server marks HIGH or IRREVERSIBLE, so a person approves.
- **Accessibility.** Each field has a label and its error is tied to it (`aria-describedby`, `aria-invalid`); errors are also listed at the top with links to the fields when there are several (WCAG 3.3.1, 3.3.3); Save is `aria-disabled` while saving, never `disabled`; the status ("Saved", "Not saved: 2 fields need attention") is in a live region; the fields are in the server-rendered HTML.

It reuses `FieldInput` and `Form`'s checks (`packages/components/src/form`), which the catalog's `Form` renderer already uses. A team with its own library writes its own renderer over the same catalog entry.

**Reading a record once for a page.** A record page often shows the same record in a heading, a few facts and the form. S5 adds `record` to a page: `{ "record": { "sourceId", "sql", "key" } }` on a `PageDocument` loads one row to `/@record/page`, which any component on the page binds to (`{ "@path": "/@record/page/subject" }`). One query, no row in state. `validatePage` checks its shape; [the data checks](sessions.md) (S3) check its columns.

## 2. Lists that act

- **`DataGrid` gains choosing.** `selection: { "@path": … }` holds the chosen keys of the loaded page (keys are ids, so they are state), or `{ all: true }` for "everyone who matches". A `bulk` list of actions is drawn in a bar (`SelectionBar`), each a `run` with `matching` set to the grid, so "all that match" goes to the server as the query (see operations). Row actions: `rowActions`, a short list of `run` or `navigate` actions drawn in a menu at the row's end, with the row's key at `/@event/key`.
- **`RowList` grows.** Pages past 200 ("Load more" stays, with a `Pagination` form for long lists), an `empty` child drawn when the query returns nothing, a `columns` prop so cards lay out in a fluid grid, and the same `selection`. This is the card list; a new `CardList` component is not added while `RowList` can be it.
- **`EmptyState`**: a line, a second line and one action. Small, and every list needs it.
- **`Menu`**: a button that opens actions. Needed by row actions and by every drag's keyboard form.
- **`StatusBadge` and `Pagination` enter the catalog** as they are.

## 3. Board

`Board` draws rows as cards in columns by one column's value: tickets by status.

- `sourceId`, `sql`, `groupBy` (the column), `columns` (the values in order, each with a label; the server's `choice` options when the move operation has them), `child` (the card, drawn per row as `RowList` does), `rowKey`, `move` (an operation taking the key and the new value), `action` to open a card.
- **Queries.** One grouped count for the column headings, and one paged query per column with a filter on `groupBy`. Each column pages on its own. Nothing loads the whole table.
- **Moving** runs `move`. The card shows as moved at once and goes back, with the reason, if the server refuses. The keyboard and menu form is "Move to…" on each card; the drag uses the same call.
- **In a narrow container** the columns become one list with the column chosen by tabs.
- **Roles.** Each column is a list with its name and count; a card is a list item. A live region says "Moved to Done" or why not.

## 4. Calendar

`Calendar` draws rows on dates: bookings, shifts, due dates.

- `sourceId`, `sql`, `start` and optional `end` (columns), `title` (a column), `view` (`month`, `week`, `agenda`; a binding so the address can keep it), `date` (the day in view, a binding), `rowKey`, `action`, `move` (optional: an operation taking the key and the new start).
- **Queries.** One query for the range in view, as filters on `start` bound as parameters, with a row limit per day and "+3 more" that opens the day.
- **The agenda is the same data as a list**, and is what a narrow container shows. It is the equivalent a screen reader user gets by default; the month grid is a `grid` with dates as headings and arrow keys.
- **Time zones.** Values are UTC. The component shows them in the locale's zone and says which.

## 5. Tree

`Tree` draws rows that have a parent: folders, an org chart, categories.

- `sourceId`, `sql`, `rowKey`, `parent` (the column holding the parent's key), `label`, `action`, `move` (optional).
- **Queries.** One level at a time: the roots, then a node's children when it is opened, each a filter on `parent`. No recursive SQL, so every dialect has it (Teradata included), and a tree of any size opens at once.
- **The ARIA tree pattern**: arrow keys, Home, End, type to find; each node says its level and whether it is open.

## 6. Steps

A wizard needs no new action: `setValue` on `/step` and `visibleWhen` already do it, and S2 adds `run` for the last step.

- **`Steps`**: where a person is in a known list of steps (`current`, bound), with the done ones as links back. It is not `StepFlow`, which reports an agent's work.
- **A pattern, not a component**, for the whole wizard: a valid page in `patterns.ts` (steps, Back and Next that wait for their inputs with `requires`, a review step, a `run` at the end), so an agent copies the shape.

## Which catalog they go in

Today an app uses one catalog, and the site and analytics catalogs share only the basics. A records app should not have to take 70 analytics components to get a form.

- The definitions go in `packages/spec/src/records.ts` as a set, `recordComponents`, with their renderers in `react/records.tsx`, as the basics are a set.
- **`appCatalog` = basics + records.** New. For apps with no charts: a small prompt.
- **`analyticsCatalog` includes them too**, listed in the index and not in `commonAnalyticsComponents`, so the trimmed agent prompt grows by one line each and `component_docs` gives the rest. S5 measures the prompt before and after, by the estimate the repo uses.
- **`siteCatalog` does not.** A site that needs a form with a record uses `extendCatalog(appCatalog, …)` with the site's definitions; S5 exports the site's own definitions as a set (`siteComponents`) if they are not already, so that is one line.
- A team's own catalog takes them with `extendCatalog(appCatalog, { … })`.

The test the basics already have applies: a record component means the same under every catalog that lists it.

## Records that are not in SQL

Today data reaches a page only as read-only SQL on a `DataSource`. Many record apps sit on a REST API.

- **First: `DataSource` is the adapter.** The own-datasource recipe already shows a `DataSource` over an HTTP API. A second recipe (S15) puts one over a REST API of resources: each resource is a table, the adapter accepts `SELECT * FROM <resource>` as `memoryDataSource` does, and maps the `ViewQuery`'s filters, sorts and page to the API's query parameters. Writes go through operations, whose `run` calls the same API. A document written against it is the same document as one over a database.
- **Not now: a second kind of binding.** A `resource` in the document beside `sql` would be a second read path through every data component, the checks and the prompt. It is worth it only if the recipe shows the SQL shape is in the way. S15 says what it found.

## Later, and why not now

| Component | Why it waits |
|---|---|
| Editing cells in a `DataGrid` | A record form covers the need; a grid that edits needs per-cell operations, undo and conflict handling |
| `Timeline` (comments and activity on a record) | A `RowList` of `Message`s does it today; a component when an app needs more |
| File upload | Needs a server contract for storage; `FileBrowser` only lists |
| A search across the whole app | `DataSearch` is for datasets; an app search is a route with a `RowList` first |
| Charts in a record page | Already there: `Chart` with a filter on the route's value |

## Order

1. `RecordForm`, the page's `record`, `appCatalog` (S5). It is the one every records app needs, and it proves operations from a real component.
2. Lists that act, `EmptyState`, `Menu` (S6).
3. The proof: manage-records as a document, and a record page in the `create-surfaces` template (S9).
4. `Board`, `Calendar`, `Tree`, `Steps` (S7a to S7d), in any order, each its own session.
