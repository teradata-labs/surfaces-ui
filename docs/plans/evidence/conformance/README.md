# Evidence: the adapter conformance suite

What was run on 5 December 2026 for `@surfaces-ui/data/conformance`. The guide for people is [docs/adapters.md](../../../adapters.md).

## How to run it again

```bash
pnpm build
docs/plans/evidence/conformance/collect.sh    # every conformance test in the repository; writes results.json and reports.jsonl
node docs/plans/evidence/conformance/run.mjs  # SURFACES_CHROMIUM=/path/to/chromium when Playwright's own is not installed
```

`collect.sh` runs each package's `conformance.test.ts` and gathers the reports. For the Postgres row, give it a database that holds the fixture: `SURFACES_TEST_POSTGRES_CONFORMANCE="host=... port=... dbname=... user=..."`.

`run.mjs` builds `page/` with Vite and opens it in Chromium at 1280 × 800 and 390 × 844, in light and dark. The page runs the suite in the browser, against the in-memory implementations and the browser's own `localStorage`, and prints each report; one adapter on it is broken on purpose, to show what a failure says. The run uses the keyboard only (Tab to each button, Enter to show only what failed, Enter on "Run again", Enter to open a section), runs axe at three points (the WCAG 2.2 A and AA tags and target size, as `axeViolations` in `apps/e2e/tests/helpers.ts`), and writes the screenshots and `report.json`. It exits with an error on any axe violation, console error, sideways scroll, wrong focus order, or a second run whose totals differ. The screenshots were then reduced to 32 colours to keep them small.

## Results per implementation

Each row is one call of the suite, made by that implementation's own test. Skips are named: each is something the adapter does not offer and says so.

| Interface | Implementation | Passed | Failed | Skipped |
|---|---|---|---|---|
| `DataSource` | memoryDataSource | 67 | 0 | 0 |
| `Operations` | memoryOperations | 23 | 0 | 0 |
| `Forms` | memoryForms | 8 | 0 | 0 |
| `StateStorage` | memoryStorage | 6 | 0 | 0 |
| `StateStorage` | browserStorage (jsdom) | 6 | 0 | 0 |
| `SurfaceLibrary` | memorySurfaceLibrary | 8 | 0 | 0 |
| `SurfaceLibrary` | memorySurfaceLibrary over memoryStorage | 8 | 0 | 0 |
| `DataSource` | client-connect, dev server, DuckDB | 67 | 0 | 0 |
| `Forms` | client-connect, dev server, fileForms | 8 | 0 | 0 |
| `Operations` | client-connect, dev server, fileOperations | 23 | 0 | 0 |
| `SurfaceLibrary` | client-connect, dev server, fileSurfaceLibrary | 8 | 0 | 0 |
| `Forms` | fileForms | 8 | 0 | 0 |
| `SurfaceLibrary` | fileSurfaceLibrary | 8 | 0 | 0 |
| `Operations` | fileOperations | 23 | 0 | 0 |
| `DataSource` | dev server, Postgres 16 through DuckDB | 67 | 0 | 0 |
| `DataSource` | datasource-duckdb-wasm | 67 | 0 | 0 |
| `Operations` | own-operations recipe (route and httpOperations) | 23 | 0 | 0 |
| `DataSource` | rest-datasource recipe (restDataSource) | 59 | 0 | 8: `group.count`, `group.sum-avg`, `group.min-max`, `group.count-distinct`, `group.none`, `group.filter-first`, `count.grouped`, `catalog.explain` |
| `DataSource` | own-datasource recipe (httpDataSource) | 65 | 0 | 2: `catalog.explain`, `catalog.test-source` |
| `AgentBackend` | scriptedAgent | 6 | 0 | 0 |
| `AgentBackend` | agent-anthropic (recorded calls) | 6 | 0 | 0 |
| `AgentBackend` | agent-openai (recorded calls) | 6 | 0 | 0 |
| `AgentBackend` | agent-loom (recorded calls) | 6 | 0 | 0 |

