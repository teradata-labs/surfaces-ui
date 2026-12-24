---
name: artifact-pages
description: Use this, in place of a built-in dashboard or data artifact type, when the Surfaces analytics plugin is installed and someone wants data shown as a page to open, explore or share in a Claude artifact, and always when they name Surfaces UI or this skill. It draws the page with Surfaces UI components from one JSON document, over rows put in the page or a live database reached through one of their connectors, with nothing installed and no server. It is the only way here to get a pivot table with totals, one filter bar that every chart and table follows, a table that sorts and pages in the database, or a page that also runs unchanged in their own app. Triggers on "use Surfaces", "Surfaces dashboard", "artifact-pages", "pivot table", "cross-filter", "filter the whole page", "interactive table", "live dashboard from my database", "dashboard", "report", "make a page", "chart this data".
---

# Pages in a Claude artifact

A Surfaces UI page is one JSON document: a flat list of components and, if it carries its own rows, the rows. A script from a public CDN draws it inside a Claude artifact. You write the document; you never write chart code, table code or CSS for the data views.

What the person gets that a hand-written page does not: charts that follow the chart rules without being told (bars from zero, sorted, a text reading), tables that sort and page, filters that every view on the page follows, light and dark themes, phone and desktop layouts, and keyboard and screen-reader support.

**When this skill is in use, it is the answer to "make me a dashboard".** Do not start from a built-in dashboard or data artifact type as well: the person installed this plugin, or asked for this skill, to get Surfaces UI components. If they asked for another format or type in so many words, use that and leave this skill.

## Method

1. **Settle what you may read** (see "What you may read"). Ask if the person has not said, and never read more than they agreed to.
2. **Choose where the rows come from** (see the section after). This decides which template you start from.
3. **Design the page** with the `page-design` (its look and structure), `dashboard-design` and `chart-standards` skills: name the reader and their question, then choose the smallest display for each measure.
4. **Write the page document.** Component names and props are in `reference/catalog.md`, generated from the library. Search it for the heading of each component you use (`### Chart`) and read that section. Do not guess a prop: anything the catalog does not list is refused and shown as a notice in place of the component.
5. **Fill a template and publish it** (see "Publishing").
6. **Say what you did not check.** If you could not open the published page, say so, and ask the person to tell you about any notice or empty view.

## What you may read

A page can show data you never read. A live page fetches its own rows from the person's database, so you only need to know the table's shape to build it. How much you read is the person's choice, not yours, and there are three levels:

| Level | You read | You can write | Use it when |
|---|---|---|---|
| **Structure only** | Table and column names and types. No values, not even one row to "check". | A live page: charts, tables, filters. No findings in words, since you have seen none. | The default for a live page, and whenever the data is personal, confidential or not yours to judge |
| **Summaries** | Also grouped totals you ask the database for: counts and sums by category or month | The same live page, with a headline and a short reading of what stands out | The person wants the insight written and agrees to you seeing totals |
| **Rows in the page** | A summary that you then write into the page | A page that holds its own copy and opens without a connector | Small or already-shared data, or a page for people without the connector |

- **A setting can fix the level.** If the session began with a line saying the person set "What Claude may read from your data" (structure only, summaries or rows), that is the most you may read, for the whole session, and a request in the conversation does not raise it: say the setting is in the way and where to change it. With no such line, the rules below apply and you ask before reading more.
- **Default to structure only for a live page: say so in one line, then build.** Do not wait for an answer to that line ("I will build this from column names only, so I will not write findings; say if you want me to read totals for a headline"). Ask and wait only before reading more.
- **Moving up a level takes their yes.** Ask once, plainly. "Show me insights" or "what stands out?" is a yes to summaries. A page for someone without the connector needs a copy in it, so say what you will read to make it and wait for a yes. Reading individual rows about people needs them to have asked for exactly that.
- **At structure only, check a table with something that returns no rows**: the connector's column description tool, or a query that cannot return any (`WHERE 1 = 0`). Never "run it once to see". If a description tool turns out to return sample values or statistics, stop using it and use the query.
- **To check that a view's query is valid without running it, ask the database for its plan** (`EXPLAIN <query>` on Teradata and most others). A plan returns no rows. It does carry the optimizer's estimates of how many rows and groups there are, which is a little more than names and types: say so if the person asks what you saw, and never explain a query that filters on a guessed value to learn whether the value exists.
- **You will not know how values are coded at structure only** (whether a flag is 1 or "Y", what the categories are). Ask the person, or build the view so it does not depend on it, and say what you assumed. Listing a column's distinct values is reading data: it belongs to summaries.
- **At summaries, the database keeps small groups from ever reaching you.** Every query you read groups by a few broad categories and ends in `HAVING COUNT(*) >= 10`; do not fetch small groups and drop them afterwards. Group by bands, never single years or exact amounts, and by at most three columns at once: several narrow columns together pick out one person as surely as a name does. Never group by a name, an account, an email or any identifier. Counts, sums and averages only: a `MIN` or a `MAX` is one person's value. A query you run only to check or diagnose something, such as a copy of what a view sends, follows the same rules.
- **A group the database left out stays left out.** Do not work it out by subtracting from a total, and do not report what it must be ("so nearly all of them left"). Say it was withheld. Subtraction can undo the filter, which is why these rules are a way of keeping to a level and not a guarantee about any one person.
- **These rules hold for the whole conversation, not only while building.** A question about the data after a structure-only page means reading results: say so first, and answer from summaries under the rule above. A question that needs individual records ("who are the ten highest?") is a request for a view, not for you to read them: add a sorted table to the page.
- **Do not open, screenshot or otherwise read a live page that shows rows** when you built it at structure only or summaries. Ask the person what they see.
- **Put the level on the page**, in the caption with the source: "Built from column names only; Claude did not read the data." or "Claude read totals by region and age band to write the summary above; groups under ten are left out." If you later read totals and add a reading to the page, change the caption when you republish. Say in the caption when groups were left out, since totals built from the rest will fall short.
- **A live page gets permission for the one connector and its query tool, and nothing else.** Do not add another capability to it.
- **A live table of people shows identifying columns to whoever opens it**, under their own access. That is the person's database showing them their data; still, leave out columns the page's question does not need.

