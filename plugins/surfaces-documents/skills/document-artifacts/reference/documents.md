# Deck, report and table shapes

Everything here is JSON. A field marked `?` may be left out. Anything not listed is refused.

## A deck

```
{ "id", "title", "catalogId": "urn:surfaces:catalog:analytics:v1", "a2ui": "1.0", "aspect"?: "16:9" | "4:3",
  "transition"?: "fade", "look"?: { "footer"?, "numbers"?: true }, "theme"?: { … }, "slides": [ … ] }
```

In the records, `head` is this without `slides`, and each slide is one `parts/<id>`.

Every slide has an `id` (unique; letters, digits, `-` and `_`), a `layout` and a `title`. It may have a `section` (shown small above the title) and `notes` (what to say, as plain text; never drawn on the slide, and shown under it while presenting only when the presenter presses Notes or N, or all the time in their own Presenter view). `"tone": "accent"` draws it on the theme's accent colour with its words in the colour that reads there: for the first slide and the last, never one with a chart or a table. A `title` or `split` slide draws its points as cards; with `"list": "numbered"` (steps, a ranking) or `"list": "bullets"` they are one plain list instead.

| `layout` | Fields | Use it for |
|---|---|---|
| `title` | `title`, `text`?, `points`? | Opening, closing, a statement with up to six points |
| `media` | `title`, `text`?, `media` | One picture, as large as the slide allows |
| `split` | `title`, `text`?, `points`?, `media`, `mediaSide`? (`end` or `start`) | Words beside a picture |
| `stats` | `title`, `text`?, `stats` | Two to six headline numbers as tiles that fill the slide |
| `figure` | `title`, `text`?, `points`?, `list`?, `figure`, `figureSide`? (`start` or `end`) | One chart or one table, as large as the slide allows, with words beside it if it has any |
| `free` | `title`, `canvas` | Only an arrangement the five above cannot make, such as two charts side by side |

- A point is `{ "title", "text"? }`. At most 6 points, 120 characters a title, 600 a text.
- `media` is `{ "src", "alt", "fit"?: "contain" | "cover" }`. `src` is a picture's name. `alt` is required.
- A stat is `{ "label", "value", "note"? }`: `value` is the figure as it should read, at most 16 characters ("$7.28M", not "$7,277,705.12"), `label` what it counts and `note` one short line under it. At most 6. Up to four sit in one row, or two rows of two when the figures are long; five or six in two rows. Every figure is drawn at one size.
- `figure` is a list holding one catalog component, written as on a free slide's canvas (a `Chart` or a `Table`, with its `id`). It has no position or size: with no `text` or `points` it takes the slide's width, and with them it takes two thirds and the words sit on a panel beside it, as a plain list. Keep those words short: at most three points.
- `"build": true` on a `title` or `split` slide brings its points one at a time.
- A free slide's `title` is not drawn. Put a heading on the canvas if the slide should show one.

### The canvas of a free slide

```
{ "id", "title", "catalogId": "urn:surfaces:catalog:analytics:v1", "width": 960, "height": 540,
  "items": [ { "id", "x", "y", "w", "h", "scale"? } ], "components": [ … ] }
```

- The board is 960 by 540 in a 16:9 deck and 960 by 720 in a 4:3 one.
- `components` is a flat list of catalog components, as on a page, with no root. None may have the id `root`.
- An item places the component with the same `id`, with its top left at `x`, `y`, `w` wide and `h` high, inside the board. Items are listed back to front.
- A unit is one CSS pixel before the slide is scaled. Ordinary text is about 22 units a line, a heading about 40. `"scale": 1.5` draws what the item holds that much larger in the same box: use 1.5 for a heading and 2 for a title.
- Nothing reflows. Give each item the room it needs, keep 40 from the edges, stay on multiples of 20, and do not overlap items unless one is meant to sit on another.
- Use `Row`, `Column` and `Grid` only inside one item.

A stats slide and a figure slide:

```json
{ "id": "numbers", "layout": "stats", "title": "Revenue reached $7.28M on 38,412 orders",
  "stats": [
    { "label": "Revenue", "value": "$7.28M", "note": "Completed orders, 2025" },
    { "label": "Gross margin", "value": "49.7%" },
    { "label": "Orders", "value": "38,412" }
  ] }
```

