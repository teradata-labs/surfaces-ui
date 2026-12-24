# Deck, report and table shapes

Everything here is JSON. A field marked `?` may be left out. Anything not listed is refused.

## A deck

```
{ "id", "title", "catalogId": "urn:surfaces:catalog:analytics:v1", "a2ui": "1.0", "aspect"?: "16:9" | "4:3",
  "transition"?: "fade", "look"?: { "footer"?, "numbers"?: true }, "slides": [ … ] }
```

In the records, `head` is this without `slides`, and each slide is one `parts/<id>`.

Every slide has an `id` (unique; letters, digits, `-` and `_`), a `layout` and a `title`. It may have a `section` (shown small above the title) and `notes` (what to say; never drawn).

| `layout` | Fields | Use it for |
|---|---|---|
| `title` | `title`, `text`?, `points`? | Opening, closing, a statement with up to six points |
| `media` | `title`, `text`?, `media` | One picture, as large as the slide allows |
| `split` | `title`, `text`?, `points`?, `media`, `mediaSide`? (`end` or `start`) | Words beside a picture |
| `free` | `title`, `canvas` | A chart, a table, or any arrangement the three above cannot make |

- A point is `{ "title", "text"? }`. At most 6 points, 120 characters a title, 600 a text.
- `media` is `{ "src", "alt", "fit"?: "contain" | "cover" }`. `src` is a picture's name. `alt` is required.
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
  "look"?: { "header"?, "footer"?, "numbers"?: true, "contents"?: true },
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
  { "path": "parts/open", "body": { "id": "open", "value": { "id": "open", "layout": "title", "title": "Who comes back within 30 days",
    "text": "Sample numbers.", "points": [{ "title": "The question" }, { "title": "The data" }] } } },
  { "path": "parts/by-payer", "body": { "id": "by-payer", "value": { "id": "by-payer", "layout": "free", "title": "Readmissions by payer", "canvas": "…as above…" } } },
  { "path": "tables/payers", "body": { "name": "payers", "table": { "rows": [ { "payer": "Medicare", "rate": 0.19 } ] } } }
]
```
