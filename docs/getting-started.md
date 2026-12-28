# Getting started

Surfaces UI is a set of React components for data and analytics: tables that stay fast at any size, charts, pivots, SQL editing, schema and catalog browsing, data modelling, chat, and pages an agent can build. It works in your app, a chat reply, a side panel or an MCP frame.

This guide is for people adding it to their own project. If you are an agent, read [agent-integration.md](agent-integration.md) and the [agent prompt](catalog/agent-prompt.md). To build a whole app step by step, with a storefront, a compute console, MUI and web components as worked examples, see [Build an app](build-an-app.md).

## See it running first

Running the playground in this repo is the quickest way to learn what the components do. It takes about five minutes and needs no server, keys or data of your own.

1. **Install and build.** You need Node 22 or later and pnpm 10 (`corepack enable` picks up the pinned version).

   ```bash
   git clone https://github.com/teradata-labs/surfaces-ui.git
   cd surfaces-ui
   pnpm install
   pnpm build
   ```

2. **Start the playground.**

   ```bash
   pnpm dev   # http://localhost:5210
   ```

   With no server running, the playground loads DuckDB into the page. The sidebar badge then reads **DuckDB in this page**.

3. **Optional: start the data server** in a second terminal. Pipelines, kept results and the server's agent need it.

   ```bash
   pnpm serve   # http://localhost:5220
   ```

   The badge changes to **Dev server**. To put a real model behind the agents, set `ANTHROPIC_API_KEY` (or `OPENAI_API_KEY`, or `SURFACES_LOCAL_MODEL_URL` and `SURFACES_LOCAL_MODEL` for a local model) before starting the server. You can also put the key in a git-ignored `.env.local` beside `surfaces.config.ts`. There is no field for a key in the page.

4. **Pick a dataset** in the sidebar under **Data**. There are six synthetic industry models: retail, healthcare, fraud, telco, transportation and manufacturing. Each has keys, descriptions and some deliberately planted data problems. Every area uses the dataset you pick.

### A tour

**Reports and pages** (Build): a report builder, and example dashboards that change when you type an instruction. Try "Add a line chart of revenue by month", then Undo. Until you pick a model, the agent is a scripted demo and says so.

![Pages: a retail dashboard beside an instruction box](images/pages.png)

**Chat** (Build): a thread whose replies are live components. "Chart revenue by month" draws a headline number, a sparkline and a line chart that all query the dataset. "Archive the oldest records" shows an approval. The card shows the exact SQL, asks for a reason and a typed confirmation, and lets you edit the SQL before allowing it.

![Chat: an approval card with the SQL to run, a reason, a typed confirmation and Allow, Deny and Edit](images/approval.png)

**Playground** (Build): builds a surface piece by piece. Add any catalog component, or give the agent on the right an instruction. Its parts are panels you arrange: the surface and the agent show to begin with, and a rail on the right shows and hides the surface's components (edit, re-point or remove one at a time), its JSON and A2UI messages, its data model, and a History that can restore the surface to before any change. Drag a panel by its heading to move it, or use its Move menu. "New surface" starts again.

![Playground: a surface with a revenue number, a sparkline and a bar chart, and the agent panel](images/composer.png)

**Catalog** (Components): all 90 components, each with a live preview, a props form generated from its schema, and the events it sends to an agent. Edit a prop and the preview redraws. The same JSON is what an agent would send.

