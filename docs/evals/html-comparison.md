# Surfaces documents against static HTML

Measured on 19 December 2026 for a write-up on what Surfaces UI costs and saves next to plain HTML. Two questions: how many tokens a model writes for the same page as a Surfaces document and as static HTML, for seven kinds of page and one change to each; and how the tables draw (`DataGrid` and `TreeTable` against a plain HTML table) at 10,000, 50,000 and 1,000,000 rows.

Everything here was measured by the scripts in [`html-comparison/bench`](html-comparison/bench); the records are in [`html-comparison/results`](html-comparison/results). Nothing is an estimate, but read the limits below before quoting a number.

## The short version

- **A Surfaces document is 2.1 to 5.0 times fewer tokens to write than the same page as HTML.** The gap is widest where the HTML has to carry its numbers and its behaviour (the dashboard, the report, the form) and narrowest where it is mostly words (the landing page, a chat reply). The most complex page, an operations console of 63 components, is 2,882 tokens against 9,569 (3.3 times).
- **An edit is 1.6 to 32 times fewer tokens than a targeted `str_replace`, and 7 to 252 times fewer than rewriting the file.** The 32 and the 252 are the console's layout change (move a section, change a target): 38 tokens as a document, 1,199 as a patch that cuts and pastes the HTML block and works out where the target mark sits again. One exception: adding a field to the form costs more as a Surfaces edit (293) than as an HTML patch (211), because `update` replaces the form's whole `fields` list.
- **The model pays for the catalog in input instead.** Before it can write a document it needs the components described: 5,495 to 14,726 tokens with only the components a page uses written out, 40,125 for the whole analytics catalog. That part of a prompt can be cached; the output cannot.
- **Static HTML draws faster.** It settled in 14 to 114 ms; the Surfaces pages in 209 to 608 ms. The difference is the script: `surfaces-page.js` (458 KB gzipped) and ECharts (360 KB) against Chart.js (73 KB).
- **At scale the order flips.** The HTML table took 3.4 s and 700,030 DOM nodes at 50,000 rows, 54 s and 1.75 million nodes at 250,000, and crashed the tab at 1,000,000. `DataGrid` drew its first rows at 1,000,000 in 2.9 s with 265 nodes; `TreeTable` with every row open in 1.5 s with 385.

## Tokens to write a page

One brief per kind of page, written twice: as a Surfaces document (`pages/surfaces.mjs`, checked by `validatePage` or `validateApp` against the analytics or site catalog) and as the static HTML a model writes when asked for the same page as one file (`pages/html.mjs`: its own CSS, Chart.js from a CDN, the numbers typed into the page). Both were written by an agent (Claude Code), in one session, from the same brief. The HTML numbers are filled in from the same 2,400 rows the documents read (`pages/data.mjs`), so they are true. Counted with `@anthropic-ai/tokenizer`; `js-tiktoken`'s `o200k_base` puts the ratio within 7% of it on every row (4.69 against 5.0 for the form, the widest) (`results/pages.json` has both).

| Page | Components | Surfaces document | Static HTML | HTML ÷ Surfaces | Instructions, only the components used | Instructions, whole catalog |
|---|---|---|---|---|---|---|
| dashboard | 21 | 809 | 3,168 | 3.9× | 9,527 | 40,125 |
| report | 10 | 369 | 1,417 | 3.8× | 7,822 | 40,125 |
| form | 4 | 382 | 1,901 | 5.0× | 5,778 | 40,125 |
| landing | 13 | 705 | 1,682 | 2.4× | 5,495 | 11,502 |
| chat | 7 | 280 | 583 | 2.1× | 9,032 | 40,125 |
| website | 16 | 984 | 2,397 | 2.4× | 5,607 | 11,502 |
| operations | 63 | 2,882 | 9,569 | 3.3× | 14,726 | 40,125 |

The Surfaces document carries no rows: a `Metric` or a `Chart` names its source and its SQL, and the numbers come from the database when the page opens. The HTML must carry every number it shows, and the code for whatever it does with them. The parity is not exact, and the difference favours Surfaces: its dashboard filters on any column and its grid sorts and pages all 2,400 orders; the HTML filters by region only and shows the latest 20.

"Instructions" is `surfaceAgentPrompt` for the page's catalog: with `components` naming only the ones the page uses (the others listed by name, for `component_docs`), and whole. A model writing HTML needs no such prompt.

## What the first run found wrong, and what changed

The first run drew every page, but put side by side the Surfaces pages looked worse than the HTML, and most of that was the library, not the documents. Each fault below was fixed in the library, with a test, before the numbers above were taken again:

