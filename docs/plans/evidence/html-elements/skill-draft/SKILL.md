---
name: html-pages
description: Draft, not shipped. Use when someone wants a data page with a layout or look of its own (an editorial report, a branded dashboard, a page that mixes prose and live figures) and a page document's rows and columns are not enough. You write the page as plain HTML and CSS and place Surfaces UI components in it as elements, `<sf-chart>`, `<sf-metric>`, `<sf-data-grid>`, which query, filter, sort and stay accessible by themselves.
---

# Data pages in plain HTML

A page here is your own HTML and CSS with Surfaces UI components placed in it as custom elements. You own the layout, the type and the words. The elements own everything about data: the query, the chart's form, sorting and paging in the database, the table behind every chart, keyboard and screen-reader support.

Use `artifact-pages` instead when a plain dashboard will do: a page document is shorter, is checked as a whole before it is drawn, and can be arranged by hand afterwards. Use this when the layout is the point.

## Method

1. **Settle what you may read**, as `artifact-pages` says. The same three levels hold here.
2. **Plan the look before any HTML**, in the form `reference/looks.md` gives: a theme, a masthead, a section device, a heading style, captions and a voice. It holds four worked looks (broadsheet, Swiss, zine, atlas) with a page for each; start from one, or write your own from the subject. If a design skill is loaded (Anthropic's `frontend-design`), follow its two passes: a short plan of colour, type, layout and principles, reviewed against the brief, then the build. Without one, still write the plan down. The subject of the data is the brief: a ferry season does not look like a fraud queue.
3. **Put the palette in a theme, not in your CSS.** The plan's colours are the theme's six for each mode: `background`, `surface`, `text`, `muted`, `accent`, `onAccent`. Write the theme out whole, `{ name, radius, font: "system", density: "comfortable", display, chrome, light: {…}, dark: {…} }`, with no `charts`, and pass it to `surfaces.defineElements({ theme })`: the charts then lead with your accent itself, with companions chosen from the library's tested hues. (A theme spread from a preset in `surfaces.presets` keeps that preset's chart colours.) The library derives every other colour and adjusts any that would not be readable, so light and dark both hold.
4. **Write your CSS with the theme's variables only**, by the names under "The theme's variables" below. A name that does not exist gives no colour and no warning, so do not guess one. No hex values and no pixel spacing in the page (a hairline `1px` border and a `2px` focus ring are fine; a layout measure in `rem`, `ch` or a `clamp()` is yours). The library does not paint the page: set `background: var(--sf-color-bg)` and `color: var(--sf-color-text)` on `body` yourself. Set your headings in the theme's display face, `font-family: var(--sf-font-display)`, so they match the figures inside the elements, which take it too. Body text, and the labels, axes and table cells inside an element, stay in `--sf-font`.
5. **Place an element for each data view.** Names and props are the catalog's (`reference/catalog.md`): the tag is `sf-` and the component's name in kebab case, a prop is an attribute in kebab case, a list, object or binding is JSON in the attribute, and a true-or-false prop is the bare attribute (`horizontal`). Do not guess a prop: one the catalog does not list is refused, and the element shows a notice.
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