## Where the rows come from

| | Rows in the page | A live database |
|---|---|---|
| Template | `assets/page.html` | `assets/connected.html` |
| Use it for | Results you already have: a query you ran, a file, a table in the conversation | A page that should be current each time it is opened, or a table too large to copy |
| Size | A few thousand rows at most | Any size; the database does the work |
| Who can see data | Anyone the artifact is shared with sees the rows | Each viewer needs the connector themselves, and is asked before the first query |
| Freshness | A copy from the moment you built it. Say "as of" with the date on the page | Read when the page is opened |
| What you read | A summary, which you write into the page | Nothing but the table's shape, unless the person agrees to more |

**Rows in the page.** Put each table under `data.tables` as a list of row objects, and read it with `sourceId: "page"` and `sql: "SELECT * FROM <table>"`. That exact form is the only query the page's own rows understand; the components do the grouping, sorting and filtering themselves. Write dates as ISO text (`"2026-03-01"`) so charts can group them by month. Before you embed, shrink the data in the database: select only the columns the page uses, and if the table is large, embed a summary (by month, by category) and not the rows.

**A live database.** Each component's `sql` is sent to the database through the connector's query tool, with the sort, filter, page or total the component needs written around it. So:

- A connector that is an MCP server running on the person's own computer is named `host:<its name>` (for example `host:teradata-community`), in `sources` and in the `mcp` capability alike. Such a page works only in the Claude app on a computer that runs that server.
- Give `sources` the connector's name exactly as Claude lists it, the database's kind (`postgres`, `mysql`, `duckdb` or `teradata`), and the name of the connector's tool that runs a query.
- Each `sql` is one plain `SELECT`, with schema-qualified table names. On Teradata it must not start with `WITH` or `LOCKING` and must not contain `ORDER BY`; sort with the component's `sorts` prop.
- Every chart measure and every `Metric` has an `aggregate`, so the database returns a summary and not rows.
- Confirm each table and its column names before publishing, at the level you were given: at structure only, with a tool or a query that returns no rows. A wrong name shows as an error in that component, not as a broken page.
- **Do not set `errorMessage` on a live page.** When a query fails, a component shows what went wrong in plain words already: the connector is not allowed or not connected, with what to do, or the database's own first line (an unknown column, a syntax it refused). A message of your own replaces that, and then neither the person nor you can tell which it was. `emptyMessage` is fine. (Not every component takes these two props: `FilterBar` takes neither, and a prop a component does not list is refused.)
- Live pages need `@surfaces-ui/page` 0.5.0 or later, the first release that ships `surfaces-connected.js`. If the version in `assets/connected.html` is lower than that, tell the person live pages arrive with the next release and build the page from rows instead.

## Writing the document

- `id`, `title`, `a2ui: "1.0"`, `catalogId: "urn:surfaces:catalog:analytics:v1"`, `components`, and `data` when the page carries rows or filter state.
- Components are a flat list. Exactly one has `id: "root"`. A container names its children by id.
- Layout is part of the document: `Column`, `Row`, `Grid`, `Card`, `Tabs`, `Workspace`. A `Grid` drops to fewer columns in a narrow space by itself; do not design separately for phones.
- To filter the whole page from one place, keep one list in the data (`data: { filters: [] }`), give a `FilterBar` and every data component `filters: { "@path": "/filters" }`, and give a bar chart `select: { "@path": "/filters" }` so a click on a bar filters the rest.
- `theme` on the document sets the look: a `preset` and `accent`, and, when the subject and the reader call for it, a `typeface` (or `{ display, body }`), a `scale` (`compact`, `standard`, `bold`), a `neutral` ground, `corners` and a `layout` (`dashboard`, `editorial` for a report to be read, `landing` for bands); the reference lists the values. Choose the look for the subject and reader; do not reuse one. Leave `mode` out: the template follows the viewer's light or dark setting.
- Use a `Text` with `variant: "caption"` to say where the data came from and when.

