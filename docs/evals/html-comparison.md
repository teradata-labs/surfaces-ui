# Surfaces documents against static HTML

Measured on 19 December 2026 for a write-up on what Surfaces UI costs and saves next to plain HTML. Two questions: how many tokens a model writes for the same page as a Surfaces document and as static HTML, for six kinds of page and one change to each; and how the tables draw (`DataGrid` and `TreeTable` against a plain HTML table) at 10,000, 50,000 and 1,000,000 rows.

Everything here was measured by the scripts in [`html-comparison/bench`](html-comparison/bench); the records are in [`html-comparison/results`](html-comparison/results). Nothing is an estimate, but read the limits below before quoting a number.

## The short version

- **A Surfaces document is 2.2 to 5.7 times fewer tokens to write than the same page as HTML.** The gap is widest where the HTML has to carry its numbers and its behaviour (the dashboard, the report, the form) and narrowest where it is mostly words (the landing page, a chat reply).
- **An edit is 1.6 to 3.9 times fewer tokens than a targeted `str_replace`, and 7 to 30 times fewer than rewriting the file.** One exception: adding a field to the form costs more as a Surfaces edit (293) than as an HTML patch (211), because `update` replaces the form's whole `fields` list.
- **The model pays for the catalog in input instead.** Before it can write a document it needs the components described: 5,462 to 9,253 tokens with only the components a page uses written out, 39,981 for the whole analytics catalog. That part of a prompt can be cached; the output cannot.
- **Static HTML draws faster.** It settled in 11 to 70 ms; the Surfaces pages in 191 to 399 ms. The difference is the script: `surfaces-page.js` (452 KB gzipped) and ECharts (360 KB) against Chart.js (73 KB).
- **At scale the order flips.** The HTML table took 3.4 s and 700,030 DOM nodes at 50,000 rows, 54 s and 1.75 million nodes at 250,000, and crashed the tab at 1,000,000. `DataGrid` drew its first rows at 1,000,000 in 2.9 s with 265 nodes; `TreeTable` with every row open in 1.5 s with 385.

## Tokens to write a page

One brief per kind of page, written twice: as a Surfaces document (`pages/surfaces.mjs`, checked by `validatePage` or `validateApp` against the analytics or site catalog) and as the static HTML a model writes when asked for the same page as one file (`pages/html.mjs`: its own CSS, Chart.js from a CDN, the numbers typed into the page). Both were written by an agent (Claude Code), in one session, from the same brief. The HTML numbers are filled in from the same 2,400 rows the documents read (`pages/data.mjs`), so they are true. Counted with `@anthropic-ai/tokenizer`; `js-tiktoken`'s `o200k_base` puts the ratio within 8% of it on every row (4.97 against 5.39 for the report, the widest) (`results/pages.json` has both).

| Page | Components | Surfaces document | Static HTML | HTML ÷ Surfaces | Instructions, only the components used | Instructions, whole catalog |
|---|---|---|---|---|---|---|
| dashboard | 12 | 557 | 3,168 | 5.7× | 9,253 | 39,981 |
| report | 6 | 263 | 1,417 | 5.4× | 7,656 | 39,981 |
| form | 4 | 374 | 1,901 | 5.1× | 5,778 | 39,981 |
| landing | 13 | 705 | 1,682 | 2.4× | 5,462 | 11,469 |
| chat | 7 | 270 | 583 | 2.2× | 9,032 | 39,981 |
| website | 16 | 984 | 2,397 | 2.4× | 5,607 | 11,469 |

The Surfaces document carries no rows: a `Metric` or a `Chart` names its source and its SQL, and the numbers come from the database when the page opens. The HTML must carry every number it shows, and the code for whatever it does with them. The parity is not exact, and the difference favours Surfaces: its dashboard filters on any column and its grid sorts and pages all 2,400 orders; the HTML filters by region only and shows the latest 20.

"Instructions" is `surfaceAgentPrompt` for the page's catalog: with `components` naming only the ones the page uses (the others listed by name, for `component_docs`), and whole. A model writing HTML needs no such prompt.

## Tokens to change a page

One change to each, as a person asks for it. The Surfaces side is the `PageEdit`s (`editPage`), the A2UI `updateComponents` for the chat reply, and the new route and navigation for the website. The HTML side is the `str_replace` calls a model sends, as tool input, and the whole file as rewritten.

| Page | The change asked for | Surfaces edit | HTML str_replace | HTML rewritten |
|---|---|---|---|---|
| dashboard | Add a chart of returns by region beside the region chart. | 111 | 385 | 3,367 |
| report | Turn the chart on its side and add a line about returns at the end. | 56 | 159 | 1,444 |
| form | Add an optional phone number after the email. | 293 | 211 | 2,022 |
| landing | Change the headline to "Built to be fixed" and add a pricing section with three plans before the quote. | 154 | 241 | 1,815 |
| chat | Show it by month instead. | 82 | 316 | 586 |
| website | Add an FAQ page to the site and its navigation. | 232 | 619 | 1,875 |

The website edit shows the structural difference most plainly: the HTML site repeats its header in every file, so a new page means a patch to each of them.

## Time to draw

Headless Chromium 158, 1280 by 860, five runs, median. "Settled" is the last change to the DOM before a second with none. The analytics pages load `surfaces-page.js` and ECharts, as a plain HTML page does; the site-catalog pages (landing and website) load a bundle of this bench that carries every renderer (1.08 MB gzipped), since the page script carries only the analytics catalog. Chart.js was served locally in place of its CDN. No page logged an error; `results/shots` has a screenshot of each side.

| Page | Surfaces: first paint | Surfaces: settled | HTML: first paint | HTML: settled | Surfaces DOM nodes | HTML DOM nodes |
|---|---|---|---|---|---|---|
| dashboard | 296 ms | 399 ms | 80 ms | 70 ms | 533 | 195 |
| report | 196 ms | 308 ms | 64 ms | 56 ms | 97 | 79 |
| form | 212 ms | 191 ms | 28 ms | 22 ms | 298 | 57 |
| landing | 340 ms | 328 ms | 32 ms | 21 ms | 81 | 66 |
| chat | 204 ms | 301 ms | 44 ms | 45 ms | 30 | 16 |
| website | 288 ms | 282 ms | 28 ms | 11 ms | 55 | 49 |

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
- **One brief per kind, one author.** Six pages are not a survey of what pages look like.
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
```
