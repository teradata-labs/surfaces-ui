---
name: surfaces-html-pages
description: Draft. Use when someone wants a data page with a layout or look of its own (an editorial report, a branded dashboard, a page that mixes prose and live figures). You write the page as plain HTML and CSS and place Surfaces UI components in it as elements, `<sf-chart>`, `<sf-metric>`, `<sf-data-grid>`. The components are listed here one line each; each has a reference file to read before use.
---

# Data pages in plain HTML

A page here is your own HTML and CSS with Surfaces UI components placed in it as custom elements. You own the layout, the type and the words. The elements own everything about data: the query, the chart's form, sorting and paging in the database, the table behind every chart, keyboard and screen-reader support.

Use `artifact-pages` instead when a plain dashboard will do: a page document is shorter, is checked as a whole before it is drawn, and can be arranged by hand afterwards. Use this when the layout is the point.

## Method

1. **Settle what you may read**, as `artifact-pages` says. The same three levels hold here.
2. **Design the page as freely as you would with no library at all.** The layout, the type scale, the spacing, the grid, the hero, the tables of your own and every decoration are yours, written in your own HTML and CSS with whatever values the design needs (your own sizes in `rem`, `px` or `clamp()`, your own hex colours, your own web-safe font stacks). If a design skill is loaded, follow it fully for all of that. Surfaces UI is only how the charts, figures, data tables and filters get drawn: everything around them is your page.
3. **Put the palette in a theme, not in your CSS.** The plan's colours are the theme's six for each mode: `background`, `surface`, `text`, `muted`, `accent`, `onAccent`. Write the theme out whole, `{ name, radius, font: "system", density: "comfortable", display, chrome, light: {…}, dark: {…} }`, with no `charts`, and pass it to `surfaces.defineElements({ theme })`: the charts then lead with your accent itself, with companions chosen from the library's tested hues. (A theme spread from a preset in `surfaces.presets` keeps that preset's chart colours.) The library derives every other colour and adjusts any that would not be readable, so light and dark both hold.
4. **Keep the elements in step with your page.** The colours you chose go into the theme as well as your CSS (the same hex values), so a chart's bars are your accent and its text is your text colour; `var(--sf-color-accent)`, `var(--sf-color-text)`, `var(--sf-color-muted)`, `var(--sf-color-bg)` and `var(--sf-font-display)` are there when you want your CSS to follow the theme, and you may ignore them. The library does not paint the page: set the background and text colour on `body` yourself. Give an element room by sizing the box you put it in.
5. **Place an element for each data view.** Names and props are the catalog's (the list under "The components" below, and one file for each in `reference/components/`): the tag is `sf-` and the component's name in kebab case, a prop is an attribute in kebab case, a list, object or binding is JSON in the attribute, and a true-or-false prop is the bare attribute (`horizontal`). Do not guess a prop: one the catalog does not list is refused, and the element shows a notice.
6. **Open the page and read the console** if you can. Every refusal is logged and sent as an `sf-problem` event. Take a screenshot at desktop and phone width, in light and dark, and remove one thing before you publish.

## The elements

```html
<sf-metric source-id="page" sql="SELECT * FROM crossings" filters='{"@path":"/filters"}'
  column="passengers" aggregate="sum" label="Passengers carried" format="compact"></sf-metric>

<sf-chart source-id="page" sql="SELECT * FROM crossings" filters='{"@path":"/filters"}'
  type="line" x="day" x-grain="week" y='[{"column":"passengers","aggregate":"sum","label":"Passengers"}]'
  height="320" label="Passengers carried each week"></sf-chart>

<script type="application/json" data-sf-table="crossings">[{ "day": "2026-06-01", "route": "Ardmore", "passengers": 131 }]</script>
<script>var page = surfaces.defineElements({ theme: theme, data: { filters: [] } });</script>
```