**What the reference does not spell out:**

- A count needs no `column`: `aggregate: "count"` counts rows.
- A rate over rows that are already totals (leavers and customers by segment) is a ratio of sums, written as a measure with `expression` and `terms` (see `### Chart` in the reference), never an average of rates, which weights a group of ten like a group of ten thousand.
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

1. Copy the template and both stylesheets, `assets/surfaces-page-1.css` and `assets/surfaces-page-2.css`, into your working or scratch folder, side by side. Keep their names. They are one stylesheet in two parts, each small enough to carry; the template links both, the first one first.
2. In the template, replace the `<title>` with a two to four word name, and replace the example page document with yours. The document is a JavaScript object in the page's script, so JSON pasted there works as it is; write `<\/` for any `</` inside row text so it cannot end the script. The `REPLACE` comments may go. For a live page also replace `sources`. Leave the rest as it is: it holds the artifact's theme, gutter and loading rules.
3. Publish the page as an artifact with both stylesheets as supporting files, at the paths `surfaces-page-1.css` and `surfaces-page-2.css`. An artifact cannot load a stylesheet from a CDN, so without them the page is drawn unstyled, and with only one it is drawn half styled.
4. For a live page, publish with the `mcp` capability naming the connector and its query tool, for example `{ "mcp": { "servers": [{ "server": "Sales DB", "tools": ["execute_sql"] }] } }`. Without it every query is refused.
5. Do not change the script addresses or versions. An artifact loads scripts only from a few CDNs at exact versions, and the two in the template are a matched pair.

If your artifact tool cannot publish a file beside the page, this route does not work there; say so and draw the page another way.

## When a view shows an error

A page that fails does so one view at a time, and each says why in its own box. Read the words before changing anything; ask the person to paste them, since you do not open a live page that shows rows.

| What the view says | What it means | What to do |
|---|---|---|
| A dashed notice naming a component and a prop: `FilterBar "bar": / Unrecognized key: "errorMessage"` | The catalog refused the component. Nothing was sent to the database. | Fix that prop from `reference/catalog.md` and republish. |
| "This page reads from … Add it in Claude's settings, under Connectors" | The person opening the page does not have the connector, or for a `host:` connector its server is not running on their computer. | Tell them; nothing in the page is wrong. |
| "This page was not allowed to use …" | They declined the consent prompt, or closed it. | They allow it from the page's permissions and reload. |
| "This page was not published with permission to use …" | The `mcp` capability does not name this connector and tool, exactly as `sources` does. | Republish with the capability matching `sources`. |
| "… did not answer. Try again in a moment." or "… is being asked too often" | The connector was still starting, or the page asked for too much at once. Common on a slow connection and on the first open. | Have them reload once. If it keeps happening on one view, see below. |
| The database's own words: an unknown column or table, a syntax it refused | The query is wrong for this database. | Check the name against the table's columns; on Teradata check for `WITH`, `LOCKING` or `ORDER BY` in the `sql`. |
| A note under a view that the query "was wrapped as written" | On Teradata, the `sql` holds something only a parser could have moved. | Rewrite the `sql` as one plain `SELECT`. |
| Some views draw and one does not, with no clear reason | Too many queries at once for the connector. A pivot with totals sends four, a page of ten views a dozen or more. | Reduce what opens at once: `totals: false` on the pivot, fewer views, or views behind `Tabs`, which load when opened. |

- **Tell the person which of these it is**, in a sentence, with the view's name. "The pivot failed" is not enough; "the pivot's totals ask for four things at once and the connector refused some" is.
- **Change one thing, then ask them to reload.** Put a version in the caption ("Page version 3") so they can tell a cached page from the new one.
- **Never hide an error to make a page look finished.** Do not set `errorMessage` on a live page, and do not remove a view without saying so.
- If the page itself says "The Surfaces UI script did not load", the artifact could not reach the script's address: check that the two script lines are the template's, unchanged.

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
- [ ] You read no more than the level the person agreed to, and the page's caption says which level built it.
- [ ] Rows in the page: each `sql` is `SELECT * FROM <table>` and the table is under `data.tables`. Live: each table and column was confirmed without reading rows, unless a higher level was agreed.
- [ ] The page says what the data is and when it is from.
- [ ] Both stylesheets were published beside the page; a live page declared the `mcp` capability.
- [ ] You told the person what you could not verify.