```json
{ "id": "by-category", "layout": "figure", "title": "Footwear leads, and every category keeps about half as margin",
  "points": [{ "title": "Footwear: $1.2M", "text": "A fifth more than Electronics." }], "list": "bullets",
  "figure": [
    { "id": "chart", "component": "Chart", "sourceId": "page", "sql": "SELECT * FROM categories", "type": "bar", "horizontal": true,
      "x": "category", "y": [{ "column": "revenue", "label": "Revenue" }, { "column": "margin_pct", "label": "Margin", "show": "label", "format": "percent" }],
      "yFormat": "currency", "label": "Revenue by category, with margin beside each bar" }
  ] }
```

The second `y` entry draws no bars: `"show": "label"` writes its figure beside each bar's amount ("$1.2M · 49.7%"), on the page and in the PowerPoint file. One such entry, on a bar chart with one drawn measure.

A free slide with a heading and a chart:

```json
{
  "id": "by-payer",
  "layout": "free",
  "title": "Readmissions by payer",
  "canvas": {
    "id": "by-payer-canvas", "title": "Readmissions by payer", "catalogId": "urn:surfaces:catalog:analytics:v1",
    "width": 960, "height": 540,
    "items": [
      { "id": "heading", "x": 40, "y": 40, "w": 880, "h": 60, "scale": 1.5 },
      { "id": "chart", "x": 40, "y": 120, "w": 880, "h": 380 }
    ],
    "components": [
      { "id": "heading", "component": "Text", "text": "Medicaid stays come back most often", "variant": "h2" },
      { "id": "chart", "component": "Chart", "sourceId": "page", "sql": "SELECT * FROM payers", "type": "bar",
        "x": "payer", "y": [{ "column": "rate", "label": "Readmitted" }], "yFormat": "percent", "label": "Readmission rate by payer" }
    ]
  }
}
```

## A report

```
{ "id", "title", "subtitle"?, "author"?, "date"?, "catalogId": "urn:surfaces:catalog:analytics:v1", "a2ui": "1.0",
  "look"?: { "header"?, "footer"?, "numbers"?: true, "contents"?: true }, "theme"?: { … },
  "blocks": [ … ], "components": [ … ] }
```

In the records, `head` is this without `blocks` (so `components` is in `head`), and each block is one `parts/<id>`.

| `kind` | Fields | What it is |
|---|---|---|
| `heading` | `text`, `level`?: 1, 2 or 3 | A heading. Its `id` is its address. |
| `text` | `text` | Words, as Markdown: paragraphs, lists, bold, italic, links |
| `figure` | `component`, `caption`?, `width`?: `full` or `half` | One of the report's `components`, by id: a chart, a table, a picture |
| `break` | | A new sheet when printed |

Every block has an `id`: letters, digits, `-` and `_`, 64 at most, unique in the report. A heading runs to 200 characters, a text block to 20,000, a caption to 300.

To add a figure, add its component to `head.components` and a `figure` block that names it: two records, `doc/main` and the new part, in one call.

## A theme

How the whole document looks: its colours, its chart colours and its typeface. It is in `head`, so changing it is one `doc/main` write and no slide or block is touched. Left out, the document is drawn in the page's own look.

```json
{ "preset": "Berry", "accent": "#E4572E", "font": "serif" }
```

| Field | Values | What it sets |
|---|---|---|
| `preset` | `Ink`, `Aurora`, `Sand`, `Berry`, `Harbor`, `Moss`, `Mono`, `High contrast`, and five looks: `Broadsheet`, `Swiss`, `Zine`, `Atlas`, `Logbook` | The colours, and for a look also its headings' face, lines for boxes and quiet charts |
| `accent` | A hex colour, `#E4572E` | Links, labels and marks. This is where a brand's colour goes. |
| `font` | `system`, `rounded`, `serif`, `mono` | The typeface of the words |
| `display` | `body`, `didone`, `grotesque`, `condensed`, `old-style`, `mono` | The face of headings |
| `chartTone` | `full`, `muted`, `ink` | How strong the chart colours beside the first are |
| `radius` | 0 to 28 | How round corners are |
| `mode` | `light`, `dark` | Leave out, so the document follows the reader's setting |