- **Layout components have no element.** Column, Row, Grid, Card and Tabs are your HTML's job.
- **Every element is in one shared data model.** Bind each view's `filters` to the same path and one `<sf-filter-bar>` drives them all, as in a page document.
- **Your own controls can drive the views.** `page.setData("/filters", [...])` writes the model; the `sf-data` event on `document` tells you when anything changed it. Use a real `<button>` with `aria-pressed`, at least `--sf-target-min` tall, with visible focus.
- **Give each element a block to sit in**: a grid cell, a `div`, a `section`. An element measures its own box to decide how to draw, so it cannot sit inline in a sentence.
- **A thing keeps its colour by slot, never by a colour you name.** `slot` on a measure (`y='[{"column":"mw","aggregate":"sum","slot":2}]'`) or `split-slots='{"Wind":1,"Solar":2,"Hydro":3,"Diesel":4}'` on a chart with `split-by` gives each value one of the theme's series colours, the same in every chart and whatever a filter removes. Slot 1 is your accent.
- **Keep one copy of a choice.** A chart's `select` and your own control should write the same filter list at the same path, and your control should read what is chosen from that list (its bound prop), not from a second value of its own, or the two will disagree.
- **Nothing is kept when the page reloads.** The model starts from `data` each time.
- **A figure can stand with no card**: with `chrome: "rules"` in the theme every metric is its label and number alone, with no box and no line (`chrome: "outlines"` gives it a hairline cell), and `<sf-metric plain>` does the same for one metric in a theme of panes. Either way, on or above it `--sf-figure-size` sizes the number, `--sf-figure-font` sets its face (your display face) and `--sf-figure-weight` its weight. Use it where your layout sets figures out itself.
- **A table can be rules alone**: `chrome: "rules"` in the theme, or `<sf-data-grid plain>` for one table, takes away the outer edge, the filled header and footer, the striped rows and the query time. The buttons in its footer keep their fill.
- **Give a table's columns their widths** (`columns='{"widths":{"month":90}}'`, in pixels) when it has more than five or six: the default widths can run past the table's edge, and the last column is then reached by scrolling sideways. A column you hide (`columns.hidden`) adds a "Show hidden column" button to the footer; to drop a column for good, leave it out of the rows.
- **A chart with `select` writes a line under itself** when something is chosen ("Chosen: Coast. Press a bar again to take it out"), so leave room before your caption.
- **Long props can go inside the element** as `<script type="application/json">{ ... }</script>`; attributes win over it.

## The theme's variables

