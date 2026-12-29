---
name: surfaces-html-pages
description: Draft. Use when someone wants a data page with a layout or look of its own (an editorial report, a branded dashboard, a page that mixes prose and live figures). You write the page as plain HTML and CSS and place Surfaces UI components in it as elements, `<sf-chart>`, `<sf-metric>`, `<sf-data-grid>`. The components are listed here one line each; each has a reference file to read before use.
---

# Data pages in plain HTML

A page here is your own HTML and CSS with Surfaces UI components placed in it as custom elements. You own the layout, the type and the words. The elements own everything about data: the query, the chart's form, sorting and paging in the database, the table behind every chart, keyboard and screen-reader support.

Use `artifact-pages` instead when a plain dashboard will do: a page document is shorter, is checked as a whole before it is drawn, and can be arranged by hand afterwards. Use this when the layout is the point.

## Method

1. **Settle what you may read**, as `artifact-pages` says. The same three levels hold here.
2. **Plan the look before any HTML**, in the form `reference/looks.md` gives: a theme, a masthead, a section device, a heading style, captions and a voice. It holds four worked looks (broadsheet, Swiss, zine, atlas) with a page for each; start from one, or write your own from the subject. If a design skill is loaded (Anthropic's `frontend-design`), follow its two passes: a short plan of colour, type, layout and principles, reviewed against the brief, then the build. Without one, still write the plan down. The subject of the data is the brief: a ferry season does not look like a fraud queue.
3. **Put the palette in a theme, not in your CSS.** The plan's colours are the theme's six for each mode: `background`, `surface`, `text`, `muted`, `accent`, `onAccent`. The theme is those colours and nothing else it does not need, `{ light: {…}, dark: {…} }` (add `display`, `chrome`, `radius` only to change them), with no `charts`; pass it to `surfaces.defineElements({ theme })`: the charts then lead with your accent itself, with companions chosen from the library's tested hues. (A theme spread from a preset in `surfaces.presets` keeps that preset's chart colours.) The library derives every other colour and adjusts any that would not be readable, so light and dark both hold. Decide `chartTone` in the same step: `"ink"` when the art direction is one accent, an accent used sparingly or a restrained palette (charts are then your accent and greys), `"muted"` when several colours are welcome but quiet; leave it out only when the direction asks for bright colour. A chart in bright hues on a page of one colour is the first thing a reader calls off-brief.
4. **Write your CSS with the theme's variables only**, by the names under "The theme's variables" below. A name that does not exist gives no colour and no warning, so do not guess one. No hex values and no pixel spacing in the page (a hairline `1px` border and a `2px` focus ring are fine; a layout measure in `rem`, `ch` or a `clamp()` is yours). The library does not paint the page: set `background: var(--sf-color-bg)` and `color: var(--sf-color-text)` on `body` yourself. Set your headings in the theme's display face, `font-family: var(--sf-font-display)`, so they match the figures inside the elements, which take it too. Body text, and the labels, axes and table cells inside an element, stay in `--sf-font`.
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
- **A table shows what a reader needs and no more.** A table shows every column of its rows, so hide each one a reader does not need (`columns.hidden`: a search text, a sort key, a flag you only filter on) and name every one that is left in `columns.labels`. A hidden column can still be filtered and sorted on.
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

- **A target or a limit marks what passes it.** Give the reference line `flag` (`references='[{"value":800,"label":"Target 800 days","flag":"above"}]'`): what passes it is drawn in the flag colour with a legend entry, and named in a sentence under the chart. The flag colour is the theme's danger colour; with `chartTone: "ink"` it is the page's accent, and the bars are then greys, so the accent on that chart means one thing. With two periods, list the earlier one first: it is the last series whose bars are coloured. Never draw a target line without it, and do not write your own legend or list of months beside it: the chart prints both, and a second copy under it reads as a mistake.
- **Two periods are compared in one place.** One row of `<sf-metric>` for the current period, each with `compare` to the earlier one and `"beside":true` in it: the element then draws the earlier figure under the current one with its name, and the change ("Up 38.6%"). `compare`'s `label` is only the earlier period's name (`"label":"H1 2025"`): never a number, never "vs". Give money a currency `format`. Never two rows of boxes, one for each period.
- **In a chart of two periods, list the earlier one first and set no `slot`.** With `chartTone: "ink"` the periods are told apart by tone, not by two bright hues, which would say "two categories", not "then and now".
- **A share is shown, not only said.** Late, at risk and on time out of a total is one stacked bar on its side (`stacked`, `horizontal`, one row), with the sentence under it.

