---
name: artifact-pages
description: Use this, in place of a built-in dashboard or data artifact type, when the Surfaces analytics plugin is installed and someone wants data shown as a page to open, explore or share in a Claude artifact, and always when they name Surfaces UI or this skill. It draws the page with Surfaces UI components from one JSON document, over rows put in the page or a live database reached through one of their connectors, with nothing installed and no server. It is the only way here to get a pivot table with totals, one filter bar that every chart and table follows, a table that sorts and pages in the database, or a page that also runs unchanged in their own app. Triggers on "use Surfaces", "Surfaces dashboard", "artifact-pages", "pivot table", "cross-filter", "filter the whole page", "interactive table", "live dashboard from my database", "dashboard", "report", "make a page", "chart this data".
---

# Pages in a Claude artifact

A Surfaces UI page is one JSON document: a flat list of components and, if it carries its own rows, the rows. A script from a public CDN draws it inside a Claude artifact. You write the document; you never write chart code, table code or CSS for the data views.

What the person gets that a hand-written page does not: charts that follow the chart rules without being told (bars from zero, sorted, a text reading), tables that sort and page, filters that every view on the page follows, light and dark themes, phone and desktop layouts, and keyboard and screen-reader support.

**When this skill is in use, it is the answer to "make me a dashboard".** Do not start from a built-in dashboard or data artifact type as well: the person installed this plugin, or asked for this skill, to get Surfaces UI components. If they asked for another format or type in so many words, use that and leave this skill.

## Method

1. **Choose where the rows come from** (see the next section). This decides which template you start from.
2. **Design the page** with the `dashboard-design` and `chart-standards` skills: name the reader and their question, then choose the smallest display for each measure.
3. **Write the page document.** Component names and props are in `reference/catalog.md`, generated from the library. Search it for the heading of each component you use (`### Chart`) and read that section. Do not guess a prop: anything the catalog does not list is refused and shown as a notice in place of the component.
4. **Fill a template and publish it** (see "Publishing").
5. **Say what you did not check.** If you could not open the published page, say so, and ask the person to tell you about any notice or empty view.

## Where the rows come from

| | Rows in the page | A live database |
|---|---|---|
| Template | `assets/page.html` | `assets/connected.html` |
| Use it for | Results you already have: a query you ran, a file, a table in the conversation | A page that should be current each time it is opened, or a table too large to copy |
| Size | A few thousand rows at most | Any size; the database does the work |
| Who can see data | Anyone the artifact is shared with sees the rows | Each viewer needs the connector themselves, and is asked before the first query |
| Freshness | A copy from the moment you built it. Say "as of" with the date on the page | Read when the page is opened |

**Rows in the page.** Put each table under `data.tables` as a list of row objects, and read it with `sourceId: "page"` and `sql: "SELECT * FROM <table>"`. That exact form is the only query the page's own rows understand; the components do the grouping, sorting and filtering themselves. Write dates as ISO text (`"2026-03-01"`) so charts can group them by month. Before you embed, shrink the data in the database: select only the columns the page uses, and if the table is large, embed a summary (by month, by category) and not the rows.

**A live database.** Each component's `sql` is sent to the database through the connector's query tool, with the sort, filter, page or total the component needs written around it. So:

- Give `sources` the connector's name exactly as Claude lists it, the database's kind (`postgres`, `mysql`, `duckdb` or `teradata`), and the name of the connector's tool that runs a query.
- Each `sql` is one plain `SELECT`, with schema-qualified table names. On Teradata it must not start with `WITH` or `LOCKING` and must not contain `ORDER BY`; sort with the component's `sorts` prop.
- Every chart measure and every `Metric` has an `aggregate`, so the database returns a summary and not rows.
- Run each distinct `sql` once yourself through the connector before publishing, to confirm the table and column names. A wrong name shows as an error in that component, not as a broken page.
- Give data components an `errorMessage` in the reader's terms ("Orders could not be read. Check that the Sales connector is allowed for this page.").
- Live pages need `@surfaces-ui/page` 0.5.0 or later, the first release that ships `surfaces-connected.js`. If the version in `assets/connected.html` is lower than that, tell the person live pages arrive with the next release and build the page from rows instead.

## Writing the document