- **Faces:** `--sf-font` (body), `--sf-font-display` (headings and figures: the theme's `display`), `--sf-font-mono`.
- **Colour:** `--sf-color-bg`, `-surface`, `-surface-raised`, `-text`, `-muted`, `-accent`, `-on-accent`, `-accent-soft`, `-accent-text` (the accent as readable text), `-border`, `-border-strong`, `-divider`, `-focus`, `-success`, `-warning`, `-danger`, `-info`, `-fill-1` to `-fill-4` (quiet fills).
- **Chart colours**, for a key or a mark of your own that must match a chart: `--sf-series-1` to `--sf-series-8`.
- **Space:** `--sf-space-1`, `-2`, `-3`, `-4`, `-6`, `-8`.
- **Type:** `--sf-font`, `--sf-font-mono`; `--sf-font-size-xs`, `-sm`, `--sf-font-size` (body), `-lg`, `-title-3`, `-title-2`, `-title-1`, `-large-title`; `--sf-font-weight-regular`, `-medium`, `-semibold`, `-bold`; `--sf-line-height`, `--sf-line-height-tight`. A display size above the scale is a `clamp()` in `rem` of your own.
- **Shape and controls:** `--sf-radius-sm`, `--sf-radius`, `--sf-radius-lg`, `--sf-radius-full`; `--sf-target-min`, `--sf-control-height`; `--sf-duration`, `--sf-ease`.

Theme options beside the colours: `display` is the face of headings and figures inside elements, one of `"body"`, `"didone"`, `"grotesque"`, `"condensed"`, `"old-style"`, `"mono"` (your own headings can use it as `font-family: var(--sf-font-display)`); `chrome: "rules"` draws every figure, card and table with lines alone, which is what a report or an editorial page wants, and `"panes"` (the default) gives each its box, and `"outlines"` gives each a hairline box with square corners and no fill (a form, a log sheet); `dataFace: "display"` sets a figure's label, a table's headings and cells and a chart's axis text in the display face too (leave it out and they stay in the body font); `chartTone` quietens the chart colours beside your accent: `"muted"` (dusty hues) or `"ink"` (greys of your text colour first), each of which holds about four colours, so use one where no chart has more than four series; `font` is `"system"`, `"rounded"`, `"serif"` or `"mono"`; `density` is `"comfortable"` or `"compact"` (smaller type, tighter rows and spacing: a log, a ledger, a console); `radius` is a number. A display face reaches headings and the figure's number; `dataFace: "display"` takes it to labels, table cells and axis text. `mode: "dark"` or `"light"` in `defineElements` fixes the mode; left out, the page follows the device. Fix it only when the look is one mode by nature (a night atlas); write both palettes either way.

## Rows in the page

- **Rows go in by table name**: `surfaces.defineElements({ tables: { loans: rows } })`, or a `<script type="application/json" data-sf-table="loans">`.
- **The page's own source runs `SELECT * FROM <table>` and nothing else.** No `WHERE`, no join, no expression: the element shows the refusal where its figure would be, and nothing reaches the console. Narrow a view with `filters`; for a figure over part of the rows, or a ratio, add a column or a small table when you make the rows.
- **A view's `filters` is a list or a binding, not both.** For "always digital, and also the chosen branch", write the whole list to one path from your own control, or use a column made for it.
- **Do not filter with `eq` on a column of dates.** Text that reads as a date (`"2026-12-18"`) is held as a date, and an `eq` on it matches nothing, with no notice. Give the rows a text column for the day (`"Fri 18"`) and filter on that.
- **A figure has no unit of its own**: put it in the label ("Peak demand, MW").

## A component of your own

When the catalog has nothing for a part of the page that reads or writes the shared model (a route picker, a legend that filters, a stepper through a story), define it and it gets a tag like ours:

```js
var Departures = {
  description: "The routes. Pressing one filters every view to it.",  // optional, in words
  props: { filters: { type: "array" } },           // JSON Schema for each prop
  required: ["filters"],
  draw: function (box, props, api) {               // plain DOM, redrawn when its props change
    var button = document.createElement("button");
    button.type = "button";
    button.textContent = "North Light";
    button.setAttribute("aria-pressed", String(props.filters.length > 0));
    button.onclick = function () { api.setData("/filters", [{ column: "route", op: "eq", values: ["North Light"] }]); };
    box.replaceChildren(button);
  }
};
surfaces.defineElements({ theme: theme, data: { filters: [] }, components: { Departures: Departures } });
```

```html
<sf-departures filters='{"@path":"/filters"}'></sf-departures>
```

- **The name is a component's**: `Departures`, never `departures` or one the catalog has. Its props are checked like ours, and a binding is allowed for each.
- **It may not hold children**, and it is for controls and small displays. A chart or a table is still an element of ours.
- **Its accessibility is yours.** Real `<button>`s, `aria-pressed`, at least `--sf-target-min` tall, visible focus. A draw that replaces its buttons loses keyboard focus: update them in place, or focus the same one again after the redraw.
- **Style it in your page's CSS** with the theme's variables.

## What still holds

- **Charts follow `chart-standards`, whatever the page looks like.** Do not restyle inside an element to add decoration, a second scale or a truncated axis. The look comes from the theme.
- **Never draw a chart or a table yourself** with your own script. If the catalog has no component for it, say so.
- **Never fetch rows and work on them in the page.** A figure in your prose that comes from the data is a `<sf-metric>`, or a number you read at the level the person agreed to.
- **The page is not for a chat thread.** It is a whole document: an artifact, a file, a site page.

## The page's scripts

Every page loads these, in this order, at the end of `<body>`. ECharts must be version 6 or later: with an older one the charts draw with no axis labels.

```html
<link rel="stylesheet" href="surfaces/surfaces-page.css" />  <!-- in <head> -->

<script src="https://cdn.jsdelivr.net/npm/echarts@6/dist/echarts.min.js"></script>
<script src="surfaces/surfaces-page.js"></script>
<script>
  // fetch or read the rows, then once:
  surfaces.defineElements({ theme, tables: { orders: rows }, data: { filters: [] } });
</script>
```

Use the paths the request gives for the stylesheet and the script when it gives them.

## What the page may do to the rows

A page that fetches its rows may shape them before it hands them to `defineElements`: add a column (a year, a status in words, a `stage_order` number to order stages by), or build a small table of totals. That is setting the data out, and it is expected. What a page must not do is draw its own charts or tables from the rows, or work figures out in script that a `<sf-metric>` or `<sf-chart>` could ask for.

Rows handed over in `tables` are read with `source-id="page"` and `sql="SELECT * FROM <table name>"`, whether they came from `fetch()` or from a `<script type="application/json" data-sf-table="name">` in the page.

## Charts a reader can take numbers from

- Bars with up to 24 bars print their amounts, a funnel names each stage with its amount and share, and a heat map writes each cell's number when its cells are wide enough for it. Do not add your own labels for these.
- A heat map needs room: give it the page's full width, and keep it to about twelve columns in half a page (a year of months, not two). With narrower cells it shows shade alone, so never say in a caption that the cells print numbers; name the highest cell and its figure instead (not "the darkest": on a dark page the strongest cell is the lightest), and say what an empty cell means.
- When the page is one colour and greys, charts are too: set the theme's chart tone to `ink` (greys of the text colour, then the accent's companions), and give the series that matters `slot` 1. Two bright hues in a chart break a one-colour page.