- Every field may be left out. Start from a `preset` and add an `accent`; reach for the rest only when asked.
- **A brand's accent alone:** a preset close to it plus its `accent`. **A brand's whole palette:** a theme of the document's own, below. A typeface by name cannot be given either way: say so if asked.
- A value that is not listed, or an accent that is not a hex colour, is left out and the document is still drawn. `status/main` then says so under `theme`: fix the value it names.
- An accent too faint to see on the background is moved, lighter or darker, until it can be, so the colour drawn there is not the one given. `status/main` says so under `theme` and names the colour used ("That accent is too faint against the light background, so #8F8F8F is used in its place there."), and the page says it above the document. A page older than this note moves the accent and says nothing.
- `chartTone` leads the charts with the theme's accent, so it needs a coloured one. With `Mono` or `High contrast`, or an accent that is a grey, it is left out and `status/main` says so under `theme`: those themes keep their own chart colours. Every other built-in theme takes each tone.
- **In the files:** PowerPoint and Word get the colours, the chart colours and a typeface Office has (`system` Arial, `rounded` Calibri, `serif` Cambria, `mono` Courier New). `display`, `radius` and a look's lines are not carried: headings in the file are in the same typeface as the text. A report's Word file is always on white paper, whatever `mode` says.

### A theme of the document's own

For a brand's whole palette, write one record, `themes/<key>`, then name it as the document's `preset`. It is offered by name in the editor's Look section too.

```json
{ "name": "Acme",
  "theme": {
    "light": { "background": "#FFFDF8", "surface": "#F4EFE4", "text": "#1B1B1B", "muted": "#5C5C5C", "accent": "#0B6E4F", "onAccent": "#FFFFFF" },
    "dark":  { "background": "#101412", "surface": "#1A211D", "text": "#F2F5F3", "muted": "#A9B5AE", "accent": "#3FBF8F", "onAccent": "#06120D" },
    "font": "serif", "radius": 4 } }
```

Then `"theme": { "preset": "Acme" }` in `head`.

- `light` and `dark` each take `background`, `surface` (panels and table heads), `text`, `muted` (quiet labels), `accent` and `onAccent` (words on the accent). All are hex colours.
- **Give both `light` and `dark`.** Whatever is left out is the default theme's, so a brand given only in light is the default purple in dark. If the brand has no dark colours, also set `"mode": "light"` in the document's theme.
- It may also give `font`, `radius`, `display` and `chrome`, with the values in the table above.
- Chart colours are worked out from the accent: the first series is the accent, the rest are chosen to be told apart beside it.
- `name` must not be a built-in theme's. Text must be readable on its background (4.5 to 1). A theme that fails either is not used, the document is still drawn, and `status/main` says why under `theme`.
- A document saved with "Save as JSON" does not carry the theme: opened somewhere without the record, it is drawn in the page's look.

## Tables

A chart or a table reads rows with `"sourceId": "page"` and `"sql": "SELECT * FROM <name>"`, where `<name>` is a `tables/<name>` record:

```json
{ "name": "payers", "table": { "rows": [ { "payer": "Medicare", "rate": 0.19 }, { "payer": "Medicaid", "rate": 0.32 } ], "asOf": "2026-12-01T00:00:00Z" } }
```

- Rows are flat objects of text, numbers, true, false or null. Dates are ISO text.
- `asOf` says when the numbers are from, and is shown with them.
- Keep the query to `SELECT * FROM <name>`: then a table is a real table, and a plain bar, line, area or pie chart a real chart, in PowerPoint and Word. Shape the rows before you write them, or with `steps`.
- `steps` shape the rows before anything reads them, in order: `{ "op": "keep", "columns" }`, `drop`, `{ "op": "rename", "from", "to" }`, `{ "op": "filter", "column", "is", "value"? }`, `{ "op": "type", "column", "as" }`, `{ "op": "compute", "as", "left", "operator", "right" }`, `{ "op": "group", "by", "measures": [{ "column"?, "aggregate", "as" }] }`, `{ "op": "sort", "column", "descending"? }`, `{ "op": "limit", "rows" }`, `{ "op": "join", "table", "on": [{ "column", "to" }], "how"?: "inner" | "left" }`. The person adds these in the Data panel; leave theirs as they are.

## A whole small deck, as records

```json
[
  { "path": "doc/main", "body": { "kind": "deck", "order": ["open", "by-payer"],
    "head": { "id": "readmissions", "title": "Readmission risk", "catalogId": "urn:surfaces:catalog:analytics:v1", "a2ui": "1.0" } } },
  { "path": "parts/open", "body": { "id": "open", "value": { "id": "open", "layout": "title", "tone": "accent", "title": "Who comes back within 30 days",
    "text": "Sample numbers.", "points": [{ "title": "The question" }, { "title": "The data" }] } } },
  { "path": "parts/by-payer", "body": { "id": "by-payer", "value": { "id": "by-payer", "layout": "free", "title": "Readmissions by payer", "canvas": "…as above…" } } },
  { "path": "tables/payers", "body": { "name": "payers", "table": { "rows": [ { "payer": "Medicare", "rate": 0.19 } ] } } }
]
```
