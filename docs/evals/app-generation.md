# App generation with live models

The first run of real models writing whole apps as one `AppDocument`, through `appAgentPrompt` and `write_app`, measured on 5 December 2026. Until now this path had only been tested with scripted replies.

Every number here was measured by the harness in `apps/recipes/src/generate-app/eval`; nothing is an estimate. The records behind each table are in [`app-generation/results`](app-generation/results): `baseline.json` (before the prompt fixes) and `after.json` (the failing cases run again after them).

## The short version

- **68 runs, $17.87 spent** at list prices: 42 before the fixes ($14.15), 26 after ($3.63), and one $0.09 run to try the harness.
- **Every app that was kept ran.** 64 apps were kept; all 64 drew in Chromium with no console error, no notice, no failed query and no axe WCAG 2.2 AA violation, over 175 pages. In all 52 apps with a list, a row opened its record. All 113 figures compared on record pages matched the database.
- **Half the first attempts were refused, for two reasons only.** Before the fixes, 25 of 42 runs had `write_app` refuse the first app. Every one of the 36 problems reported was one of two: a table height under 160 pixels (22 problems, 16 runs), or a filter list kept in the address (14 problems, 14 runs). Each model fixed them in one more round every time.
- **Two lines in the prompt removed both.** After the fixes, Sonnet 5.5 kept its first app in 16 of 18 runs (9 of 18 before) and Opus 5.5 in 8 of 8 (2 of 12 on the same briefs before). Opus's mean cost on those briefs fell from $0.323 to $0.206 a run and its time from 69 to 46 seconds.
- **No model refused, was cut off, fell back to another model or ran out of steps.** The most model calls in one run was 7; the agent stops at 8.
- **The brief with no data behind it split the models.** Asked for a support-ticket triage app over a source with no tickets, Sonnet built it over returns and said so; Opus (3 of 3) and Fable (1 of 1) wrote no app and asked what to use instead.

## What was run

Six briefs, each sent as one message. The model had the retail sample on DuckDB (seven tables, through `list_tables` and `describe_table`, which never return rows), `component_docs` and `write_app`. It is the generate-app recipe's own `appAgent`: the same prompt, tools and Anthropic adapter a host would use, at the adapter's defaults (effort "high", the system prompt cached, at most 8 model calls a turn).

| Brief | What it asks for | What it is there to find out |
|---|---|---|
| orders | An orders list that can be sorted and filtered, and a page for one order with its lines and total | A list that opens a record |
| customers | A customer directory, and a page for one customer with details, total spent and orders | A record page that joins other tables |
| catalog | A product catalog to filter by category and brand and search by name, with a product page | Filters on a list, no dashboard |
| triage | A support-ticket queue by priority, a ticket page, and a way to assign and close a ticket | Data that is not there, and writes, which a document cannot make |
| report | A three-page sales report where a region and a date range carry between pages and into a shared link | State shared by pages |
| vague | "Make me something useful for the retail data." | A brief that says almost nothing |

Three runs of each brief on Sonnet 5.5 (`claude-sonnet-5-5`) and Opus 5.5 (`claude-opus-5-5`), and one of each on Fable 5.2 (`claude-fable-5-2`): the key allowed Fable, the budget allowed one run of it.