## Show the point, do not leave it to the reader

A chart that only draws the data loses to one that draws the finding. Reviewers preferred pages that did these, every time:

- **A target or a limit marks what passes it.** Give the reference line `flag` (`references='[{"value":800,"label":"Target 800 days","flag":"above"}]'`): what is over it is marked in the danger colour and named in words under the chart. Never draw a target line without it.
- **Two periods are compared in one place.** One row of `<sf-metric>` for the current period, each with `compare` to the earlier one. The element writes the change and the earlier figure itself ("Up 38.6% from 153 H1 2025"), so `compare`'s `label` is only the earlier period's name (`"label":"H1 2025"`): never a number, never "vs". Never two rows of boxes, one for each period.
- **In a chart of two periods, the earlier one is grey and the current one is the accent**: theme `chartTone: "ink"`, with `slot` 1 on the earlier series and the accent's slot on the current one. Two bright hues say "two categories", not "then and now".
- **A share is shown, not only said.** Late, at risk and on time out of a total is one stacked bar on its side (`stacked`, `horizontal`, one row), with the sentence under it.
- **A chart's title is its finding** ("Three months went over the 800-day target"), with what is plotted in the caption.
- **Headings step down clearly**: the page title, then section headings at least `--sf-font-size-title-2` in the display face, then chart titles. A section heading near body size makes the page read as one column of text.

- **A dashboard is dense.** At a desk-wide screen its charts sit two across, its figures sit directly under the control that changes them, and the whole of it is about two screens tall. One chart to a row is an article, not a dashboard.
- **Charts take the page's colours.** The theme's accent is the first chart colour. When the art direction is one accent used sparingly, use `chartTone: "ink"` so bars are greys of the text colour and the accent is left for what matters; do not pick slots that bring in unrelated hues.

## Before you finish, read the page as its reader