- A `NavBar` given one group with no label folded every link into a single "More" button. A group with no label now puts its links straight on the bar.
- A website drawn by `AppView` got a side navigation. An app of the site catalog now gets a `NavBar` across the top.
- Site blocks ran edge to edge, flush left. `Hero`, `Section`, `Footer`, `Quote`, `Callout` and `Media` now keep to a centred measure (72rem); a `Button` in a `Section` no longer stretches across the page; a hero's button and link line up.
- A month axis put "2026" under January. It now reads "Jan 2026", then "Feb".
- Bars were capped at 40px, so five bars across a wide page were thin posts. The cap is 96px.
- Dates written as days in a page's rows showed as "2026-12-28 00:00:00". They are dates now.
- A `PivotTable` could not write money, and whole amounts of money everywhere were written with ".00". Measures take `format`, and `$252` stays `$252`.
- A filter written as a day against a page's date column matched nothing, and money under a thousand in a `Metric` or `BulletGraph` was written with ".00" (both found by the operations console, below).
- A `FilterBar` started on whichever column came first in the query, by its raw name, with "contains" for text. It now keeps `columns` in the order given, takes `labels`, and starts text on "is".

Some of the gap was the documents: the first ones had no headings over the charts, raw column names in the grid and pivot, and the website drawn without its shell. They now carry the headings, labels and formats the HTML has, which is why the dashboard grew from 557 tokens to 809 and the report from 263 to 369 (the layout props added later are 12 of those). `results/side-by-side` shows each pair as it is now.

What is still different: the HTML pages set their own page width and a white background, where a Surfaces analytics page takes the width and colour of whatever holds it; the Surfaces metrics write $672.1K where the HTML wrote $672,097; and the form's fields keep a reading width while the HTML's run the column.

## The most complex page: an operations console

The six pages above are each one idea. The seventh asks the most of both sides: four headline numbers for the second half of the year against the first, each with its trend by month; three targets as bullet graphs; a date range and a filter bar over everything below them; tabs of a line with a reference line, a stacked bar and a heatmap; a breakdown of revenue into orders and average order, each against the first half; one small chart per region on a shared scale; a pivot with totals; a bar of orders by status; and a grid of every order with rules (returned in red, large orders in green), a bar behind each amount and money formats. 63 components of 17 kinds.

It is laid out with the catalog's layout props rather than by hand, and they are what an agent uses in place of CSS: the root `Column` takes `gap: 6` and `padding: 6`; the title row is a `Row` with `sizes: ["fill", "hug"]` and `align: "end"`, so the note sits at the right on the title's baseline; the controls are a `Row` with the date range hugging its content and the filters filling the rest; the main area is a `Grid` with `widths: [2, 1]` and `align: "start"`, so the breakdown is a third of the width and as tall as its content beside the tabs; the lower pair is `widths: [3, 2]`; every `Card` has `padding: 4` (the number tiles 3) and every heading sits in a `Column` with `gap: 3`. The steps are the theme's spacing scale (`--sf-space-*`), so the same document is denser or roomier under another theme, and a person's Arrange edits these same props. The other documents use them too now: the dashboard, report and form are padded `Column`s, the dashboard's charts align to the top, and the chat reply's buttons hug their words.

The HTML is 9,569 tokens, and the difference in kind matters more than the ratio. To make its filters work it carries revenue and orders for every region, category and month (360 cells) and recomputes every view from them in its own script; the Surfaces document carries no numbers and every view asks the database. The HTML still filters less: it has no status filter and its table is the largest 25 orders, where the grid holds all 2,400 and sorts and filters them in the query. Its bullet graphs and sparklines are drawn from numbers typed into the markup, so moving a target means working out where the mark sits again, which is why the edit costs 1,199 tokens as a patch against 38 as a move and an update.

What this page found wrong in the library, fixed before the numbers were taken: a filter written as a day ("2026-07-01") against a page's date column matched nothing in the in-memory source, so the headline numbers filtered to a half year drew "–" (this came from typing a page's days as dates, the fix above); and the bullet graphs wrote their scale as "$0.00" and "$340.00". The first time it was drawn the document also gave the `MetricTree`'s nodes the half-year filter as well as the comparison, which compared nothing; the tree takes the filter once, on itself.

## Tokens to change a page

One change to each, as a person asks for it. The Surfaces side is the `PageEdit`s (`editPage`), the A2UI `updateComponents` for the chat reply, and the new route and navigation for the website. The HTML side is the `str_replace` calls a model sends, as tool input, and the whole file as rewritten.

| Page | The change asked for | Surfaces edit | HTML str_replace | HTML rewritten |
|---|---|---|---|---|
| dashboard | Add a chart of returns by region beside the region chart. | 190 | 385 | 3,367 |
| report | Turn the chart on its side and add a line about returns at the end. | 56 | 159 | 1,444 |
| form | Add an optional phone number after the email. | 293 | 211 | 2,022 |
| landing | Change the headline to "Built to be fixed" and add a pricing section with three plans before the quote. | 154 | 241 | 1,815 |
| chat | Show it by month instead. | 82 | 316 | 586 |
| website | Add an FAQ page to the site and its navigation. | 232 | 619 | 1,875 |
| operations | Move the targets below the filters and raise the revenue target to $750,000. | 38 | 1,199 | 9,569 |