- **A chart that is hard to read says so on the page, to the reader.** A note is printed under a chart with more than 40 bars (categories times series), more than 5 lines, more than 5 stacked segments or more than 6 funnel stages. You cannot see it, so count before you place the chart: many months of two series is a line chart, not bars.
- **Stages in the order things move through them**: a `funnel` (drawn as centred bars, each as long as its count, with the count and its share beside it) when the point is how many are left at each stage, and horizontal bars with `orderBy` for a measure at each stage (average days late). Give either `"slot":2` on a page whose accent is meant to be sparing.
- **The page starts at reading size** (16px text, 14px chart text, large figures). Keep captions and notes at `0.875rem` or more, section headings at `1.25rem` or more, and muted grey for captions only, never a paragraph.
- **A headline figure says what it is out of.** Its label or a line under it gives the whole or the period: "of 124 work orders", "lines promised in 2025 and 2026". A bare number over a two-word label makes the reader hunt for what it counts.
- **A headline total and the chart that breaks it down come from the same table and the same filters.** If days of delay are charted by month from one table, the headline total of days of delay is the sum of that table under the same control, never a total from another table that happens to have a column of the same name: two totals that disagree make a reader trust neither.
- **Headline figures are the largest thing in their section.** They are already large; set `--sf-figure-size` on their row only to change that. Give the row the full width and never repeat a figure in small type nearby.
- **A table is drawn as rules alone.** `plain="false"` gives an application's grid (filled header, footer, query time) for a table people work in.
- **Charts take the page's colours.** The theme's accent is the first chart colour. When the art direction is one accent, or an accent used sparingly, use `chartTone: "ink"`: do not pick slots that bring in other hues, and do not style status in red yourself. A chart whose every bar would be the accent (a plain ranking, a funnel, stage delays) is not sparing: give its one measure `"slot":2`, a grey, and keep the accent for a flagged line and a headline figure (with `chartTone: "ink"` a heat view is drawn in greys by itself). Status marks in a table and the arrow on a figure's change take the danger and success colours, a red and a green: on a one-accent page put `--sf-color-danger: var(--sf-color-accent); --sf-color-success: var(--sf-color-text)` on `body` so nothing brings in a second colour.

## Before you finish, read the page as its reader

These are what reviewers marked pages down for; check each one.

- **The first screen shows a figure.** A title is not so large that the first number is below the fold.
- **No orphan in a row.** Five things in a grid are five across or three and two, never four and one; say the columns, do not leave it to wrapping.
- **Every sentence about a number agrees with the data.** Work each figure in a caption out from the rows you were given; if you have not worked it out, do not write it. Better, write the sentence from the page's script, out of the same rows the elements read: a typed total that differs from the figure above it by a few cases is where a reader stops trusting the page.
- **Every chart and table has a title of its own.** Each chart already folds its numbers under it ("Show as table").
- **Money is written as money**: `format="currency"` on a figure and `yFormat: "currency"` on a chart, never `compact`, which prints "55M" with no sign.
- **The display face is for large type**: the page title, section headings and headline figures. A chart title, a card heading or a question in a list is the body face at weight 600; a heavy or condensed display face at that size clots.
- **Small text is still text**: nothing a reader needs is smaller than `--sf-font-size-caption`, and nothing is in the faint colour on a tinted ground.
- A table with more than four columns needs the full width of its section; its columns fit the box, and long headers go onto two lines.
- Put categories in a set order (stages, months as words) with the chart's `order-by` and a number column; never number the labels ("01 Created").
- A month written as text (`2026-03`) works with `x-grain="month"`. Use it for every time series.
- Leave a grid's column `widths` out: each column fits its header.
- Say what each chart shows in one sentence beneath it, with the figure that matters.