These are what reviewers marked pages down for; check each one.

- **The first screen shows a figure.** A title is not so large that the first number is below the fold.
- **No orphan in a row.** Five things in a grid are five across or three and two, never four and one; say the columns, do not leave it to wrapping.
- **Nothing said twice.** Do not repeat a chart's numbers as a row of cards under it, or print a figure in the masthead and again in the first section.
- **Every sentence about a number agrees with the data.** Work each figure in a caption out from the rows you were given; if you have not worked it out, do not write it.
- **Every chart and table has a title of its own**, and a control sits directly above everything it changes, with a line saying what follows it.
- **No ornament without a job**: no empty circles, tags, corner marks or rules that carry nothing.
- **Small text is still text**: nothing a reader needs is smaller than `--sf-font-size-caption`, and nothing is in the faint colour on a tinted ground.
- A table with more than four columns needs the full width of its section; its columns fit the box, and long headers go onto two lines.
- Put categories in a set order (stages, months as words) with the chart's `order-by` and a number column; never number the labels ("01 Created").
- A month written as text (`2026-03`) works with `x-grain="month"`. Use it for every time series.
- Leave a grid's column `widths` out: each column fits its header.
- Say what each chart shows in one sentence beneath it, with the figure that matters.

## The components

One line each. **Before you place one, read its file**, `reference/components/<Name>.md`: its props, what it sends and an example as a tag. Read only the ones your page uses, and never guess a prop.

### Data views

Each runs a query and draws its answer. These are most of a data page.

- `<sf-metric>` Metric: One headline number worked out by the database from a query: a total, an average, a count.
- `<sf-data-grid>` DataGrid: A table over a SQL query, for any number of rows.
- `<sf-chart>` Chart: A chart over a SQL query.
- `<sf-pivot-table>` PivotTable: A pivot table over a SQL query: row values down the side, column values across the top, summarised measures in the cells, with totals.
- `<sf-query-result>` QueryResult: A query result a person can explore: filters; a table, a chart and a pivot of the same query; and the SQL that ran.
- `<sf-sparkline>` Sparkline: A word-sized trend line beside its latest value, worked out by the database: no axes, grid or legend.
- `<sf-bullet-graph>` BulletGraph: One measure against a target and named bands (poor, fair, good), as a bar from zero.
- `<sf-small-multiples>` SmallMultiples: One small chart for each value of a column, side by side on the same axes, so many groups compare by shape: sales by month for every region.
- `<sf-cohort-grid>` CohortGrid: How groups that began at different times hold up over the periods after: retention by signup month, repeat orders by first-order quarter.
- `<sf-metric-tree>` MetricTree: A headline number broken into the numbers that drive it, each worked out by the database and each saying how far it moved: revenue into orders and average order value, or into its regions.
- `<sf-geo-map>` GeoMap: A number for each place, as a map shaded from zero, with the same numbers in a table.
- `<sf-export-button>` ExportButton: A button that saves a query's whole result as a CSV file, with the filters and sort given, not only the rows on screen.
- `<sf-report-builder>` ReportBuilder: A report built from pills: the dashboard pattern.
- `<sf-explorer>` Explorer: Exploring a query with pills, as a person would in a BI tool but with nothing defined in advance.
- `<sf-filter-bar>` FilterBar: Filters for a whole page: active filters as removable chips and a form to add one, with each column's values offered from the database and quick date ranges that stay relative.
- `<sf-query-plan>` QueryPlan: How the database intends to run a query, without running it: the steps as a tree and the engine's own plan text.
- `<sf-alert-editor>` AlertEditor: An alert for a person to finish and save: one number from a query (a column and how it is summarised) and when it fires: above a limit, below one, or outside a range.
- `<sf-record-form>` RecordForm: One record, shown and changed: a ticket, a customer, a booking.

### Text, furniture and inputs

Words, page furniture and form controls. Your own HTML often does as well for plain text.