In Chromium, on the page: `memoryDataSource` 67 of 67, `memoryOperations` 23, `memoryForms` 8, `memoryStorage` 6, `browserStorage` over the browser's real `localStorage` 6, `memorySurfaceLibrary` over `browserStorage` 8, `scriptedAgent` 6, and the adapter broken on purpose 58 passed and 9 failed, as it should.

"Recorded calls" means a stand-in `fetch` that answers with a reply written in the provider's wire format. No model and no Loom server was reached.

The Postgres row is a local Postgres 16, filled by running `conformanceFixtureSql("postgres")` with `psql`, and read by the dev server's data source through DuckDB's Postgres extension.

## What the suite found in our own code

Seven faults, each fixed, each with a test that fails without the fix.

| Where | What was wrong | Check that found it |
|---|---|---|
| `memoryDataSource` | A date filter sent as a `temporalValue` was compared as text and matched nothing | `filter.date` |
| `memoryDataSource` | A sort on a column the rows lack returned the rows unsorted and said nothing. It now refuses | `sort.missing-column` |
| `memoryDataSource` | `count` answered after its signal was aborted | `abort.count` |
| `fileForms` (dev server) | Submissions made within one millisecond were listed oldest first | `list.newest-first` |
| own-datasource recipe | The recipe's wire format had no way to carry the server's notices, so a filter the server left out was shown as applied. Now `x-notices` | `filter.missing-column` |
| own-datasource recipe | A stream went on handing over rows after its signal was aborted | `abort.during` |
| `loomAgent` | A turn whose signal was already aborted ran to its end: a listener added to a signal that has fired never runs | `abort.before` |

Writing the third trial below also found a gap in the suite itself: the footer's row count was checked only on an unpaged result. `stream.footer` now checks a page too.

## The agent test