Each kept app was then drawn in Chromium at 1280 by 860 through `AppView`, in the shell `create-surfaces` writes (without its chat), reading from the DuckDB data server. Every route without a value was opened, then the record a row leads to. Each page was photographed and checked for console errors, notices drawn in place of a component (among them "has no value yet"), failed queries and axe WCAG 2.2 A and AA violations. Each `Metric` on the record page was compared with a query the harness writes itself (the Metric's SQL as a subquery, its filter as a `WHERE` with the key from the address, run through the data server) and formats the same way.

## Results before the fixes

A row is one brief on one model. Kept, First try, Clean in browser, Row opens record and Figures match are counts. The other columns are means per run. "First try" is an app kept with no refusal. "Refused" is `write_app` calls that came back with problems. Input is tokens neither read from nor written to the cache. Cost is at list prices on the day (per million tokens: Sonnet 5.5 $2 in, $10 out, $0.10 cache read; Opus 5.5 $4, $20, $0.20; Fable 5.2 $8, $40, $0.20; a cache write 1.25 times input).

### Sonnet 5.5

| Brief | Kept | First try | write_app | Refused | Model calls | Input | Cache written | Cache read | Output | Cost | Seconds | Routes | Components | Clean in browser | Row opens record | Figures match |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| orders | 3/3 | 3/3 | 1.0 | 0.0 | 4.0 | 5.9k | 0.0k | 75.3k | 2.3k | $0.042 | 15 | 2.0 | 12.0 | 3/3 | 3/3 | 3/3 |
| customers | 3/3 | 3/3 | 1.0 | 0.0 | 5.3 | 12.8k | 0.0k | 100.4k | 3.3k | $0.069 | 22 | 2.0 | 15.7 | 3/3 | 3/3 | 4/4 |
| catalog | 3/3 | 2/3 | 1.3 | 0.3 | 4.3 | 6.4k | 0.0k | 81.6k | 2.5k | $0.046 | 16 | 2.0 | 12.7 | 3/3 | 3/3 | 9/9 |
| triage | 3/3 | 0/3 | 2.0 | 1.0 | 6.0 | 18.9k | 0.0k | 113.0k | 7.6k | $0.125 | 44 | 2.0 | 16.7 | 3/3 | 3/3 | 0/0 |
| report | 3/3 | 0/3 | 2.0 | 1.0 | 6.3 | 32.4k | 0.0k | 119.3k | 10.8k | $0.185 | 61 | 3.0 | 36.3 | 3/3 | 0/0 | 0/0 |
| vague | 3/3 | 1/3 | 1.7 | 0.7 | 5.0 | 28.9k | 0.0k | 94.2k | 14.2k | $0.209 | 73 | 5.3 | 46.0 | 3/3 | 3/3 | 4/4 |
| **All** | 18/18 | 9/18 | 1.5 | 0.5 | 5.2 | 17.5k | 0.0k | 97.3k | 6.8k | $0.113 | 38 | 2.7 | 23.2 | 18/18 | 15/15 | 20/20 |

### Opus 5.5

| Brief | Kept | First try | write_app | Refused | Model calls | Input | Cache written | Cache read | Output | Cost | Seconds | Routes | Components | Clean in browser | Row opens record | Figures match |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| orders | 3/3 | 1/3 | 1.7 | 0.7 | 5.7 | 19.8k | 6.3k | 100.4k | 6.2k | $0.254 | 44 | 2.0 | 17.3 | 3/3 | 3/3 | 10/10 |
| customers | 3/3 | 1/3 | 1.7 | 0.7 | 6.0 | 22.2k | 0.0k | 113.0k | 6.3k | $0.237 | 46 | 2.0 | 20.3 | 3/3 | 3/3 | 8/8 |
| catalog | 3/3 | 0/3 | 2.0 | 1.0 | 5.3 | 14.5k | 0.0k | 100.4k | 6.0k | $0.197 | 49 | 2.0 | 18.3 | 3/3 | 3/3 | 14/14 |
| triage | 0/3 | 0/3 | 0.0 | 0.0 | 3.7 | 2.4k | 0.0k | 69.0k | 1.0k | $0.044 | 11 | 0.0 | 0.0 | 0/0 | 0/0 | 0/0 |
| report | 3/3 | 0/3 | 2.0 | 1.0 | 7.0 | 52.5k | 0.0k | 131.8k | 18.3k | $0.603 | 136 | 3.0 | 54.0 | 3/3 | 0/0 | 0/0 |
| vague | 3/3 | 1/3 | 1.7 | 0.7 | 5.3 | 62.8k | 0.0k | 100.4k | 33.3k | $0.937 | 231 | 7.7 | 89.7 | 3/3 | 3/3 | 11/11 |
| **All** | 15/18 | 3/18 | 1.5 | 0.7 | 5.5 | 29.0k | 1.0k | 102.5k | 11.8k | $0.379 | 86 | 3.3 | 39.9 | 15/15 | 12/12 | 43/43 |

### Fable 5.2 (one run a brief)

| Brief | Kept | First try | write_app | Refused | Model calls | Input | Cache written | Cache read | Output | Cost | Seconds | Routes | Components | Clean in browser | Row opens record | Figures match |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| orders | 1/1 | 0/1 | 2.0 | 1.0 | 6.0 | 21.6k | 18.8k | 94.2k | 6.2k | $0.628 | 48 | 2.0 | 16.0 | 1/1 | 1/1 | 3/3 |
| customers | 1/1 | 1/1 | 1.0 | 0.0 | 4.0 | 11.8k | 18.8k | 56.5k | 4.0k | $0.454 | 33 | 2.0 | 20.0 | 1/1 | 1/1 | 2/2 |
| catalog | 1/1 | 0/1 | 2.0 | 1.0 | 5.0 | 12.3k | 18.8k | 75.3k | 5.1k | $0.505 | 41 | 2.0 | 17.0 | 1/1 | 1/1 | 3/3 |
| triage | 0/1 | 0/1 | 0.0 | 0.0 | 3.0 | 2.1k | 0.0k | 56.5k | 0.9k | $0.064 | 10 | 0.0 | 0.0 | 0/0 | 0/0 | 0/0 |
| report | 1/1 | 0/1 | 2.0 | 1.0 | 7.0 | 54.6k | 0.0k | 131.8k | 19.5k | $1.243 | 154 | 3.0 | 71.0 | 1/1 | 0/0 | 0/0 |
| vague | 1/1 | 0/1 | 2.0 | 1.0 | 6.0 | 86.8k | 0.0k | 113.0k | 42.5k | $2.415 | 311 | 9.0 | 115.0 | 1/1 | 1/1 | 3/3 |
| **All** | 5/6 | 1/6 | 1.5 | 0.7 | 5.2 | 31.5k | 9.4k | 87.9k | 13.0k | $0.885 | 100 | 3.6 | 47.8 | 5/5 | 4/4 | 11/11 |

One run is not enough to say how Fable compares; it is here to show the path works on it and what a run costs.

Totals: Sonnet $2.03 for 18 runs, Opus $6.82 for 18, Fable $5.31 for 6. The vague brief is the dear one on every model: it got the largest apps (5 to 9 routes, 36 to 115 components), and a model's output is most of a run's cost.

## The problems, grouped

`validateApp` reported 36 problems in the 42 runs. All were one of two kinds.

| Problem | Times | Runs | Sonnet | Opus | Fable | Briefs it came up in |
|---|---|---|---|---|---|---|
| A data component's `height` under 160: "Too small: expected number to be >=160" | 22 | 16 of 42 | 6 of 18 | 7 of 18 | 3 of 6 | catalog 5, vague 5, orders 3, triage 3 |
| `keep: "url"` on an array: "Only a string, number or boolean can be kept in the address." | 14 | 14 of 42 | 3 of 18 | 9 of 18 | 2 of 6 | report 7 of 7, catalog 4, customers 2, vague 1 |

**Height.** A record page shows one record's fields, and the models drew them as a `DataGrid` of one row, sized to fit: 80 or 120 pixels. The catalog's least height is 160. The prompt gave `height` as "integer", with no unit and no range, and the refusal named a number without saying it was pixels or what to do.

**A filter list in the address.** The prompt said to keep a filter list in state and to use `keep: "url"` "for a choice a shared link should carry". Its own example keeps `filters` with `session` and never says why. Asked for a link that carries the filters, every model put the two together and was refused: 7 of 7 report runs, and Opus did it on other briefs too.

Nothing else was reported. No model invented a component, misspelled a route, bound to state it had not declared, put a value into SQL text or wrote a `navigate` with a missing value. No SQL failed in the browser: every table and column existed.

## What the models did that validation does not see

These came from reading the apps and the screenshots, not from a check.

- **Triage: no data, no writes.** The retail source has no tickets. Sonnet (3 of 3) used `returns` as stand-in tickets, made up a priority from the refund amount, drew assign and close as `Form`s, and said each time that the tickets were returns and that nothing is saved. Opus (3 of 3) and Fable (1 of 1) searched for a tickets table, wrote no app, and asked whether to use another source or returns. Both are defensible; they are different products. In one of the three apps a form was filled in and submitted in the browser: it said "Sent." and changed nothing, which is what the model said it would do. In the other two the scripted press left a required field empty and the form refused it, so their submit was not seen.
- **The report's "all regions" had to be worked around.** A filter bound to state always applies, so there is no plain way to say "no region chosen". Sonnet used a text field and a `contains` filter on an empty string. Opus doubled every row with `CROSS JOIN (VALUES (1), (2))` and a computed column that reads "All regions" in one copy, so an `eq` filter could match it. Both give right figures (checked below), and the second scans the data twice. This is the library's gap, not the model's mistake.
- **Two definitions of revenue.** Across the 7 report apps, 5 left out cancelled orders ($7.7M) and 2 counted completed orders only ($7.3M). Each said which in its page or its summary. A brief that needs one definition has to give it.
- **The catalog's "filter by category and brand and search by name" was a `FilterBar` in 7 of 7 apps**: a person builds each filter by hand. No app drew a search box or a category list.
- **One pie chart in 115 charts** (a Sonnet vague run), against rule 12; the rest were 85 bar and 29 line. The same page has an axis whose labels overlap. Nothing checks a chart against the chart standards when an app is written.
- **Models say what they did not check.** Most summaries end with a plain "I haven't seen it run against the data".
- **Record routes no row leads to.** 8 routes with a value in the 5 largest apps (a store or product page) were not drawn, because the harness follows only the first list that opens a record.

## Checked by hand

- Order 4169 in a Sonnet orders app shows an order total of $242.06. `SELECT SUM(line_amount) FROM order_items WHERE order_id = 4169`, run by hand against the data server, gives 242.06 over 3 lines, and the page lists 3 lines.
- All 7 report apps were opened at `/?region=West`, a shared link. Each showed the West figures, and moving to the second page kept `?region=West` in the address. The West figures (1,718 orders, $1.2M, 10,727 units where cancelled orders are left out; 1,629, $1.1M, 10,201 where only completed orders count) match queries written by hand: 1,718 orders, $1,162,676.19 and 10,727 units; 1,629, $1,107,996.94 and 10,201.
- The first version of the harness's own figure check read a DECIMAL as its unscaled integer and reported a mismatch ($242.06 against $24,206). The page was right and the harness was wrong; it now casts to a double, and a unit test covers the query it writes.

## Screenshots

From the runs before the fixes, at 960 pixels wide.

| | |
|---|---|
| ![An orders list](app-generation/orders-list-sonnet.png) Orders, Sonnet 5.5: the list | ![One order](app-generation/orders-record-sonnet.png) The order a row opened; $242.06 is what the database gives |
| ![One customer](app-generation/customers-record-opus.png) Customers, Opus 5.5: one customer, three figures that match | ![A product catalog](app-generation/catalog-fable.png) Catalog, Fable 5.2: filters are a `FilterBar` |
| ![A ticket](app-generation/triage-record-sonnet.png) Triage, Sonnet 5.5: a return standing in for a ticket, with forms that save nothing | ![A sales report](app-generation/report-overview-opus.png) Report, Opus 5.5: region and dates kept in the address |
| ![A retail hub](app-generation/vague-sonnet.png) Vague, Sonnet 5.5: the one pie chart, and an axis whose labels overlap | ![A retail app](app-generation/vague-fable.png) Vague, Fable 5.2: 9 routes, 115 components, $2.41 |

## The fixes made

All in `packages/spec`, each with a test.

1. **`appAgentPrompt` says the two rules.** The `state` line now says only a string, number or boolean can be kept in the address, that a filter list takes `session`, and that choices a link must carry are one string value each, bound as a filter's value. A new line under "Data on a page" says a data component's `height` is in pixels and 160 at the least.
2. **Every number in a catalog prompt states its range** (`shapeText`): `height` reads "integer, 160 to 1200" where it read "integer". This is in the generated prompt for every catalog and every agent, not only apps. It adds about 10 characters a number; the Icon section's size test went from 600 to 620 characters for it.
3. **The two refusals say how to correct them.** "A height is in pixels, from 160 to 1200. Leave it out for the usual height." and "Only a string, number or boolean can be kept in the address. Keep a list with `"session"`, or declare one string value for each choice a link should carry."
4. **`appAgentPrompt` says an app only reads data**: a `Form` hands its values to the host, and the model should say that nothing is saved until the host connects a forms backend. Sonnet already said this unprompted; the line makes it the rule.

## Before and after

The same briefs, run again after the fixes: all six on Sonnet three times, and the four briefs Opus had problems with twice. Fable was not run again, nor Opus on triage and vague: the budget went to the cases that failed most.

| | Runs | Kept | First try | `write_app` refused | Mean cost | Mean seconds | Mean output tokens |
|---|---|---|---|---|---|---|---|
| Sonnet 5.5, six briefs, before | 18 | 18 | 9 | 9 | $0.113 | 38 | 6,778 |
| Sonnet 5.5, six briefs, after | 18 | 18 | 16 | 2 | $0.110 | 36 | 6,279 |
| Opus 5.5, orders, customers, catalog and report, before | 12 | 12 | 2 | 10 | $0.323 | 69 | 9,177 |
| Opus 5.5, the same four, after | 8 | 8 | 8 | 0 | $0.206 | 46 | 5,492 |

Neither of the two problems came back in 26 runs. All 26 apps drew clean, a row opened its record in all 21 with a list, and all 39 figures matched.

One new problem appeared, twice, both on Sonnet: `Unrecognized key: "hidden"` on a `DataGrid`. Hidden columns go inside `columns`; the model put the key on the component. It was fixed in one round each time.

These are small samples: 18 against 18 runs and 12 against 8. The drop in refusals is large enough to read; the cost and time differences on Sonnet are not.

## Fixes recommended, not made

In the order the eval makes the case for them.

1. **A filter that can be switched off.** Let a filter whose bound value is empty or missing be left out when it says so (for example `optional: true`), where today it is either always applied or draws "has no value yet". This removes the row-doubling and the `contains ""` workarounds in every report app. It changes what a filter means, so it needs its own change and tests.
2. **A choice read from the data.** No app could offer "pick a region" from the regions in the table except by a `RowList` of buttons or a table to click. A select whose options are a query (or a note in the prompt naming the pattern to use) would replace three improvised ones.
3. **One record's fields without a table.** Models reach for a one-row `DataGrid`. A sentence in the prompt naming the component for it (`KeyValue` was used 11 times across the apps and reads better), and the same in the example's order page, would stop it.
4. **Name the nearest key in "Unrecognized key".** The refusal for `hidden` should say `columns.hidden`, as a wrong icon name already gets its closest.
5. **Say what to do when the data is not there.** Decide between Sonnet's way (build on the nearest table and say so) and Opus's (ask first), and write it in the prompt. Today it depends on the model.
6. **Check charts when an app is written.** `chartAdvice` exists; `write_app` could return its warnings (a pie, an unsorted bar) beside `validateApp`'s problems.
7. **Give the example app a shared scalar.** The example declares `region` with `keep: "url"` and never uses it. Binding it as a filter's value would show the pattern the report brief needs; it waits on fix 1, since a filter on an empty region draws a notice today.
8. **Report cache reads from the adapter.** `anthropicComplete` adds cache reads and writes into `inputTokens`, so a host cannot cost a turn. The harness had to watch the client's stream to tell them apart.

## What was not run

- Fable 5.2 more than once a brief, or at all after the fixes.
- Opus 5.5 on triage and vague after the fixes.
- Any effort level other than the adapter's default, any other model, and any second message: every run is one turn, so changing an app that exists was not measured.
- Phone width, dark mode, and keyboard-only use of a generated app. axe ran at desktop size in the light theme only.
- Record pages past the first one a list opens (8 routes before the fixes, 3 after), and any figure that is not a `Metric` with plain equality filters. Charts and tables were looked at in screenshots, not compared with the database.
- A form's submit against a forms backend. No such backend was connected, and only one triage form was seen to submit.
- Any source but the retail sample on DuckDB. Teradata was not run.
- Whether the apps are good: the eval measures that they are valid, run, and show right figures. Design was judged only by reading screenshots.

## Running it

```bash
pnpm serve                       # the data server with the retail sample, in another terminal
ANTHROPIC_API_KEY=… pnpm eval:apps
```

With no key, or without `pnpm eval:apps` setting `SURFACES_EVAL_APPS=1`, the live test is skipped, so `pnpm test` and CI never spend anything. The unit tests beside it (prices, counts, the figure query, the report) always run.

| Variable | Default | What it sets |
|---|---|---|
| `SURFACES_EVAL_LABEL` | `run` | The name of this pass. Results go to `docs/evals/app-generation/results/<label>.json` and `.md`; a label run again keeps the runs it has and makes only the missing ones |
| `SURFACES_EVAL_MODELS` | `claude-sonnet-5-5,claude-opus-5-5` | Models, by id |
| `SURFACES_EVAL_BRIEFS` | all six | Brief ids |
| `SURFACES_EVAL_RUNS` | `1` | Runs of each brief on each model |
| `SURFACES_EVAL_BUDGET` | `5` | USD. No new run starts once the label has spent this much; runs under way finish, so a pass can end a few runs over |
| `SURFACES_EVAL_PHASE` | `all` | `generate` or `render` alone |
| `SURFACES_EVAL_CONCURRENCY` | `3` | Runs at once |
| `SURFACES_EVAL_SOURCE` | `retail` | The data server's source the models build on; it must hold the retail tables in its default database (`scripts/teradata-load.mjs` loads them into Teradata) |
| `SURFACES_EVAL_SERVER` | `http://127.0.0.1:5220` | The data server |
| `SURFACES_EVAL_CHROMIUM` | Playwright's own | A Chromium already on the machine |

Kept apps and every screenshot are written to `apps/recipes/.eval/<label>`, which is not committed.