![Catalog: the Chart component's description, preview, props and events](images/catalog.png)

**SQL workbench** (Data): an object browser, an editor and a result you can see as a table, chart or pivot. Right-click a table (or press Shift+F10) for generated SQL. "SQL sent to the engine" shows exactly what ran.

![SQL workbench: object browser, editor and result grid](images/workbench.png)

**Data model** (Data): tables as cards with primary and foreign keys. Drag a column onto another to join them, then press **Use as query**. Joins the source declares are labelled "Declared", and guesses stay "Inferred" until you confirm them.

![Data model: the retail tables with keys and joins](images/model.png)

**Data catalog** (Data): search tables and columns, open a table's profile, certify or deprecate it, and build the context pack an agent receives. The pack shows the exact text and its token count.

![Data catalog: search, a table profile and the agent context builder](images/discover.png)

**Pipelines** (Data, needs the server): datasets built from one another with quality rules, and checks over each built table (its key never repeats, its references are found, its codes are known). **Run** builds them in DuckDB, where they can be queried like any other table. A full refresh asks you to confirm it first. The same runs work with no browser: `npx surfaces-pipelines run retail-sales` prints each dataset and check and exits 1 when one fails.

A dbt project shows up here too. Point the server at its target directory (`SURFACES_DBT_TARGET`, and `SURFACES_DBT_DATABASE` for a dbt-duckdb file) and the project's models, tests and dbt's own runs appear as a pipeline, read from dbt's artifacts; its semantic models become starter semantic models. dbt still builds it: with `SURFACES_DBT_PROJECT` set, Run asks dbt to build, and without it the project is read only.

![Pipelines: source tables feeding a cleaned view and two gold tables](images/pipelines.png)

**Themes** and **Theme editor** (Components): every preset over the same data, and an editor for accent, radius, density and chart colours. A contrast check runs live as you edit. **Looks** (Components) shows the same views in the five themes that make a page read as a printed report ([looks.md](looks.md)).

![Themes: Ink, Aurora, Sand, Berry, Harbor, Moss, Mono and High contrast over the same data](images/themes.png)

When you have seen enough, the rest of this guide shows how to put the same components in your own app.

## The fastest start

```bash
npx create-surfaces my-app
cd my-app && npm install
npm run serve   # the data server, with six sample datasets; set ANTHROPIC_API_KEY first for the chat
npm run dev     # the app: a dashboard, orders that open each order, and a chat that draws live components
```

The app it writes has no screen written as code. `src/app.json` is the whole app as one document (its pages on routes, its navigation and the values its pages share; see [Apps as documents](#apps-as-documents)), `src/main.tsx` is the shell that connects it to the server and draws the chat in the app's `chat` slot, and `surfaces.config.ts` sets up the server and the agent. It installs the released packages from npm. To try changes that are not released yet, run it from a checkout of this repo after `pnpm build`: `node packages/create-surfaces/dist/cli.js my-app --from-repo .` packs that checkout's packages into `my-app/vendor` and points the app at them.

[Recipes](recipes/README.md) show common jobs as code that is tested in CI.

## What you install

You choose the layers you need. The UI layer never depends on the data layer, so you can bring your own backend.

| You want | Install |
|---|---|
| Components (grid, chart, pivot, editor, explorers, forms) | `@surfaces-ui/components` `@surfaces-ui/data` |
| Pages and views an agent describes in JSON | add `@surfaces-ui/spec` |
| Page and app documents drawn with your own component library, with none of ours | `@surfaces-ui/document` `@surfaces-ui/runtime` ([below](#with-your-own-component-library)) |
| A chat thread with an agent | add `@surfaces-ui/chat` `@surfaces-ui/agent` |
| Shared state, undo, URL sync | add `@surfaces-ui/state` |
| Developer tools for what an agent draws | add `@surfaces-ui/devtools` |
| Our reference backend (DuckDB, Teradata, DataFusion over Connect) | add `@surfaces-ui/client-connect` in the app, and run `@surfaces-ui/dev-server` |
| SQL in the browser with no server | add `@surfaces-ui/datasource-duckdb-wasm` and `@duckdb/duckdb-wasm` |
| An agent backend | `@surfaces-ui/agent-anthropic` (Claude), `@surfaces-ui/agent-openai` (OpenAI-compatible servers), `@surfaces-ui/agent-loom`, or `toolCallingAgent` from `@surfaces-ui/agent` over any model |

React 18 or 19 is a peer dependency. [Packages](packages.md) lists all of them: what each is for, whether you install it yourself, and what it brings with it.

```bash
npm install @surfaces-ui/components @surfaces-ui/data react react-dom
```

> Every package is released at the same version, so give them all the same one; mixing releases is not supported. To try changes that are not released yet, `create-surfaces --from-repo` (above) packs a checkout's packages into the app.

## The three providers

```tsx
import { DataSourceProvider, ThemeProvider } from "@surfaces-ui/components";
import "@surfaces-ui/components/styles.css";

<ThemeProvider>                           {/* sets the --sf-* variables; remembers the person's choice */}
  <DataSourceProvider dataSource={data}>  {/* where queries go */}
    <App />
  </DataSourceProvider>
</ThemeProvider>
```

`DiscoveryProvider` (search, table detail, agent context), `PipelinesProvider`, `FormsProvider` and `SemanticsProvider` (semantic models) are optional. A component that needs one says so when it is missing.

To change how it looks, start with a theme; [styling.md](styling.md) covers scoped themes, `--sf-*` variables, `className`, and `styles.layer.css` for apps whose own CSS should win (Tailwind included).

With TypeScript and Vite, add `/// <reference types="vite/client" />` (or `"types": ["vite/client"]`) so the CSS import type-checks.

## Your data

Every component talks to one interface, `DataSource` from `@surfaces-ui/data`. Components send a `ViewQuery` (your SQL plus sorts, filters, paging, grouping and aggregates), and the backend runs it. Rows are never sorted or filtered in the browser.

No Surfaces UI server is needed in production: `DataSource` and every other service the library uses (forms, operations, agents, storage) is an interface you can implement on your own backend. [adapters.md](adapters.md) lists them, with what each takes and what to give an agent that writes one. An adapter is proved with one call per interface from `@surfaces-ui/data/conformance` (`checkDataSource(mine, { sourceId })`), which reports what it gets wrong in plain words.

Pick one:

```ts
// 1. In memory, for tests, demos and small data.
import { memoryDataSource } from "@surfaces-ui/data";
const data = memoryDataSource({ tables: { sales: rows } });

// 1b. A page's own rows, as JSON writes them: { tables: { bills: [{ due: "2026-01-05", amount: 80 }, ...] } }.
//     Missing keys become null and columns of ISO dates become dates, so charts group them by month.
import { pageDataSource } from "@surfaces-ui/data";
const data = pageDataSource(page.data);   // components use sourceId="page", sql="SELECT * FROM bills"

// 2. Our server (DuckDB, Teradata or DataFusion), over Connect.
import { connectDataSource } from "@surfaces-ui/client-connect";
const data = connectDataSource({ baseUrl: "https://your-server" });

// 3. DuckDB in the page (WebAssembly). Pass bundle URLs from your own build, never a CDN.
import { createDuckDbWasmDataSource, openBrowserDuckDb } from "@surfaces-ui/datasource-duckdb-wasm";

// 4. Your own backend: implement DataSource (execute, count, listTables, describeTable, explain, ...).
```

In the browser, `engine.registerFile(name, file, "csv")` takes a `File` from a picker or a drop and has DuckDB read it from disk a piece at a time, so a large file need not fit in memory; `engine.dropFile(name)` removes the table and the file behind it. For a file read by your own SQL (`read_csv('name')`), `registerDuckDbFile(bindings, name, fileOrBytes)` and `dropDuckDbFile(bindings, name)` do the same without a table.

To run the reference server, put a `surfaces.config.ts` beside your app and run `npx surfaces-dev`. With no config, it serves six sample datasets: retail, healthcare, fraud, telco, transportation and manufacturing. Credentials are named, never written in config: `secret: "LAKE"` reads `LAKE_KEY_ID` and `LAKE_SECRET` from the server's environment.

## A first view

```tsx
import { Chart, DataGrid, QueryResult } from "@surfaces-ui/components";

<DataGrid sourceId="lake" sql="SELECT * FROM orders" height={400} />
<Chart sourceId="lake" sql="SELECT * FROM orders" type="bar" x="region" y={[{ column: "amount", aggregate: "sum" }]} />
<QueryResult sourceId="lake" sql="SELECT * FROM orders" />   {/* table, chart and pivot, with export */}
```

Each component's props, events and an example are in [docs/catalog/components](catalog/components). Components an app places itself rather than an agent (the chats, `PageStudio`, `ThemePicker`, `ConnectionBuilder` and others) have their own pages in [docs/components](components/README.md), with the parts a host supplies in code. The playground (`pnpm dev` in this repo) lets you edit the props and see the result live, under Components, App components included.

### Rows your app holds

Not every table is a query. People, invitations, jobs and keys come from your own server, and `DataTable` draws them, with `SelectionBar` for what to do with the rows chosen and `Pagination` beneath. The table sorts and pages nothing itself: a heading calls `onSortChange` and you fetch that page.

```tsx
import { DataTable, Pagination, SelectionBar, StatusBadge, useConfirm } from "@surfaces-ui/components";

<DataTable
  label="People"
  rows={page.people}
  rowKey={(p) => p.id}
  columns={[
    { id: "name", label: "Name", sortable: true },
    { id: "status", label: "Status", cell: (p) => <StatusBadge label={p.off ? "Turned off" : "On"} tone={p.off ? "danger" : "success"} /> },
  ]}
  sort={sort}
  onSortChange={setSort}
  selected={selected}
  onSelectedChange={setSelected}
/>
<Pagination offset={offset} pageSize={50} total={page.total} onChange={setOffset} />
```

Rows that hold other rows (accounts, an organisation) are a `TreeTable`; with `checkboxes` each row has a check mark and the rows picked are `selected` / `onSelectedChange`, as they are for `DataTable`. `ObjectBrowser` and `FileBrowser` take `checkboxes` too.

`useConfirm` asks before an action that is hard to undo, and `Combobox` suggests as a person types (someone to hand work to). The recipe [Records a person manages](recipes/manage-records.md) puts them together, including acting on everyone a search matches.

## Metrics defined once: semantic models

A semantic model names a query and the dimensions, measures and metrics on it, each with who defined it. Give `Explorer` or `ReportBuilder` a `model` instead of `sourceId` and `sql`, and its pills are the model's fields, so "Refund rate" means the same thing in every report.

```tsx
import { SemanticsProvider, Explorer, useSemanticModel } from "@surfaces-ui/components";
import { memorySemantics } from "@surfaces-ui/data";            // or connectSemantics({ baseUrl }) from @surfaces-ui/client-connect

function Sales() {
  const { model, promote } = useSemanticModel("sales_lines");   // reads from the SemanticsProvider above it
  return model ? <Explorer model={model} onPromote={promote} /> : null;
}

<SemanticsProvider semantics={memorySemantics({ models: [salesLines] })}>
  <Sales />
</SemanticsProvider>
```

A model says what one row is (its grain) and which columns make a row unique, and the engine checks that key before a new model is kept, so sums never count a row twice. Its rows come from a written query, or from tables and joins drawn in the editor: the first table is where the rows come from, the others add detail, each join says which rows it keeps (every row of the first table, by default) and is marked when it could repeat rows, which you can have the engine count. To make one, start with your agent: it reads the tables and proposes the joins, grain, key and fields, and you change any of it before saving. Without an agent, `SemanticModelEditor` given a model of version 0 creates one, and "Draft fields from the columns" fills it from the columns' names and types. A pill a person makes in a report is added to the model from its menu ("Add to the model", key M); every save is a new version, and a save made against an older version is refused. `SemanticModelEditor` shows a draft with what was added, changed and removed before anything is kept. The dev server keeps one JSON file per model in `<storeDir>/semantic/` and checks every save against the data first; the six sample datasets each start with one.

When a pipeline already builds the rows, build the model on that dataset instead: with a `PipelinesProvider` above it, a new model in `SemanticModelEditor` offers "Start from a pipeline dataset", which takes the dataset's grain, key and columns (`semanticModelFromDataset` does the same in code). The pipeline checks that key after every build, and `ModelLineage` says when the dataset was last built, how its checks went and what it reads, in the editor and as one line over every `Explorer` and `ReportBuilder` on the model.

## Pages an agent (or you) describe

A page is plain JSON: a flat list of catalog components with a `root`. Draw it with `SurfaceView`:

```tsx
import { analyticsCatalog, pageSurface } from "@surfaces-ui/spec";
import { SurfaceView, analyticsRenderers } from "@surfaces-ui/spec/react";

<SurfaceView
  surface={pageSurface(page)}
  catalog={analyticsCatalog}
  renderers={analyticsRenderers}
  onAction={(action) => /* a control was used: action.name, action.context */}
  onDataChange={(data) => /* what the person typed */}
  onControlsChange={(id, controls) => /* sorts, filters, columns a person changed, as props */}
/>
```

Every component is checked against the catalog before it is drawn. Anything unknown or malformed is shown as a notice, never rendered.

A person can arrange a page by hand, if you offer it: `useArrange` from `@surfaces-ui/spec/react` frames each component so it can be dragged (or moved by keyboard) before, after or beside another, and resized (a line, the container that takes it and, at an element's sides, the half a new column would take are drawn while it is dragged; nothing is put side by side by resting, only by dropping at those sides, and above or below everything is a drop on the bands a page that lays out across shows or `arrange.toPageEnd`; a component dragged in from your own panel uses `arrange.drag`), and hands you each change as the same A2UI an agent would send, to take in with `editsFromMessages` and `editPage` as one undo step. It is optional: with it off the page draws the same. `PageStudio` takes `arrange` to do this beside its instruction box. With `resizeWhileViewing: true` (`PageStudio`: `resizeWhileViewing`), the width handles between a `Grid`'s or `Row`'s columns and the height handle under a component with a height of its own (a chart or a table, say) or one whose height is set stay while nobody is arranging; pass `arrange.surfaceFrame` as `SurfaceView`'s `frame`. While arranging, a click on a Row, Column, Grid or Card selects it (or pass `selected` and `onSelect` to share your own selection) and shows handles in its gap and at its padding, which drag or step by arrow key from one spacing token to the next (`gap`, `padding`), sent through `apply` like any other change. Each handle is `ResizeHandle` from `@surfaces-ui/components`, which you can also place yourself between two panes of your own: `<ResizeHandle edge="right" value={share} min={0.25} max={0.75} label="Resize the map and the list" unitPixels={(handle) => paneWidth} onChange={setShare} onReset={() => setShare(0.5)} />`. See the recipe [A dashboard a person can arrange](recipes/arrange-dashboard.md).

The same page can be written as JSX. Each catalog component is an element taking exactly its catalog props, and the outermost element draws the whole tree through the same checks:

```tsx
import { analyticsMarkup as Ui } from "@surfaces-ui/spec/react";

<Ui.Grid columns={2}>
  <Ui.Metric sourceId="lake" sql="SELECT * FROM orders" column="amount" aggregate="sum" label="Revenue" format="currency" />
  <Ui.Stat label="Orders" value={{ "@path": "/orders" }} delta="+5.4% vs last quarter" tone="positive" />
</Ui.Grid>
```

`Ui.` is for a page that should behave like an agent's surface: its props checked against the catalog, values bound to the page's data with `{ "@path": … }`, and its events sent back. The outer element reads the whole tree and draws it as one surface, so `Ui.Metric` is not the `Metric` component itself. The renderers load the first time a page draws, so using a few elements does not load every chart and editor up front. In app code that needs none of that, import the components themselves, which a bundler keeps only as you use them:

```tsx
import { Chart, Metric } from "@surfaces-ui/components";
```

`toMarkup(components)` writes a page as that JSX, `toJsonRender(components)` writes it as a json-render spec, and `fromJsonRender(spec)` reads one back. Every page in [the component reference](catalog/components) shows its example all three ways.

### Which way to write a page

Every way below ends as the same catalog components, checked the same way and drawn by the same `SurfaceView`. Pick by who writes the page and whether it will change after it is drawn.

| Write it as | When | Stored as |
|---|---|---|
| A2UI messages | An agent draws or changes a surface: in a chat, through `render_surface`, from an instruction in `PageStudio`. A new surface is one `createSurface`; a change is only what changed | Whatever the host keeps; `editsFromMessages` turns a reply into page edits |
| A `PageDocument` (A2UI as one document) | A page you store, ship, version or let people arrange: dashboards, base views, personal layouts, pages served by `mountPage` or `@surfaces-ui/next` | Itself |
| JSX markup (`Ui.`) | You write a page in code and want it to behave like an agent's surface: props checked, values bound with `{ "@path": … }`, events sent back | A `PageDocument` if you keep it (`markupComponents`) |
| A json-render spec | A tool that already writes json-render (Vercel's Chat SDK, LangChain's generative UI pattern) hands you a view, or you hand one to such a tool | Convert it on the way in with `fromJsonRender` and keep the `PageDocument`; `toJsonRender` writes it back out |
| The components themselves (`@surfaces-ui/components`) | App code that needs none of the above: no catalog checks, no data model, no agent | Your code |

**Store pages as `PageDocument`s, whatever they were written in.** For a page written once the formats cost about the same: over the 30 sample starter pages, a whole page is about 15,200 tokens as A2UI and 14,200 as json-render, and a stored page is drawn without calling a model either way. They part when a page changes. A2UI sends only the change, about 70 tokens on a 12-component dashboard, where json-render has no partial update and sends the whole page again, about 900. Arranging, personal layouts, undo and an agent's edits are all changes, so they all run on A2UI.

**What belongs in the page and what belongs in your code.** A page holds structure, data bindings and the events its controls send: layouts, data views, cross-filters through the data model, forms whose fields appear on an answer (`visibleWhen`), steps shown by a value in the data model. What happens because of an event (saving, permissions, calling a service, choosing the next page) is decided by your code or the agent through `onAction`. A page never holds a handler or a script, which is why one from storage or an agent is safe to draw. So compose the pages and flows people should be able to change; write in code the rules that must not change with them.

## Apps as documents

A whole app can be one document too: an `AppDocument` holds its pages on routes, its navigation and the values its pages share, and `AppView` runs it. Nothing in it is code, so an agent can write it (`appAgentPrompt` and the `write_app` tool, [recipe](recipes/generate-app.md)), a person can change it, and it is stored and reviewed like a page.

```json
{
  "id": "orders", "title": "Orders", "catalogId": "urn:surfaces:catalog:analytics:v1",
  "state": { "filters": { "type": "array", "default": [], "keep": "session" } },
  "nav": [{ "label": "Orders", "to": "/" }, { "label": "Chat", "to": "/chat" }],
  "pages": [
    { "route": "/", "page": { "id": "list", "title": "Orders", "catalogId": "…", "components": [
      { "id": "root", "component": "DataGrid", "sourceId": "retail", "sql": "SELECT * FROM orders",
        "filters": { "@path": "/app/filters" }, "rowKey": "order_id",
        "action": { "functionCall": { "@call": "navigate", "args": { "to": "/orders/[id]", "values": { "id": { "@path": "/@event/key" } } } } } } ] } },
    { "route": "/orders/[id]", "page": { "id": "one", "title": "Order", "catalogId": "…", "components": [
      { "id": "root", "component": "DataGrid", "sourceId": "retail", "sql": "SELECT * FROM order_items",
        "filters": [{ "column": "order_id", "op": "eq", "values": [{ "@path": "/@route/id" }] }] } ] } },
    { "route": "/chat", "slot": "chat", "title": "Chat" }
  ]
}
```

- **Routes** are paths; `[id]` takes a value from the address, which each page reads at `/@route/id`. There must be a page on `/`.
- **Shared values** are declared in `state` and read and written at `/app/<name>` on every page. `keep: "url"` puts one in the address, so a reload and a shared link carry it; `keep: "session"` keeps it for the tab. A `navigate` may carry one as it goes (`"values": { "region": { "@path": "/@event/value" } }`), which is how a bar of a chart opens another page filtered to it. They are small: choices, ids, drafts and filter lists, never rows.
- **Moving between pages** is an action: `navigate` (its `values` fill the route's brackets), a `DataGrid` with `rowKey` that opens a row (the key at `/@event/key`), a `Link` or a `SideNav` item to a route, a `Form` whose `action` goes on after its checks pass. `setValue` changes a value without moving.
- **A record's page** filters its data components by `/@route/id`. The value is bound as a parameter, never written into SQL.
- **One record, read once and changed.** Give the page `"record": { "sourceId", "sql", "key": { "column": "id", "value": { "@path": "/@route/id" } } }` and the row is at `/@record/page` for every component on it (`{ "@path": "/@record/page/subject" }`): one query, and the row is never in the page's data, in `onDataChange` or in what an agent is sent. A `RecordForm` shows it and saves it: `{ "component": "RecordForm", "label": "Ticket", "sourceId", "sql", "recordKey": { "column": "id", "value": { "@path": "/@route/id" } }, "fields": ["subject", "status"], "save": { "operation": "update-ticket" }, "version": "version" }`. Its fields are the arguments of the operation that saves it (label, type, required, options, limits), so a field is described once, on the backend, and what the form checks is what the backend checks. Saving runs that operation with the record whole, its key and its version; a value the backend refuses is said beside its field, several are listed above the fields with a link to each, a save over someone else's change is refused with what was typed kept ("Read it again"), and with no `recordKey` it is a form for a new record whose `save.then` can go to the page of what was made. The app asks before leaving changes that are not saved. For an app with no charts, `appCatalog` and `appRenderers` are the basics and the record components alone; `analyticsCatalog` lists them too.
- **Slots** are routes your code draws (`slots` on `AppView`): what a document cannot hold, such as a chat connected to an agent. The document still owns the route, its place in the navigation and its title.
- **Changing data** is an action too: `run` names an operation the server defines and gives it arguments (`{ "@call": "run", "args": { "operation": "close-ticket", "args": { "id": { "@path": "/@route/id" } }, "then": { "@call": "navigate", "args": { "to": "/tickets" } } } }`). The app lists the ones it uses in `operations`. A document holds no SQL that writes, no table and no address: what an operation does, who may run it and whether a person must approve are the backend's. Give `AppView` (or `mountApp`) an `operations`: any `Operations` from `@surfaces-ui/data`, such as `memoryOperations` for a demo, a client over `fetch` to your own route ([recipe](recipes/own-operations.md)) or `connectOperations` for the dev server. The shell then does the rest: the button says it is working and cannot be pressed twice, a value the server refuses is said beside the field it came from, a refusal is said beside the button, an operation that needs approval asks in a dialog that shows what will run (with a word to type when it cannot be undone), a partial run shows what was left alone, the data components on a source the operation `refreshes` read again, and `then` runs. How it went is at `/@run/<the button's id>`, read-only.
- **Checked before it runs.** `validateApp` reports a route that does not exist, a value a route needs and was not given, a binding to state never declared, a `run` of an operation the app does not list (and, given the backend's definitions with `appOperationChecks`, one the backend does not have or an argument it does not take), and anything the catalog refuses, with where it is. `mountApp` refuses an app with problems; `create-surfaces`'s shell checks its `app.json` when it starts.
- **Checked against the data.** `await validateAppData(app, catalog, dataSource)` asks what `validateApp` cannot know: that every `sourceId` is a source, every `sql` runs, and every column a component names (a filter's, a sort's, a grid's `rowKey`, a chart's fields, the relative paths of a `RowList`'s row) is a column of its query. It gives `{ problems, skipped, queries, elapsedMs }`. Each distinct statement runs once, for one row, and only the header that lists its columns is read; `sql` that is a binding cannot be run and is listed in `skipped`. Any `DataSource` fits. In a catalog of your own, a component says where its source, SQL and column names are with `query` on its definition (`{ columns: ["rowKey", "filters/*/column"] }`).

Running one: `AppView` from `@surfaces-ui/spec/react` with your router's location and a way to change it, or `useHashLocation()` for none (`AppView` from `@surfaces-ui/runtime` with [your own components](#with-your-own-component-library)); `surfaces.mountApp(element, app, { dataSource })` from `@surfaces-ui/page` in a plain HTML page. Not built yet: values kept per person on the server, lists that act on the rows chosen, and serving an app document from `@surfaces-ui/next`. A `Form` still appends a submission to the forms backend, and an event your code handles through `onAction` still works. [docs/plans/app-documents.md](plans/app-documents.md) has the rest of the plan.

## Decks and reports

A slide deck and a written report are documents of their own, beside pages and apps. A `DeckDocument` is a list of slides, each in one of six layouts (`title`, `media`, `split`, `stats`, `figure` and `free`, a canvas where items are placed by hand). A `ReportDocument` is a list of blocks: headings, text, figures and page breaks. A figure is a catalog component, so a chart or a table in a deck is the same one a page draws.

| To | Use |
|---|---|
| Check one | `parseDeck` and `validateDeck(deck, catalog)`, `parseReport` and `validateReport(report, catalog)`, from `@surfaces-ui/document` |
| Change one a slide or a block at a time | `editDeck(deck, edits, catalog)`, `editReport(report, edits, catalog)` |
| Draw one, or let a person edit it | `DeckView`, `ReportView`, `DeckEditor` and `ReportEditor` from `@surfaces-ui/spec/react` |
| Do the same in a plain HTML page or a Claude artifact | `surfaces.mountDocument(element, file, { host })` from `surfaces-document.js` in `@surfaces-ui/page` |
| Have an agent write one | `deckAgentPrompt(catalog)`; in Claude, the [surfaces-documents plugin](../plugins/surfaces-documents/README.md) |
| Save it as a file | `deckToPptx` (`@surfaces-ui/spec/pptx`), `reportToDocx` (`/docx`), `reportToHtml` (`/html`), `reportToMarkdown` (`/markdown`) |

```ts
import { validateDeck } from "@surfaces-ui/document";
import { analyticsCatalog } from "@surfaces-ui/spec";
import { deckToPptx } from "@surfaces-ui/spec/pptx";

const problems = validateDeck(deck, analyticsCatalog);        // empty when the deck can be drawn
const { file } = await deckToPptx(deck, analyticsCatalog);    // the .pptx file, as bytes
```

A file is written in the document's own theme. A plain bar, line, area or pie chart is a chart of PowerPoint's or Word's own, which can be edited there; any other is a picture of itself.

In the repository and not yet released (they come with the release after 0.13.0): `deckFromReport(report)` and `deckFromPage(page)` from `@surfaces-ui/spec`, which turn a report or a dashboard into a deck; `documentToXlsx(document, { rows })` from `@surfaces-ui/spec/xlsx`, an Excel workbook of a document's tables and charts; and `rowsToCsv(rows)` from `@surfaces-ui/components`.

What has been run: every writer has unit tests, PowerPoint files pass an Open XML validator, and one PowerPoint file saved from the page in Claude was opened in PowerPoint. Word and Excel files have not been opened in the real programs, and nothing has been run on Windows ([status](status.md)).

## With your own component library

Two recipes do this whole: [MUI](recipes/mui-components.md), and [web components](recipes/web-components.md) (plain custom elements; React 19 sets their properties and hears their events, and the whole app can be one element too).

The documents and what runs them do not need this library's components. Two packages hold them, and `@surfaces-ui/spec` is those two plus our catalogs and renderers:

- `@surfaces-ui/document` (zod, and `@surfaces-ui/tokens` for the theme contract; no React): `defineCatalog` and `extendCatalog` (a catalog checks a message with `catalog.validateMessage`), `PageDocument` and `AppDocument` with `validatePage`, `validateApp` and `editPage`, `catalogPrompt` and `appAgentPrompt`.
- `@surfaces-ui/runtime` (React, and none of our components): `SurfaceView`, `AppView`, `useSurfaces`, `useHashLocation`, `useAppLinks`. For operations, `AppView` takes `operations` and your own `confirm` (your dialog), `digest` (`approvalDigest` from `@surfaces-ui/data`) and `receipt`; your renderers read `useRunState(component.id)` in a button, `useRunFieldError(path)` in an input and `useRefreshedAt(sourceId)` in a data component. `operationRunner(operations, options)` does the same for one surface outside an app. For records, `AppView` takes `readRecord` (reads the one row a page's `record` names: `recordReader(dataSource)` from `@surfaces-ui/components`, or your own), `leave` (your dialog for "leave without saving?") and `operationDefinitions`; a record editor of your own reads `useOperationDefinition(id)` for its fields, lays what it read with `useRecordSlot(id, row)`, says it has a draft with `useUnsavedChanges(id, unsaved, label)`, and names the prop that holds its operation in `runs` on its catalog entry so `validateApp` checks it.

```bash
npm install @surfaces-ui/document @surfaces-ui/runtime
```

You write a catalog of your components (what an agent is told, the props that are checked, a valid example) and a renderer for each:

```tsx
import { type AppDocument, action, childList, defineCatalog, dynamicString, validateApp } from "@surfaces-ui/document";
import { AppView, type ComponentRenderer, useHashLocation } from "@surfaces-ui/runtime";
import { z } from "zod";

const catalog = defineCatalog({
  id: "urn:acme:catalog:v1",
  title: "Acme",
  description: "Acme's own components.",
  components: {
    Stack: { description: "Lays its children out one under another.", props: { children: childList }, example: { id: "root", component: "Stack", children: ["title"] } },
    Title: { description: "The heading of a page.", props: { text: dynamicString }, example: { id: "title", component: "Title", text: "Tickets" } },
    Press: { description: "A button.", props: { label: z.string(), action }, events: { press: { description: "When pressed." } }, example: { id: "go", component: "Press", label: "Go", action: { event: { name: "go" } } } },
  },
});

const renderers: Record<string, ComponentRenderer> = {
  Stack: ({ component, children }) => <YourStack>{children(component.children)}</YourStack>,
  Title: ({ props }) => <YourHeading>{String(props.text)}</YourHeading>,
  Press: ({ props, component, dispatch }) => <YourButton onClick={() => dispatch(component.action)}>{String(props.label)}</YourButton>,
};

export function App({ app }: { app: AppDocument }) {
  const problems = validateApp(app, catalog); // routes, navigation, state and every component, against your catalog
  return <AppView app={app} catalog={catalog} renderers={renderers} nav={({ items, go }) => <YourNav items={items} onSelect={go} />} {...useHashLocation()} />;
}
```

A renderer is given `props` already checked and resolved (bindings and function calls replaced by values), `component` as the document wrote it, `children` and `child` to draw what it holds, `dispatch` for an action and `setData` for an input. Nothing outside your catalog is drawn: an unknown component or prop shows a notice in its place.

The runtime has no components of its own, so three things are yours to give:

| Prop | What it is given | Left out |
|---|---|---|
| `nav` on `AppView` | `{ title, items, current, go, footer }`, each item with its `href` and whether it is `current` | A plain `nav` holding a list of links, the current one marked with `aria-current` |
| `themeScope` on `SurfaceView` and `AppView` | `{ request, children }`: the look a document asked for (a `ThemeRequest`), to map onto your own theme | The request is left alone and the page is drawn in your look |
| `imageScope` | `{ resolve, children }`, to hand `resolveImage` to your image components' own provider | Your renderers read `useImageResolver()` |

The runtime writes a few class names (`sf-surface`, `sf-app`, `sf-app-main`, `sf-surface-notice`) and no CSS; style them or leave them. `catalogPrompt(catalog)` and `appAgentPrompt(catalog, { example })` are generated from your catalog, and leave out the rules about components it does not have. Arranging by hand (`useArrange`), JSX markup that draws (`createMarkup`) and the analytics and site catalogs stay in `@surfaces-ui/spec`. The recipe [An app document drawn with your own components](recipes/own-components.md) is this, tested, with the list of modules in its bundle.

## Chat with your agent

```tsx
import { Chat } from "@surfaces-ui/chat";

<Chat agent={agent} user={{ id: "u1", name: "Ada" }} storage={browserStorage()} starters={["Show revenue by region"]} />
```

`user` is who decides approvals. `storage` (from `@surfaces-ui/state`) keeps the thread across reloads; leave it out to keep it in memory.

For people who work with data, `AnalyticsChat` adds what they reach for, each only when you pass it: saved conversations they can search, filter, sort and group (`sessions`), files and tables to attach (`attachFiles`, `browse`), the agent, model, skills and connectors (`agents`, from `DescribeAgents`; `providers` groups the Model menu by where models run), and voice (`speech`, with `speechConsent` to ask on first use). Short lists are menus in the composer; "View all…" opens a panel on the rail to the right.

```tsx
import { AnalyticsChat, librarySessions } from "@surfaces-ui/chat";

const agent = connectAgent({ baseUrl }); // send and describeAgents
const { agents } = await agent.describeAgents();
<AnalyticsChat agent={agent} agents={agents} sessions={librarySessions(library)} browse={{ sourceId: "lake" }} />
```

The recipe [A chat for analytics users](recipes/analytics-chat.md) has the whole page.

With `artifacts`, the Artifacts panel lists what the conversation made; `AnalyticsChat` passes its source to it, so an opened query shows its first rows under its SQL, read-only and paged in SQL. When an agent needs something from a person without stopping its run (an answer, a choice, a file, a connector, an approval of held SQL or a review), it draws an `AskCard`, answered through one `answer` event; see "Asking a person without stopping the run" in [agent-integration.md](agent-integration.md).

A host that builds its own chat from the parts (`MessageList`, `ToolSteps`, `Suggestions`, `ChatComposer`) can put its own decisions in the thread and its own choices in the composer. An `actions` part (`ChatActions`) is a row of buttons under a reply, or several alternatives one row each; a press reaches `MessageList`'s `onPartAction(partId, actionId, choiceId?)`, and once it is handled the host sets `outcome`, which replaces the buttons. `ChatComposer` takes `context` (chips for what the message is about that is not data, removable through `onClear`) and `toggles` (checkboxes for the next message, kept by the host):

```tsx
const reply: ChatPart = {
  kind: "actions",
  actions: {
    id: "p1",
    title: "Proposed: 2 added",
    buttons: [
      { id: "discard", label: "Discard" },
      { id: "apply", label: "Apply", variant: "primary", disabled: readOnly, reason: "A viewer cannot change this page" },
    ],
  },
};
<MessageList thread={thread} catalog={catalog} renderers={renderers} onAction={act} onAnswer={answer} onPartAction={(part, action) => decide(part, action)} />
<ChatComposer
  onSend={send}
  context={selected ? [{ label: `About ${selected}`, onClear: () => select(undefined), clearLabel: "Whole page instead" }] : []}
  toggles={[{ id: "ways", label: "Try three ways", checked: ways, onChange: setWays }]}
/>
```

#### Pictures and files in the composer

`attachFiles` answers for each file, and a result can be one of four things: `ref` (a table or file of data, as above), `attachment` (a picture or other file that is not data: a chip with a small thumbnail, given to `onSend` as its third argument and kept on the person's message as an `attachments` part), `taken: true` (the host handled it elsewhere: no chip, no error), or `error`. A result with none of them still reads as failed. A picture's `preview` is an address the host made (a `blob:` URL); it is drawn only if it is http(s), `blob:`, a raster `data:image/` or a path on the same origin, and it never comes from a model. An agent turn takes text and data references only, so a host that wants the model to see a picture sends it by its own means.

```tsx
const composer = useRef<ComposerHandle>(null);
const panel = useRef<HTMLDivElement>(null);

<div ref={panel}>
  <ChatComposer
    onSend={(text, refs, attachments) => send(text, refs, attachments)}
    attachFiles={async (files) => files.map((file) => (file.type.startsWith("image/") ? { file, attachment: { name: file.name, mediaType: file.type, preview: URL.createObjectURL(file) } } : { file, taken: true }))}
    accept="image/*,.csv"
    uploadDetail="Pictures, or CSV files to read as tables"
    dropTarget={panel}      // files dropped anywhere on the panel get the composer's "Reading…" chips
    handleRef={composer}    // composer.current.attach(files) hands files in from your own drop handling
  />
</div>
```

#### Images an agent names

The catalog's `Image` (`src`, required `alt`, `caption`, `width`, `height`, `fit`, `maxHeight`) and a Markdown `![alt](src)` never load the address an agent wrote. They draw only what the host's resolver returns for it, and show the `alt` text when there is no resolver or it knows nothing of `src`. Give the resolver once: `resolveImage` on `SurfaceView`, `MessageList`, `Chat` or `AnalyticsChat`, or an `ImageResolverProvider` above them. It may return http(s), a `blob:`, a raster `data:image/` or a same-origin path.

```tsx
<AnalyticsChat agent={agent} resolveImage={(src) => attachments.get(src)?.url} />
```

`agent` is any `AgentBackend`:

```ts
interface AgentBackend {
  send(request: SendRequest, options?: { signal?: AbortSignal }): AsyncIterable<SendResponse>;
}
```

- **On your server, over Connect:** give `surfaces.config.ts` an `agent` and use `connectAgent({ baseUrl })` from `@surfaces-ui/client-connect` in the browser. Model keys stay on the server.
- **Claude:** `anthropicAgent({ client: new Anthropic(), system })` from `@surfaces-ui/agent-anthropic`, on a server. It defaults to `claude-sonnet-5-5` and turns on server-side refusal fallbacks (`fallbacks: false` to turn them off).
- **OpenAI-compatible servers** (OpenAI, Ollama, vLLM, LM Studio): `openAiCompatibleAgent({ baseUrl, model, system })` from `@surfaces-ui/agent-openai`.
- **Loom:** `loomAgent({ baseUrl, token })` from `@surfaces-ui/agent-loom`, where `token` is a function that returns the bearer token for each request.
- **Any other model that calls tools:** `toolCallingAgent({ system, complete })` from `@surfaces-ui/agent`. You write `complete`, which maps the adapter's neutral messages and tools onto your provider's API. The model draws by calling `render_surface`.
- **Your own service:** implement `send` against the `AgentService` contract in `proto/surfaces/v1/agent.proto`.

What the agent receives and what it may send back is described in [agent-integration.md](agent-integration.md).

## Theming

```tsx
import { ThemePicker } from "@surfaces-ui/components";
<ThemePicker />   // presets, accent, radius, font, density, light/dark
```

Everything is drawn from `--sf-*` CSS variables, generated from one theme document (`@surfaces-ui/tokens`). That includes the chart colours (`--sf-series-*`) and code highlighting (`--sf-code-keyword`, `-string`, `-number`, `-literal`, `-comment`, `-property`, `-function`, `-type`, `-punctuation`). To change code colours, put them in the theme:

```ts
parseTheme({ ...theme, code: { dark: { keyword: "#C792EA" } } }, defaultTheme);
```

Each colour is adjusted until it reads at 4.5:1 on the theme's background and surfaces, so a theme cannot make code unreadable. To theme one region, use `<ThemeProvider scope="scoped">`. To export a theme as CSS, call `themeCss(theme)`. An app with its own look starts from the preset closest to it (`presetByName("Sand")`) or passes its own theme document.

## Words and numbers

Numbers and dates are written in `en-US` and the words on screen are English until you say otherwise. Wrap the page once:

```tsx
import { SurfacesText } from "@surfaces-ui/components";

<SurfacesText locale="de-DE" labels={{ "grid.copyValue": "Copy" }}>
  <QueryResult sourceId="main" sql="SELECT * FROM sales" />
</SurfacesText>
```

- `locale` sets how every number and date is written (1.234,5 in German). `labels` replaces any of the words, by name; the rest stay English. A wrong name is a type error.
- The names and their English text are in `defaultLabels` (`grid.*`, `result.*`, `chart.*`, `pivot.*`, `filter.*`, `form.*`, `plan.*`, `receipt.*`, `report.*`, `cell.null`, `cell.true`, `cell.false`). `{count}`-style markers are filled in when the words are shown.
- An app for people who do not write SQL can use plain words: `"result.sqlSent": "The question as the computer asked it"`, `"cell.null": "–"`.
- Both are page-wide: one locale and one set of words per page. Without React, call `setLocale("de-DE")` and `setLabels({...})` before the components render; `resetLabels()` goes back to English, and `label(name, values)` and `numberFormat(options)` give the same text and number formats to your own code.
- The SQL editor, catalog, pipelines and model diagrams keep their English words: they are for people who work with SQL.

## Dev tools

Wrap the app once and everything the library does inside it is recorded and shown: every message an agent sent (as it arrived, as it was read, and what the catalog said about it), each component drawn, problems, state, the events sent back, agent turns, and calls to your backends with their SQL and timings.

```tsx
import { SurfacesDevTools } from "@surfaces-ui/devtools";

<SurfacesDevTools>
  <App />
</SurfacesDevTools>
```

- A small button at the corner of the page, and Ctrl+Shift+D (⌘⇧D on a Mac), open a panel docked to the bottom or the side. It resizes, and can move to a window of its own.
- **Time travel.** The scrubber picks a step; the Surface pane draws each surface as it stood then, read-only. The data is queried again, live, so numbers are today's; nothing pressed there reaches the agent.
- **Find a component, and what it did.** Pick one in the Components pane, or press "Pick a component on the page" and click it there. It is outlined where it is drawn, and the timeline, messages, events and service calls are narrowed to that component: the messages that sent it, its queries with their SQL, its problems. The "Only …" chip clears it. **Likely cause** lists what the recording says is wrong with it, most likely first (the message was refused, the catalog did not accept a prop, nothing draws it, a binding points at nothing, its query failed or came back empty), each with a Show button. It is worked out by fixed rules, not a model, so it can only say what was recorded.
- **No wiring.** `DataSourceProvider`, `DiscoveryProvider`, `PipelinesProvider`, `SemanticsProvider`, `SurfaceView`, `useSurfaces`, `useChat` and `Chat` notice the tools above them and record themselves. A backend you call outside those is wrapped by hand: `traceDataSource(dataSource, recorder)`, `traceAgent(agent, recorder)` or `traceService("Orders", service, recorder)` from `@surfaces-ui/trace`, with `useRecorder()` from `@surfaces-ui/trace/react` for the recorder.
- **On in development, absent in production.** `enabled` defaults to `process.env.NODE_ENV !== "production"`. Off, the component renders its children and nothing else, records nothing, and loads none of the panel. To offer the tools to some people in production, pass your own rule: `enabled={user.isDeveloper}`. No URL or stored value turns them on.
- **A trace never holds row values or credentials.** It holds names, SQL text, counts, timings, errors, notices, and the filter values a person chose. It stays in the page: at most 2,000 events (`limit`), in memory.
- `performanceTracks` also shows spans as custom tracks in the Performance panel of Chrome's developer tools.

Without the widget, `createRecorder()` with `<TraceProvider recorder={recorder}>` records the same events for your own use (`recorder.get()`, `recorder.subscribe`), and `DevToolsPanel` from `@surfaces-ui/devtools/panel` shows any feed of them.

## Delivering somewhere else

- **MCP Apps** (Claude and other MCP hosts): `registerSurfacesApps(server, { dataSource, appHtml })` from `@surfaces-ui/mcp`, or `npx surfaces-mcp install --dir <repo>`.
- **Static site**: use the DuckDB-wasm data source; nothing needs a server.
- **A Next.js app**: `@surfaces-ui/next` serves site-catalog pages as the app's routes, rendered to HTML on the server, with static export: `siteParams` for `generateStaticParams`, `siteMetadata` for `generateMetadata` and `<SitePage site={site} params={params} />` in `app/[[...route]]/page.tsx`. To use Surfaces for only part of a page you write yourself, put `<SurfaceSection page={page} />` in it. See the recipe [Serve a site's pages from Next.js](recipes/nextjs-site.md). To put a data view into a page of your own instead, see [Embed in a Next.js app](recipes/nextjs-embed.md).
- **A plain HTML page with no build step** (an app's web view): `@surfaces-ui/page` is one script and one stylesheet; `surfaces.mountPage(element, page, { theme })` draws a page over its own rows. ECharts is left out, so the page loads its own copy. See [packages/page](../packages/page/README.md). When a design needs a layout and words of its own, `surfaces.defineElements({ theme })` draws catalog components as HTML elements (`<sf-chart>`, `<sf-metric>`) placed by the page's own HTML and CSS, sharing one data model: [Custom pages in plain HTML](html-elements.md).
- **A deck or a report to work on, in a plain HTML page or a Claude artifact**: `surfaces.mountDocument(element, file, { host })` from the same package's `surfaces-document.js`; see [Decks and reports](#decks-and-reports).

## Size

Every catalog component has a renderer, ECharts and CodeMirror among them: about 430 KB gzipped. `Chat` and `PageStudio` load them on first use (`lazyAnalyticsRenderers` from `@surfaces-ui/spec/react`), so a page with a chat starts at about 160 KB gzipped and fetches the rest when the first surface is drawn. Pass `lazyAnalyticsRenderers` to your own `SurfaceView` to do the same, and call `preloadRenderers()` when you know a surface is coming. An app that imports only a few components directly gets only those.

## Rules worth knowing

- Queries are read-only: a single `SELECT` or `WITH`. Writes go through pipelines, forms and operations the server defines (in production, your own backend runs `createOperationHandler` from `@surfaces-ui/data/server` in a route of its own, with no Surfaces server: [recipe](recipes/own-operations.md); in development, `operations` in `surfaces.config.ts`, served as `OperationService` and reached with `connectOperations`: a client sends an operation's id and arguments, the server checks them and the caller, and a risky one runs only after a person approves exactly those arguments); a pipeline an agent proposes is saved only when a person approves it in a `DatasetReview`, and only on a server with `savedPipelines: true`.
- Data values are not sent to a model or indexed unless a source is listed in `allowSampleValues`.
- SQL an agent proposes is shown and offered, never run on its own.
- Accessibility target: WCAG 2.2 AA. See [accessibility.md](accessibility.md) for the keys.