Three runs, each a fresh agent (a subagent with none of this session's context). The suite was run only through a script that counted each run and kept its output.

| Trial | What the agent was given | Suite runs to pass | Result |
|---|---|---|---|
| 1 | `docs/adapters.md` and everything it tells an agent to read (the interface, the protos, `memoryDataSource`, the own-backend recipe), the suite's exports, and the made-up API | 1 | 59 passed, 0 failed, 8 skipped on the first run. It ran the suite twice more without changing the adapter, only to see the reasons for the skips |
| 2 | Only `docs/adapters.md`, the made-up API, and type declarations. No source, no other recipe | 1 | 59 passed, 0 failed, 8 skipped on the first run |
| 3 | Only an adapter with six faults put in on purpose, the made-up API, and the suite's output. No documentation at all | 2 | Run 1: 48 passed, 11 failed. One round of fixes. Run 2: 59 passed, 0 failed |

The adapter of trial 1 is the [rest-datasource recipe](../../../recipes/rest-datasource.md), kept as the agent wrote it. The API it is written over, `stockApi.ts`, was written first and has no grouping, no "between" and no "not in"; both agents made BETWEEN from `gte` and `lte` and NOT IN from `ne`, and declared only grouping unsupported.

**What the suite's messages told it.** In trials 1 and 2 nothing failed, so those say nothing about failure messages; they say the guide was enough to get it right before the first run. Trial 3 is the test of the messages. The six faults were: BETWEEN's upper end sent as "less than", the null order of a sort ignored, the offset never sent, the signal not checked between batches, `count` sent without its filters, and the footer counting the rows that match instead of the rows sent. They showed as 11 failing checks. The agent reported the message alone enough for 9 of the 11, and partly enough for 2:

- `sort.several` and `page.with-filter` are compound checks. Their closing sentence pointed at a different kind of fault (the order of the sorts; filter before page) from the real one (null order; a missing offset). The simpler check beside each named the cause.
- It asked for the rows that were missing or not expected to be named, for `page.past-end` and `page.walk` to say that the offset did not arrive, and for `abort.during` to say that a check before the request is not enough.

All of that was changed after the trial: a mismatch now lists "Missing" and "Not expected" keys, the compound checks say to fix a simpler failing check of the group first, and the three messages say what it asked for.

**What the guide did not tell them.** Both writing agents listed what they had to guess, and the lists agreed: what base query a backend with no SQL should accept; how to build the Arrow result; the shape of an error and its codes; what to do with a filter on a column that is not there; what an unspecified sort direction and null order mean; what abort and cancel should do; what a backend with no catalogs returns; and where the check ids are listed. Every guess happened to pass. [docs/adapters.md](../../../adapters.md) now has "The checks, by group" and "What the interface leaves to you" for exactly these.

How this was measured: the counts are the script's counter and each run's kept output, not the agents' own account. The agents' reports of what they read are their own account and were not checked.

## In Chromium

| Size | Scheme | Totals on the page | axe violations (loaded, failed only, a section opened) | Console errors | Sideways scroll |
|---|---|---|---|---|---|
| 1280 × 800 | light | 182 passed, 9 failed, 0 skipped | 0, 0, 0 | 0 | no |
| 1280 × 800 | dark | 182 passed, 9 failed, 0 skipped | 0, 0, 0 | 0 | no |
| 390 × 844 | light | 182 passed, 9 failed, 0 skipped | 0, 0, 0 | 0 | no |
| 390 × 844 | dark | 182 passed, 9 failed, 0 skipped | 0, 0, 0 | 0 | no |

Keyboard: Tab reached "All checks", "Failed", "Skipped" and "Run again" in that order, then each section's heading. Enter on "Failed" left 9 failed checks and no others on the page; Enter on "Run again" ran the whole suite again in the browser with the same totals; Enter on a section's heading opened it. Status is written as a word (passed, FAILED, skipped), never by colour alone. Not checked by hand: a screen reader's reading of the page.

| | Desktop, light | Desktop, dark | Phone, light | Phone, dark |
|---|---|---|---|---|
| The report, with the broken adapter's section open | [png](1-report-desktop-light.png) | [png](1-report-desktop-dark.png) | [png](1-report-phone-light.png) | [png](1-report-phone-dark.png) |
| Only what failed | [png](2-failed-only-desktop-light.png) | [png](2-failed-only-desktop-dark.png) | [png](2-failed-only-phone-light.png) | [png](2-failed-only-phone-dark.png) |
| All checks, a passing section opened by keyboard | [png](3-all-checks-open-desktop-light.png) | not kept | not kept | [png](3-all-checks-open-phone-dark.png) |

![Only what failed, desktop, light](2-failed-only-desktop-light.png)

## What was not run

- **Teradata.** `conformanceFixtureSql("teradata")` is written and has never been executed; no Teradata system was reached. The suite has not been run on Teradata, DataFusion or a database's MCP server.
- **Postgres directly.** It was reached only through DuckDB's Postgres extension, on a local Postgres 16. There is no Postgres engine of our own to run it on.
- **DuckDB-wasm in a real browser.** It ran in Node, as that package's other tests do.
- **A live model or a live Loom.** The three agent adapters ran on recorded calls. `checkAgentBackend` has not been pointed at a real model.
- **A real HTTP server.** Both HTTP recipes run against a function standing in for the network.
- **A real browser other than Chromium**, and a screen reader.
- **`Discovery` and `Pipelines`** have no suite. The brief made them optional and they were not built.
- **Not covered by the checks:** time travel, cursors, buckets, samples, medians and percentiles, derived measures, `listFiles`, cancelling a query that is running (only one that is not), an expired approval (the suite cannot move the server's clock), and an operation over `matching` rows.
- **`nodeTestConformance` under `node --test`** was run once by hand (140 tests: 74 passed, 66 skipped by `only`, with each skip's reason shown). The repository's own test of it uses stand-ins for `node:test`'s functions, so CI does not run it under the real runner.
- **The agent test** was three runs with one model. It is an observation, not a measurement of how often an agent succeeds.