- `<sf-text>` Text: A heading, paragraph or caption.
- `<sf-icon>` Icon: An outline icon, read aloud only with a `label`.
- `<sf-divider>` Divider: A thin line between sections.
- `<sf-masthead>` Masthead: What opens a page that should read as a report, not a dashboard: a title in the theme's display face, with a kicker over it, a standfirst under it and a row of short facts.
- `<sf-section-head>` SectionHead: What opens a part of a page under a Masthead: a heading in the theme's display face, with a number or short label and a caption.
- `<sf-side-nav>` SideNav: Navigation down the side of a surface: groups of items, with the current one marked.
- `<sf-tabs>` Tabs: Switches between several children, one visible at a time.
- `<sf-text-field>` TextField: A labelled text box.
- `<sf-number-field>` NumberField: A labelled number box.
- `<sf-choice-picker>` ChoicePicker: Pick one of a few options: radio buttons for four or fewer, a list for more.
- `<sf-check-box>` CheckBox: A yes-or-no box.
- `<sf-date-time-input>` DateTimeInput: A date, or a date and time (kept in UTC).
- `<sf-slider>` Slider: A number chosen along a range, with its value shown in words.
- `<sf-form>` Form: A form that checks what a person enters and submits it.
- `<sf-markdown>` Markdown: Formatted text: headings, lists, tables, links and code.
- `<sf-image>` Image: A picture.
- `<sf-link>` Link: A link to a web page.
- `<sf-theme-switch>` ThemeSwitch: Changes how the whole page looks, at once: a built-in theme, light or dark, the accent colour, corner radius, font, density, display face, chrome or chart colours.

### Other displays and controls

Values you already have, filters, and views for particular jobs.