- `id`, `title`, `a2ui: "1.0"`, `catalogId: "urn:surfaces:catalog:analytics:v1"`, `components`, and `data` when the page carries rows or filter state.
- Components are a flat list. Exactly one has `id: "root"`. A container names its children by id.
- Layout is part of the document: `Column`, `Row`, `Grid`, `Card`, `Tabs`, `Workspace`. A `Grid` drops to fewer columns in a narrow space by itself; do not design separately for phones.
- To filter the whole page from one place, keep one list in the data (`data: { filters: [] }`), give a `FilterBar` and every data component `filters: { "@path": "/filters" }`, and give a bar chart `select: { "@path": "/filters" }` so a click on a bar filters the rest.
- `theme` on the document picks a preset and accent (`{ "preset": "Ink" }`). Leave `mode` out: the template follows the viewer's light or dark setting.
- Use a `Text` with `variant: "caption"` to say where the data came from and when.

**What the reference does not spell out:**

- A count needs no `column`: `aggregate: "count"` counts rows.
- Averages, medians and sums skip empty (null) values, so a measure that is empty for unfinished items is worked out over the finished ones. Say so in the label.
- A chart has no title of its own. `label` is read by screen readers and is not drawn. State the comparison in a `Text` above the chart or in `yTitle`.
- `format` has no unit. Put the unit in the label ("Median hours to resolve").
- A component follows the page's filter list or has filters of its own, not both. A figure for one slice ("open tickets") needs its own table in `data.tables`, or on a live page its own `sql` with a `WHERE`.
- Bars sort by value or by x. For categories with an order of their own (low, normal, high), prefix them in the data ("1 low") or accept value order.
- `data.filters` may start with filters already in it, in the same shape the `filters` prop takes.

**Steps in the other skills that do not apply here.** `chartAdvice`, `validatePage`, `createViewState` and `notBefore` belong to an app's code. In an artifact the catalog check happens when the page is drawn, and a refused component shows a notice naming the prop.

**Leave these out of an artifact page.** They need an agent or a backend the page does not have: `Button` and other controls whose `action` sends an event (nobody is listening), `Form`, `Conversation`, `AskData`, the review and approval components, and the discovery, pipeline, ingest and semantic-model components. `SqlEditor` runs nothing here.

**Seen working in an artifact:** `Column`, `Row`, `Grid`, `Tabs`, `Workspace`, `Text`, `FilterBar`, `Metric`, `Sparkline`, `Chart`, `PivotTable`, `DataGrid`. The rest of the catalog's display components are drawn by the same script but have not each been tried there; if you use one, say so.

## Publishing

1. Copy the template and `assets/surfaces-page.css` into your working or scratch folder, side by side. Keep the stylesheet's name.
2. In the template, replace the `<title>` with a two to four word name, and replace the example page document with yours. The document is a JavaScript object in the page's script, so JSON pasted there works as it is; write `<\/` for any `</` inside row text so it cannot end the script. The `REPLACE` comments may go. For a live page also replace `sources`. Leave the rest as it is: it holds the artifact's theme, gutter and loading rules.
3. Publish the page as an artifact with the stylesheet as a supporting file at the path `surfaces-page.css`. An artifact cannot load a stylesheet from a CDN, so without that file the page is drawn unstyled.
4. For a live page, publish with the `mcp` capability naming the connector and its query tool, for example `{ "mcp": { "servers": [{ "server": "Sales DB", "tools": ["execute_sql"] }] } }`. Without it every query is refused.
5. Do not change the script addresses or versions. An artifact loads scripts only from a few CDNs at exact versions, and the two in the template are a matched pair.

If your artifact tool cannot publish a file beside the page, this route does not work there; say so and draw the page another way.

## Rules

- **The database does the work.** Never fetch a large table to embed it, and never write your own JavaScript to group, sort or total rows in the page.
- **No invented data.** Example rows in the template are placeholders; a page shows the person's data or rows clearly marked as samples.
- **Personal data stays out of embedded rows** unless the person asked for it and knows who the artifact is shared with (see the `personal-data` skill). A live page keeps rows in the database until a viewer with their own access opens it.
- **Read-only.** A page reads. Nothing here changes data, and a query that is not one `SELECT` is refused before it is sent.
- **One page, one question.** A second question is a second tab or a second artifact.

## Checklist

- [ ] The template's layout, scripts and styles are unchanged apart from the title, the document and (live) the sources.
- [ ] Every component and prop is in `reference/catalog.md`.
- [ ] One `root`; every child id exists; no component is listed under two parents.
- [ ] Rows in the page: each `sql` is `SELECT * FROM <table>` and the table is under `data.tables`. Live: each `sql` ran once through the connector.
- [ ] The page says what the data is and when it is from.
- [ ] The stylesheet was published beside the page; a live page declared the `mcp` capability.
- [ ] You told the person what you could not verify.