The website edit shows the structural difference most plainly: the HTML site repeats its header in every file, so a new page means a patch to each of them.

## Time to draw

Headless Chromium 158, 1280 by 860, five runs, median. "Settled" is the last change to the DOM before a second with none. The analytics pages load `surfaces-page.js` and ECharts, as a plain HTML page does; the site-catalog pages (landing and website) load a bundle of this bench that carries every renderer (1.08 MB gzipped), since the page script carries only the analytics catalog. Chart.js was served locally in place of its CDN. No page logged an error; `results/shots` has a screenshot of each side.

| Page | Surfaces: first paint | Surfaces: settled | HTML: first paint | HTML: settled | Surfaces DOM nodes | HTML DOM nodes |
|---|---|---|---|---|---|---|
| dashboard | 288 ms | 365 ms | 100 ms | 75 ms | 254 | 195 |
| report | 196 ms | 300 ms | 76 ms | 67 ms | 101 | 79 |
| form | 228 ms | 209 ms | 32 ms | 22 ms | 298 | 57 |
| landing | 332 ms | 321 ms | 28 ms | 17 ms | 85 | 66 |
| chat | 220 ms | 320 ms | 32 ms | 59 ms | 32 | 16 |
| website | 332 ms | 318 ms | 32 ms | 14 ms | 68 | 49 |
| operations | 432 ms | 608 ms | 124 ms | 114 ms | 699 | 566 |

## Tables at 10,000, 50,000 and 1,000,000 rows

The same six columns on every side. The HTML table is one static file with every row in the markup (1.2 MB, 5.9 MB and 119 MB). `DataGrid` reads a `memoryDataSource` built in the page; `TreeTable` holds batches of 1,000 rows, every batch open, so every row is an open row. For the components, rows are made before the clock starts (`rowsMadeMs` in `results/tables.json`: 849 ms for the grid at 1,000,000) and the time is from mounting to the first rows drawn. For HTML, "first rows on screen" is first contentful paint and the table is loaded at the load event. "Jump to the middle" sets the scroll to half way and waits until the row there is drawn. Three runs, median.

| Rows | Kind | First rows on screen | Whole table loaded | DOM nodes | Jump to the middle |
|---|---|---|---|---|---|
| 10,000 | html | 280 ms | 804 ms | 140,030 | 2.4 ms |
| 10,000 | grid | 204.2 ms | n/a | 421 | 47.6 ms |
| 10,000 | tree | 98.5 ms | n/a | 385 | 20.5 ms |
| 50,000 | html | 272 ms | 3,406 ms | 700,030 | 8.3 ms |
| 50,000 | grid | 296.8 ms | n/a | 421 | 127.3 ms |
| 50,000 | tree | 131.9 ms | n/a | 385 | 24.8 ms |
| 1,000,000 | html | crashed | crashed |  |  |
| 1,000,000 | grid | 2945.7 ms | n/a | 265 | 32.6 ms |
| 1,000,000 | tree | 1473.4 ms | n/a | 385 | 189 ms |


Past 50,000 rows the HTML table was run alone (`run-html-large.mjs`, `results/tables-html-large.json`): 250,000 rows loaded in 54,354 ms with 1,750,017 DOM nodes, and 1,000,000 crashed the tab after 180 seconds, with the kernel killing a process for lack of memory, on a container with 4 CPUs and 15 GB.

## Limits

- **No live model.** The network policy of the session refused the Anthropic API, so no model wrote these pages: an agent wrote both sides by hand, and tokens were counted offline. A model asked for the same page will write more or less than this; [app-generation.md](app-generation.md) has what live models wrote as whole apps.
- **The tokenizer is not the one current models bill by.** `@anthropic-ai/tokenizer` is the published Claude tokenizer, older than these models. The ratios are what to quote, not the counts.
- **One brief per kind, one author.** Seven pages are not a survey of what pages look like.
- **The data source is in memory.** In production the grid's blocks come from a database, which adds a round trip per block and takes away the 849 ms of making rows in the page. A 10 million row run against Parquet, as [the plan](../plan.md) asks for under Verification, has not been done.
- **Heap is not compared.** Chrome's `JSHeapUsedSize` does not count Arrow's buffers or the DOM, so it is in the records but not the tables.

## Run it

```bash
pnpm install && pnpm build            # at the repository's root
cd docs/evals/html-comparison/bench
npm install
node build.mjs                        # bundles grid-entry.tsx and pages-entry.tsx
node run-pages.mjs 5                  # results/pages.json
node make-tables.mjs 10000,50000,1000000 && node run-tables.mjs 10000,50000,1000000 3   # results/tables.json
node shots.mjs                        # results/shots
node side-by-side.mjs                 # results/side-by-side, from the shots
```