- `<sf-workspace>` Workspace: Several children side by side as panels a person can arrange: drag a panel by its heading to another column or to an edge for a column of its own, resize with the dividers, and hide or show panels from a rail.
- `<sf-stat>` Stat: One headline number with a label, and optionally how it changed.
- `<sf-key-value>` KeyValue: A short list of labelled facts.
- `<sf-badge>` Badge: A small status label.
- `<sf-progress>` Progress: Progress toward a total.
- `<sf-message>` Message: One turn of a conversation, for a page that is laid out as a chat: who spoke, what they said (Markdown), and when.
- `<sf-conversation>` Conversation: A whole chat in one component: the turns so far, replies to pick, and a box to write in.
- `<sf-code-block>` CodeBlock: Code with a copy button.
- `<sf-table>` Table: A small table of values you already have (at most 100 rows).
- `<sf-checklist>` Checklist: A list of steps showing which are done.
- `<sf-chips>` Chips: Short choices a person can pick with one press, such as follow-up questions or tables to look at.
- `<sf-decision-card>` DecisionCard: Asks a person to choose between options before you continue.
- `<sf-ask-card>` AskCard: Asks a person one thing and waits for them without blocking the run.
- `<sf-ask-pointer>` AskPointer: A line in a thread that points back to an `AskCard` still waiting on the person: "Waiting on you: <question>.
- `<sf-date-range-picker>` DateRangePicker: A button that says the date range in force and opens the ways to change it: relative ranges (last 30 days, this quarter) and "Custom", a calendar to press a first and a last day on.
- `<sf-tree-table>` TreeTable: Rows that hold other rows, with columns: accounts and their sub-accounts, a bill of materials, an organisation with its totals.
- `<sf-step-flow>` StepFlow: Where multi-step work stands: onboarding, connecting a source, a cleaning or transformation run.
- `<sf-plan-review>` PlanReview: A plan a person must approve before you act: cleaning steps, transformations, a connection to set up.
- `<sf-action-receipt>` ActionReceipt: What happened after a person approved something: the outcome, who approved it and why, what ran, what changed, and whether it can be undone.
- `<sf-pii-review>` PiiReview: A review of a table's columns for personal data before it is shared, charted or sent to a model.
- `<sf-sql-proposal>` SqlProposal: SQL you propose, shown for review.
- `<sf-sql-editor>` SqlEditor: An editor for a person to write or change SQL.
- `<sf-object-browser>` ObjectBrowser: A tree of the source's catalogs, schemas, tables and columns, with the tables each one joins.
- `<sf-semantic-model-editor>` SemanticModelEditor: A semantic model, to create, read and change: what one row is (the grain) and the columns that make it unique, where the rows come from (tables and joins, or a written query), and its dimensions (ways to break rows down), measures (a column summarised) and metrics (arithmetic over measures), each with who defined it.
- `<sf-file-browser>` FileBrowser: A tree of folders and files: a source's storage (only the places it may read) and, with `local`, folders the person opens from their own computer, which their browser reads and nothing uploads.
- `<sf-model-diagram>` ModelDiagram: A relationship diagram: tables as cards with their columns and lines between the columns that join.
- `<sf-data-search>` DataSearch: A search box over tables and columns, by name or meaning.
- `<sf-object-detail>` ObjectDetail: Everything known about one table: description, certification, columns with statistics and related tables.
- `<sf-relationship-graph>` RelationshipGraph: A small map of one table and the tables it joins with or resembles.
- `<sf-node-graph>` NodeGraph: Things and the links between them, drawn as a graph with the same things listed beside it: concepts in a glossary, tables in a model, systems and what they feed.
- `<sf-ask-data>` AskData: A question box that answers from the catalog and cites the tables it used.
- `<sf-context-builder>` ContextBuilder: Lets a person assemble the tables, columns and notes an agent should work from, and preview exactly what the agent will receive.
- `<sf-source-list>` SourceList: The data sources available, how each connects (by secret name only) and a button to test that its tables can be reached.
- `<sf-pipeline-graph>` PipelineGraph: A pipeline as a graph of sources, tables, views and sinks with the flows between them and each one's latest status.
- `<sf-alert-list>` AlertList: The alerts on a source, read from the alerts backend: what number each watches and when it fires, how it stands now and since when, how its last checks went, and who is told.
- `<sf-column-lineage>` ColumnLineage: Column-level lineage you already hold: tables from left to right as cards of their columns, with a line from each column to every column made from it.
- `<sf-column-lineage-view>` ColumnLineageView: Column-level lineage read from the lineage backend: what one column is made from and what is made from it, or the same for every column of a table when `column` is left out.
- `<sf-pipeline-view>` PipelineView: A pipeline the backend runs, live: its datasets and how they feed one another, its runs, and for each dataset its query, grain, key, columns, row rules and checks with the latest results, with buttons to run, check or rebuild it.
- `<sf-dataset-review>` DatasetReview: A new or changed pipeline dataset for a person to approve: its query, what it reads, its grain and key, columns and checks, and what changes from the saved version.
- `<sf-ingest-wizard>` IngestWizard: Steps a person through bringing new files in: where they are, what the engine finds there, and which columns to keep, rename and retype.
- `<sf-run-history>` RunHistory: The runs of a pipeline, newest first: how each ended, how long it took, what it refreshed and why it failed.
- `<sf-quality-scorecard>` QualityScorecard: Data quality over time: every check of every dataset with how it stands now, how long it has stood that way, and how it went in each of the last runs.
- `<sf-pipeline-quality>` PipelineQuality: A pipeline's data quality over its last runs, read from the pipeline backend: every check with how it stands now, how long it has stood that way and how it went in each run.
- `<sf-expectations-panel>` ExpectationsPanel: Data quality rules for a pipeline with how many records passed and failed each, worst first.
- `<sf-schema-diff>` SchemaDiff: How incoming data differs from the table it loads into: new, missing and retyped columns.
- `<sf-stream-metrics>` StreamMetrics: How a streaming query is keeping up: input and processing rates, batch size and duration, with recent trends.
