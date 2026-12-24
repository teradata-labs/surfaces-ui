---
name: html-pages
description: Draft, not shipped. Use when someone wants a data page with a layout or look of its own (an editorial report, a branded dashboard, a page that mixes prose and live figures) and a page document's rows and columns are not enough. You write the page as plain HTML and CSS and place Surfaces UI components in it as elements, `<sf-chart>`, `<sf-metric>`, `<sf-data-grid>`, which query, filter, sort and stay accessible by themselves.
---

# Data pages in plain HTML

A page here is your own HTML and CSS with Surfaces UI components placed in it as custom elements. You own the layout, the type and the words. The elements own everything about data: the query, the chart's form, sorting and paging in the database, the table behind every chart, keyboard and screen-reader support.

Use `artifact-pages` instead when a plain dashboard will do: a page document is shorter, is checked as a whole before it is drawn, and can be arranged by hand afterwards. Use this when the layout is the point.

## Method

1. **Settle what you may read**, as `artifact-pages` says. The same three levels hold here.
2. **Plan the look before any HTML.** If a design skill is loaded (Anthropic's `frontend-design`), follow its two passes: a short plan of colour, type, layout and principles, reviewed against the brief, then the build. Without one, still write the plan down. The subject of the data is the brief: a ferry season does not look like a fraud queue.
3. **Put the palette in a theme, not in your CSS.** The plan's colours are the theme's six for each mode: `background`, `surface`, `text`, `muted`, `accent`, `onAccent`. Pass them to `surfaces.defineElements({ theme })`, starting from a preset (`surfaces.presets`). The library derives every other colour and adjusts any that would not be readable, so light and dark both hold.
4. **Write your CSS with the theme's variables only**: `--sf-color-*`, `--sf-space-*`, `--sf-font-size-*`, `--sf-radius*`, `--sf-target-min`. No hex values and no pixel spacing in the page. A display typeface is yours to choose (`font-family` on headings); body text and everything inside an element stay in `--sf-font`.
5. **Place an element for each data view.** Names and props are the catalog's (`reference/catalog.md`): the tag is `sf-` and the component's name in kebab case, a prop is an attribute in kebab case, and a list, object or binding is JSON in the attribute. Do not guess a prop: one the catalog does not list is refused, and the element shows a notice.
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
- **Long props can go inside the element** as `<script type="application/json">{ ... }</script>`; attributes win over it.

## What still holds

- **Charts follow `chart-standards`, whatever the page looks like.** Do not restyle inside an element to add decoration, a second scale or a truncated axis. The look comes from the theme.
- **Never draw a chart or a table yourself** with your own script. If the catalog has no component for it, say so.
- **Never fetch rows and work on them in the page.** A figure in your prose that comes from the data is a `<sf-metric>`, or a number you read at the level the person agreed to.
- **The page is not for a chat thread.** It is a whole document: an artifact, a file, a site page.