## The components

Most data pages are made of three, written out here in full: you need no other file for them. Never guess a prop.

### Metric
One headline number worked out by the database from a query: a total, an average, a count, a rate (`expression`) or a share of the whole (`share`). Use it for dashboard figures; use Stat only for a number you already have.
- `sourceId`: string | binding | call
- `sql`: string | binding | call — A single read-only SELECT statement.
- `filters` (optional): array of { column: string, op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since", values?: array of (string | number | boolean | binding) } | binding — Filters applied by the database. Send the whole list each time; an empty list clears them. Or a binding (`{ "@path": "/filters" }`) to read a list kept in the surface's data model: give every view on a page the same path, with a FilterBar writing to it, and they all follow one set of filters. A filter on a column a view's rows lack (a total with no region column, under a filter by region) is left out for that view, which is drawn without it and says so in a note.
- `column` (optional): string
- `aggregate` (optional): "sum" | "avg" | "count" | "count_distinct" | "min" | "max" | "median" | "stddev" | "variance" | "percentile" — How the column is summarised. Needed unless `expression` is given.
- `expression` (optional): string — A rate or ratio in place of one column: arithmetic (+ - * / and parentheses) over the names in `terms`, e.g. "declined / attempts" with format "percent". The database works it out after summarising, so it is right under any filter. Never show a count where a rate was asked for.
- `terms` (optional): { [name]: { column?: string, aggregate: "sum" | "avg" | "count" | "count_distinct" | "min" | "max" | "median" | "stddev" | "variance" | "percentile" } } — The measures an expression names: each a column and how it is summarised.
- `share` (optional): { filters: array of { column: string, op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since", values?: array } | binding } — Makes the number a share of the whole: this metric's measure over the rows that also pass these filters, divided by the measure over all its rows. Both follow `filters`, so the share stays right when the page is filtered. Written as a percent.
- `percentile` (optional): number, 0 to 1 — For the percentile aggregate, a fraction from 0 to 1: 0.9 is the 90th percentile.
- `label`: string | binding | call
- `format` (optional): "number" | "compact" | "currency" | "percent"
- `currency` (optional): string
- `unit` (optional): string — Written after the number: "%" for a column already in percent (format "percent" reads 0.4 as 40%), "days".
- `compare` (optional): { filters: array of { column: string, op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since", values?: array } | binding, label: string, better?: "up" | "down", beside?: boolean } — The same number over other rows; the metric then says how far it moved from them.
- `plain` (optional): boolean — Draws the label and the number with no card around them. For a page that sets its figures out itself; leave it out in a dashboard.
- `emptyMessage` (optional): string | binding | call — What the people using the page read when the query answers with no rows, in place of the component's own empty text. Say what is missing and what to try: "No orders this week yet."
- `errorMessage` (optional): string | binding | call — What the people using the page read when the query fails, in place of the database's error text, which is kept for developers. Say what went wrong in their terms and what to do.
- `minHeight` (optional): integer, 24 to 1600 — The least height of this component's box, in pixels. It is as tall as what it holds, or this, whichever is more.
Example: `{"id":"revenue","component":"Metric","sourceId":"lake","sql":"SELECT * FROM orders","column":"amount","aggregate":"sum","label":"Revenue","format":"currency"}`
As a tag:
```html
<sf-metric
  source-id="lake"
  sql="SELECT * FROM orders"
  column="amount"
  aggregate="sum"
  label="Revenue"
  format="currency"
></sf-metric>
```

### Chart
A chart over a SQL query. Give each measure an aggregate so the database summarises the data; without one the chart plots a random sample of rows. Each entry in y is a series; give series their own type and axis for a compound chart. Choose the form from the comparison: bars for amounts across categories (they are sorted largest first and start at zero), a line with xGrain for change over time, xBins for a distribution, scatter for two measures. Avoid a pie beyond five slices, more than five lines, and a second y scale (use two charts on the same x instead); the chart shows advice when its shape is hard to read. Most charts are one of these basic types. The other types each draw the first measure, from the same query, and are for what a basic chart cannot show: heatmap (a measure across x and splitBy, as colour: hours by weekday, region by month), funnel (how much is left at each stage of a process, x the stages), treemap (many parts of a whole, x the parts, grouped by splitBy), sankey (how much flows from each x to each splitBy value, which it needs). Prefer a basic chart: sorted bars compare parts more exactly than a treemap, and a line shows change over time better than a heatmap.
- `sourceId`: string | binding | call
- `sql`: string | binding | call — A single read-only SELECT statement.
- `filters` (optional): array of { column: string, op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since", values?: array of (string | number | boolean | binding) } | binding — Filters applied by the database. Send the whole list each time; an empty list clears them. Or a binding (`{ "@path": "/filters" }`) to read a list kept in the surface's data model: give every view on a page the same path, with a FilterBar writing to it, and they all follow one set of filters. A filter on a column a view's rows lack (a total with no region column, under a filter by region) is left out for that view, which is drawn without it and says so in a note.
- `type`: "bar" | "line" | "area" | "scatter" | "pie" | "heatmap" | "funnel" | "treemap" | "sankey" — bar, line, area, scatter or pie for most charts; heatmap, funnel, treemap or sankey only for what a basic chart cannot show.
- `x`: string — Column for the x axis, the slices of a pie, the columns of a heatmap, the stages of a funnel, the parts of a treemap, or where a sankey's flows start.
- `xGrain` (optional): "minute" | "hour" | "day" | "week" | "month" | "quarter" | "year" — Group a date or time x column into buckets of this size. Use it for every time series.
- `xBins` (optional): integer, 2 to 200 — Group a numeric x column into about this many bins, for a histogram.
- `y`: array of { column?: string, aggregate?: "sum" | "avg" | "count" | "count_distinct" | "min" | "max" | "median" | "stddev" | "variance" | "percentile", percentile?: number, 0 to 1, expression?: string, terms?: { [name]: object }, label?: string, type?: "bar" | "line" | "area" | "scatter", axis?: "left" | "right", slot?: integer, 1 to 12 } — One entry per series.
- `splitBy` (optional): string — Column whose values become separate series; the rows of a heatmap, the groups of a treemap, or where a sankey's flows go.
- `splitSlots` (optional): { [name]: integer, 1 to 12 } — Which of the theme's series colours a value of splitBy takes, by value, from 1: { "Wind": 1, "Solar": 2 }. Give a value the same slot in every chart so it keeps its colour, and keeps it when a filter removes the others. Never name a colour: the theme chooses them.
- `stacked` (optional): boolean
- `select` (optional): binding — Makes the chart a filter: the path of a shared filter list (the one its `filters` and a FilterBar use). A click on a bar filters the page to that x value, a click on it again clears it, and this chart ignores filters on its own x column so the bars a person clicks stay. Only for a category x (no xGrain or xBins).
- `sort` (optional): "value" | "x" — Order of bars. Bars over categories are sorted largest first unless you say "x", which puts text in alphabetical order. Dates, bins and numbers keep their own order. For an order of your own use orderBy.
- `orderBy` (optional): string — A column that puts the categories in a set order: the stages of a process, months as words, sizes small to large. Each category is placed by the least value this column holds for it, so give the rows a number column (stage_order: 1, 2, 3) and name it here. Use it for a funnel's stages and for any bars or heatmap whose order is not size or the alphabet; never number the labels themselves ("01 Created").
- `horizontal` (optional): boolean — Turn bars on their side: categories down the left, largest at the top. For long or many category names. Bars on one scale only.
- `table` (optional): boolean — Offer the chart's numbers as a table folded under it ("Show as table"). For a chart on a report or a page people read; leave it out where a grid of the same rows is beside the chart.
- `legend` (optional): "top" | "bottom" | "right" | "none" — Leave out: up to four lines are labelled at their ends, and one series needs no legend.
- `xTitle` (optional): string
- `yTitle` (optional): string
- `yRightTitle` (optional): string
- `references` (optional): array of { value: any, axis?: "y" | "x", label?: string, flag?: "above" | "below" } — Lines across the plot at fixed values: a target, a limit, the day something changed. Charts with axes only.
- `band` (optional): { lower: string, upper: string, aggregate?: "sum" | "avg" | "count" | "count_distinct" | "min" | "max" | "median" | "stddev" | "variance" | "percentile", label?: string } — The range the first measure was expected to stay in, from two columns of the same query: a forecast's interval, the usual range for the season. Drawn as a strip behind the measure, with each point outside it ringed and named beneath the chart. You bring the range; nothing here forecasts. One unsplit, unstacked measure only.
- `yFormat` (optional): "number" | "compact" | "currency" | "percent" — How the left axis writes its numbers: "percent" for a rate (6%, not 0.06), "currency" for money. Labels only.
- `height` (optional): integer, 96 to 1200
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `label` (optional): string — Accessible description of what the chart shows.
- `emptyMessage` (optional): string | binding | call — What the people using the page read when the query answers with no rows, in place of the component's own empty text. Say what is missing and what to try: "No orders this week yet."
- `errorMessage` (optional): string | binding | call — What the people using the page read when the query fails, in place of the database's error text, which is kept for developers. Say what went wrong in their terms and what to do.
Sends:
- **select**: When a person clicks a bar or point. Adds `column` (the x column), `value` (the clicked x value), `series` (the series clicked).
Example: `{"id":"chart","component":"Chart","sourceId":"lake","sql":"SELECT * FROM orders","type":"bar","x":"region","y":[{"column":"amount","aggregate":"sum","label":"Revenue"}],"yTitle":"Revenue","label":"Revenue by region, largest first"}`
As a tag:
```html
<sf-chart
  source-id="lake"
  sql="SELECT * FROM orders"
  type="bar"
  x="region"
  y='[{"column":"amount","aggregate":"sum","label":"Revenue"}]'
  y-title="Revenue"
  label="Revenue by region, largest first"
></sf-chart>
```

### DataGrid
A table over a SQL query, for any number of rows. Sorting and paging run in the database. Use it to show rows; use Chart to show a trend or comparison.
- `sourceId`: string | binding | call — The data source to query.
- `sql`: string | binding | call — A single read-only SELECT statement.
- `mode` (optional): "scroll" | "pages" — "pages" for a list a reader pages through: with no height it shows 20 rows a page, as tall as they are.
- `sorts` (optional): array of { column: string, desc?: boolean } | binding — Sort order, most important first. An empty list clears it. Or a binding (`{ "@path": "/sort" }`) to a list kept in the data model, which a control of your own writes.
- `filters` (optional): array of { column: string, op: "eq" | "neq" | "lt" | "lte" | "gt" | "gte" | "in" | "not_in" | "between" | "contains" | "starts_with" | "ends_with" | "is_null" | "is_not_null" | "since", values?: array of (string | number | boolean | binding) } | binding — Filters applied by the database. Send the whole list each time; an empty list clears them. Or a binding (`{ "@path": "/filters" }`) to read a list kept in the surface's data model: give every view on a page the same path, with a FilterBar writing to it, and they all follow one set of filters. A filter on a column a view's rows lack (a total with no region column, under a filter by region) is left out for that view, which is drawn without it and says so in a note.
- `columns` (optional): { order?: array of string, hidden?: array of string, widths?: { [name]: number, 60 to 1200 }, labels?: { [name]: string }, pinned?: array of string } — Which columns show, in what order, how wide, and under what headers. Leave `widths` out unless a column must be a set width: each column is already as wide as its header, and a width narrower than a header cuts the header short.
- `rules` (optional): array of { column: string, op: "gt" | "gte" | "lt" | "lte" | "eq" | "neq" | "between" | "contains" | "empty" | "notEmpty", value?: any, to?: any, tone: "info" | "success" | "warning" | "danger", row?: boolean, label?: string } — Conditional formatting: a tone on the cells whose value passes a test. The first rule that matches a cell wins.
- `bars` (optional): array of { column: string, min?: number, max: number } — Number columns drawn with a bar behind each value, as long as the value is large.
- `height` (optional): integer, 160 to 1200
- `plain` (optional): boolean — Draws the table with rules alone: no outer edge, no filled header or footer, no striped rows, no query time. For a page that sets its tables out itself; leave it out in a dashboard.
- `label` (optional): string — Accessible name for the table.
- `rowKey` (optional): string — The column that names a row, such as an id. With it and an `action`, opening a row runs the action with that value at `/@event/key`, e.g. navigate to the row's own page.
- `action` (optional): { event: { name: string, userMessage?: string | binding | call, context?: { [name]: string | number | boolean | array | binding | call } } } | { functionCall: call }
- `emptyMessage` (optional): string | binding | call — What the people using the page read when the query answers with no rows, in place of the component's own empty text. Say what is missing and what to try: "No orders this week yet."
- `errorMessage` (optional): string | binding | call — What the people using the page read when the query fails, in place of the database's error text, which is kept for developers. Say what went wrong in their terms and what to do.
Sends:
- **open**: When a person opens a row (a click, or Enter on it). Only with `rowKey`. Adds `key` (the row's value in the rowKey column).
Example: `{"id":"table","component":"DataGrid","sourceId":"lake","sql":"SELECT * FROM orders","height":360}`
As a tag:
```html
<sf-data-grid source-id="lake" sql="SELECT * FROM orders" height="360"></sf-data-grid>
```

### The rest, by name

For anything else, read `reference/components/<Name>.md` first (its props, what it sends, an example as a tag); read several at once if you need several. The tag is the name in kebab case with `sf-` before it (`FilterBar` is `<sf-filter-bar>`).

The ones a page most often wants beside the three: FilterBar and DateRangePicker (controls that write the shared filter list), Chips (a choice a reader presses), Tabs, PivotTable (rows by columns), KeyValue and Stat (values you already have), Badge (a status in words), BulletGraph (a figure against its target), Sparkline, SmallMultiples (one small chart per group), UnitChart (counts as marks), DecisionCard (approve or reject), Form and RecordForm, ExportButton.

All of them: Text, Icon, Divider, Masthead, SectionHead, Workspace, SideNav, Tabs, TextField, NumberField, ChoicePicker, CheckBox, DateTimeInput, Slider, Form, Stat, KeyValue, Badge, Progress, PivotTable, QueryResult, Message, Conversation, Markdown, Image, CodeBlock, Table, Link, Checklist, Chips, DecisionCard, AskCard, AskPointer, Sparkline, BulletGraph, UnitChart, SmallMultiples, CohortGrid, MetricTree, GeoMap, DateRangePicker, ExportButton, TreeTable, StepFlow, PlanReview, ActionReceipt, PiiReview, ThemeSwitch, SqlProposal, SqlEditor, ObjectBrowser, ReportBuilder, SemanticModelEditor, Explorer, FilterBar, FileBrowser, ModelDiagram, DataSearch, ObjectDetail, RelationshipGraph, NodeGraph, AskData, ContextBuilder, QueryPlan, SourceList, PipelineGraph, AlertList, AlertEditor, ColumnLineage, ColumnLineageView, PipelineView, DatasetReview, IngestWizard, RunHistory, QualityScorecard, PipelineQuality, ExpectationsPanel, SchemaDiff, StreamMetrics, RecordForm.
