# Custom pages in plain HTML

When a design needs more than rows and columns of components, write the page yourself. A custom page is an ordinary HTML file: your own markup and CSS for the masthead, the prose and the layout, with Surfaces UI components placed in it as tags.

```html
<h1>Orders held through the autumn</h1>
<p>Stores are still far ahead of the web and the app.</p>

<sf-chart source-id="page" sql="SELECT * FROM orders" type="line" x="month" x-grain="month"
  y='[{"column":"orders","aggregate":"sum","label":"Orders"}]' label="Orders by month" height="320"></sf-chart>
```

The tags are the same components a React app uses, with the same checks, theme and accessibility. The page's author writes no React and runs no build step.

## Which route to use

| You want | Use |
|---|---|
| A dashboard an agent draws in a chat, or a page people arrange by hand | A page document or an A2UI surface. The catalog does the layout. |
| A report look on that dashboard | A look's theme, with `Masthead` and `SectionHead`. See [looks.md](looks.md). |
| A layout, type and words that are all your own, in a file or an artifact | A custom page, as here |
| The same freedom inside a React app | Your own JSX around the components from `@surfaces-ui/components` |

A custom page is for a whole document a person or a model wrote. It is not a way to put HTML inside a chat reply or a surface: nothing outside the catalog is drawn there.

## A whole page

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Orders</title>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/@surfaces-ui/page/dist/surfaces-page.css">
  <script src="https://cdn.jsdelivr.net/npm/echarts/dist/echarts.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/@surfaces-ui/page/dist/surfaces-page.js"></script>
  <style>
    body { margin: 0; padding: var(--sf-space-8); background: var(--sf-color-bg); color: var(--sf-color-text); font-family: var(--sf-font); }
    h1 { font-family: var(--sf-font-display); }
    .figures { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: var(--sf-space-6); }
  </style>
</head>
<body>
  <sf-masthead kicker="Retail ledger" title="Orders" standfirst="Twelve months by channel."></sf-masthead>

  <div class="figures">
    <sf-metric source-id="page" sql="SELECT * FROM orders" column="orders" aggregate="sum" label="Orders"></sf-metric>
    <sf-metric source-id="page" sql="SELECT * FROM orders" column="revenue" aggregate="sum" label="Revenue" format="currency"></sf-metric>
  </div>

  <sf-data-grid source-id="page" sql="SELECT * FROM orders" height="320" label="Orders"></sf-data-grid>

  <script type="application/json" data-sf-table="orders">
    [{ "month": "2026-01-01", "channel": "store", "orders": 690, "revenue": 51200 }]
  </script>
  <script>surfaces.defineElements({ theme: "Broadsheet" });</script>
</body>
</html>
```

Pin an exact version of each script in a page you keep.

## How a component becomes a tag

Every component page in the playground has an **HTML** tab that shows its example as a tag, and each page under [catalog/components](catalog/components) ends with the same. The rules:

| In the catalog | In HTML |
|---|---|
| A component, `DataGrid` | `<sf-data-grid>`: `sf-` and the name in kebab case, with a closing tag |
| A prop, `xGrain` | An attribute, `x-grain` |
| Text or a number | The value as written: `height="320"` |
| A list, an object or a binding | JSON in the attribute, in single quotes: `filters='{"@path":"/filters"}'` |
| A prop that is true | The bare attribute: `horizontal` |
| A component that holds others by id (`Row`, `Column`, `Grid`, `Card`, `RowList`, `Button`) | No tag. Layout is your HTML and CSS, and a button is your own. |

A prop the catalog does not list is refused: the element shows a notice in its place, the console names it, and the page gets an `sf-problem` event.

## What `defineElements` takes

| Option | What it is |
|---|---|
| `theme` | A preset's name (`"Sand"`, `"Swiss"`) or a whole theme. See [looks.md](looks.md). |
| `tables` | Rows by table name, read with source `"page"`. Rows can also sit in the page as `<script type="application/json" data-sf-table="orders">`. |
| `data` | The shared data model the tags bind to, such as `{ filters: [] }` |
| `dataSource` | Your own `DataSource`, in place of rows in the page |
| `components` | Components of your own, each given a tag like ours |
| `mode` | `"light"`, `"dark"` or `"system"`, which follows the device and is the default |
| `locale` | The locale for numbers and dates, such as `"en-GB"`. `"en-US"` when left out. |
| `labels` | Words to use in place of the English defaults, by name |
| `onAction` | Called when a person uses a control that sends an event. The same event is dispatched on the element as `sf-action`. |

It returns `setData(path, value)` for your own controls to write the model, `getData()` to read it, `tags` (each element name with the component it draws), `refresh()` and `unmount()`.

- **Every tag shares one data model.** Bind each view's `filters` to one path and a single `<sf-filter-bar>`, or a button of your own, filters them all.
- **Rows in the page are read with `SELECT * FROM <table>` only.** Narrow a view with `filters`.
- **Give each tag a block to sit in**: a grid cell, a `div`, a `section`.
- **Nothing is kept across a reload.**

## Your own HTML around them

The library does not paint the page, so the background, the type and the spacing are yours. Keep them on the theme and they follow light and dark and any look:

- Colours and spacing from `--sf-*` variables (`--sf-color-bg`, `--sf-color-text`, `--sf-color-accent-text`, `--sf-color-divider`, `--sf-space-4`), never a value of your own.
- Headings in `var(--sf-font-display)`, so they match the figures inside the components.
- A figure's size with `--sf-figure-size`, set on or above a metric.

Your own markup is not checked by the library: its contrast, focus and keyboard use are yours to get right.

## What has and has not been run

Run in Chromium from a file, at desktop and phone width, light and dark, with no accessibility violations found by axe, and drawn in a Claude artifact. Not yet run: with a live database through `surfaces-connected.js`. `defineElements` is in `@surfaces-ui/page` from 0.13.0, and has drawn from that version on jsDelivr in a plain HTML file: the Logbook look, a masthead, a section head, two metrics, a chart and a grid, with no console error.
