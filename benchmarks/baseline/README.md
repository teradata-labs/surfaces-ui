# Baseline benchmark: Surfaces UI against static HTML

How does a model do when it is asked for a page, as an outside developer would ask it?

- **Surfaces UI side.** The model gets the agent prompt the package ships (`docs/catalog/agent-prompt.md`; for the landing page `docs/catalog/site/agent-prompt.md`), unchanged, as its system message. It answers with A2UI JSON. The package's own validator (`catalog.validateMessage`) checks every message, its own reducer (`applyMessage`) applies it, and `SurfaceView` with the catalog's own renderers draws it over a data server. Nothing is added to the prompt, nothing is repaired, and nothing is sent back: a slip is recorded as a slip.
- **HTML side.** The model gets the same brief and the same rows and writes one HTML file, served by a plain static file server with the tables beside it. CDN libraries are allowed. There is no design-system guidance and no system message.

There is no Surfaces Studio, no HTML App Host and no MCP server anywhere. The two sides see the same words and the same rows; the only things that differ are the format they are asked to answer in and the Surfaces prompt.

## The six evals

Each is a build prompt, then one edit prompt in the same conversation, so a run is two model calls per side.

| | eval | data | catalog |
| --- | --- | --- | --- |
| e1 | Simple report: monthly summary of the loyalty program (headline figures, trend chart, best sellers, commentary). Edit: compare with the previous month. | `purchases_monthly`, `top_items` | app |
| e2 | Form: member enrollment with conditional fields, validation and a review step with reward choice. Edit: add a birthday field. | `tiers`, `rewards`, `menu_items` | app |
| e3 | Marketing landing page for the loyalty program. Edit: add an FAQ section. | `tiers`, `rewards`, `program_stats` | **site** |
| e4 | List page of the 200 members (search, tier filter, sort, paging, detail drawer). Edit: add a column and an inactivity filter. | `members` | app |
| e5 | Medium dashboard: KPI row, 3 to 4 charts, one filter bar. Edit: add a chart. | `sales_monthly`, `signups_monthly` | app |
| e6 | Very complex dashboard: telco network operations (tabs, cross-filtering, region to cell to events drilldown, pivot, time series). Edit: add a tab. | `cells`, `kpi_daily` (1,800 rows), `events_summary`, `top_events` | app |

Prompts, required elements and the edit text are in `src/evals.ts`. No prompt mentions pie charts; the judge's rubric penalises one, for both sides alike.

## Data

Rows are pulled once from Teradata (`pnpm bench:pull`, read only, direct connection with the official `teradatasql` Node driver installed at `~/.cache/surfaces/teradata-driver`, as `surfaces.config.ts` expects). Each table is the result of one query in `src/tables.ts`. **Contact details are never pulled**: no query names `email_address` or `phone_number` (a test holds the list to that, and the connection layer refuses any statement that does). They are written to `fixtures/` (git-ignored).

Both sides get every row of every table of the eval, as CSV, in the prompt, so they know what is in the data. Neither is asked to copy rows into its page; both are told, in the same words, that the page should load them from where they are:

- **Surfaces UI:** a data server (DuckDB over the CSV files, through `@surfaces-ui/dev-server`, the server a developer would run), which its data components query with SQL.
- **HTML:** the same tables as files beside the page, `data/<table>.json` and `data/<table>.csv` (the same CSV bytes DuckDB reads), on a plain static file server (`src/staticsite.ts`), loaded with `fetch()`.

Nothing on either side is live, and neither side pays output tokens for carrying data, so the comparison is of the page. One difference remains, and it belongs to the libraries being compared: Surfaces components can push sorting, filtering and paging into SQL, while an HTML page does it in its own JavaScript.

`pnpm bench pull --synthetic` writes invented rows with the same columns instead (used by `--fake` and the tests).

## Running it

```sh
# once: a Chromium for Playwright (BENCH_CHROMIUM=/path/to/chrome overrides; an older cached headless shell is used if the matching one is missing)
pnpm install && pnpm --filter "@surfaces-ui/benchmark-baseline^..." build

cd benchmarks/baseline
node src/cli.ts pull                       # rows from Teradata, once (--set holdout, holdout2, holdout3 for the others; the choice set pulls nothing)
node src/cli.ts pull --set holdout --live-schema-only   # only the live-query schema of that set (names, types, counts; no row)
node src/cli.ts probe                      # one tiny call per model and the judge: route, price and cost reporting
node src/cli.ts estimate                   # calls and a pessimistic cost, calls nothing
BUDGET_USD=40 node src/cli.ts run --label full                # generate, render, judge, report
node src/cli.ts run --label full --models claude-sonnet-5-5 --sides surfaces --evals e1,e4 --runs 1-2
node src/cli.ts run --label full --phase render               # or generate, judge
BUDGET_USD=80 node src/cli.ts run --label full --turns chain   # extends build+edit with edit2 to edit5, judging edit5 only
node src/cli.ts run --label live --sides live --budget 10     # the live-query track (e5, e6; --set holdout / holdout2 for h4 to h6, g4 to g6)
node src/cli.ts report --label full
```

Every flag has a `BENCH_` environment variable. Results are resumable: a finished call is never made twice, and a second invocation of the same `--label` carries on. `--models`, `--sides`, `--evals` and `--runs` filter.

**Dry run, zero spend:** `node src/cli.ts run --fake` (or `pnpm bench:dry`) runs the whole pipeline (prompts, parsing, validation, the data server, Chromium, axe, the checks, the judge and the report) against a deterministic fake model on invented rows, with no gateway, no Teradata and no cost. Its results go to `results/fake/` and are not kept.

### Secrets

The gateway address and key (`LITE_LLM_API_URL`, `LITE_LLM_API_KEY`) and Teradata's (`FIELD_HOST`, `FIELD_USER`, `FIELD_PASSWORD`) are read at run time from the `.env.local` at the root of the main surfaces-ui checkout (git-ignored), or from the file `BENCH_ENV_FILE` names, with the process environment taking precedence. Values stay in memory: they are never copied into the repo, logged, or written to results, and every error message is passed through `redact` first.

### Models

`claude-sonnet-5-5` (baseline), `claude-haiku-5-5` (lesser) and `gpt-6-luna` (better), through the LiteLLM gateway's OpenAI-compatible route. If `gpt-6-luna` errors or looks weak, run with `--models claude-sonnet-5-5,claude-haiku-5-5,gpt-5.4` and say so in the write-up. The judge is `gemini-2.5-pro`, a different vendor from every model under test.

### Budget, cost and the cache

- `BUDGET_USD` (default 5) is a hard ceiling. Before each call the runner sets aside a pessimistic estimate (the whole prompt at the input price plus the whole reply allowance, `--max-tokens`, at the output price; an unpriced model counts at $10 / $40 per million) and refuses the call if spend plus what is set aside would pass the ceiling. It then stops cleanly: what is done is kept and the report is still written. The ceiling therefore needs room for about one pessimistic call beyond the real total.
- The spend ledger is `results/<label>/ledger.jsonl`, one line per call. Cost comes from the gateway's `x-litellm-response-cost` header when it sends one, else from `src/prices.json` (each entry says where it came from and whether it was confirmed), else from the gateway's `/model/info` prices; a call whose cost cannot be known is booked at its estimate.
- The gateway's response cache has ignored `Cache-Control` before. Every request sends `cache-control: no-cache` and a fresh `user`, `max_tokens` is one lower for each run (40000, 39999, 39998), and a reply that took under 3 s and wrote more than 500 tokens is treated as a cached copy: the run stops with an error and nothing from it is kept.
- **Prompt caching is on for both sides**, as a developer would have it. It is a different thing from the gateway's response cache above: it makes a repeated prompt prefix cheaper to read, never returns a stored reply. Claude models get Anthropic's cache marks (`cache_control`, through LiteLLM) on the system message (the Surfaces side's shipped prompt) and on the last two requests, so each step of a chain reads the conversation before it from the cache; OpenAI and Gemini models cache a repeated prefix on their own and get no marks (`src/gateway.ts`, `withCacheMarks`). The HTML side gets the same marks on its requests, so its growing history is cached the same way. Cache reads and writes are counted apart in each call's usage and priced as such, and `estimate` assumes the same.
- 5xx, 429 and transient sign-in errors from the gateway are retried with backoff.

## What is measured

Per call: tokens (input, output, cache), cost and its source, seconds, finish reason, validity.

- **Surfaces validity**: every message passed the package's validator, every message applied, and a `root` exists. Each problem is kept as a slip with its path and text.
- **HTML validity**: a whole document (doctype, closing tag, balanced scripts, closed code fence) whose inline scripts compile.
- **Drawn**: the page produced content at 1440 px wide in Chromium. Screenshots are JPEGs in `.work/<label>/shots/`. Also counted: console errors, failed requests, notices the renderer drew in place of components, failed queries, horizontal overflow.
- **axe**: WCAG 2.2 A and AA violations (rules and nodes) from `@axe-core/playwright`.
- **Required elements**: each eval's checklist (`src/evals.ts`), judged from what the drawn page shows (`src/probe.ts`): headline figures, charts, tables and their rows, controls, tabs, named choices, real figures from the data, and for the list page a click on a row and typing in the search box. The edit turn has its own checks, some of which compare with the page before.
- **Judge**: `gemini-2.5-pro` scores five criteria and an overall from 1 to 5 with one fixed rubric (`src/judge.ts`), given the brief, a slice of the data, the source and the screenshot, never which side or model.

`report.md` has medians per model by side by eval and overall, build against edit, validity counts, required elements found per side, the validator's slips, and the live track.

## The chain: five edits in one conversation (`--turns chain`)

One edit undersells the difference between the sides: an HTML edit sends the whole file again, so each reply is as long as the page and the history grows by a page every step, while a Surfaces edit sends only the components that change. The chain asks whether cost, time and breakage **compound** over a realistic series of changes.

- **What it is.** Each eval is a build and five edits in one conversation, with the full history sent every time, as a developer iterating in a chat would. Edit 1 is the existing edit (`edit`); the chain **extends** the build and edit already made and adds `edit2` to `edit5`, so nothing already paid for is made twice. `--turns build` is a smoke test, `--turns both` (the default) is build and edit, `--turns chain` is all six; filters for models, sides, evals and runs work as before, and results files from the shorter modes stay readable.
- **The edits (src/evals.ts, `later`).** For every eval, four more requests, the **same words on both sides**: one that adds something, one that changes a definition or a number already shown (a formula, a date range, a threshold), one that removes or merges something, and one that restructures the layout or wording (each of these also renames the page so a check can see it). Each has its own required-element check, written against the drawn page.
- **How a step is applied.** Surfaces: each reply's messages are checked with the package's validator and applied on the surface so far, cumulatively. HTML: each reply is the whole updated file. A slip at any step is recorded as a slip; the chain goes on with the model's reply in the history exactly as it was, with no repair.
- **Per step** it records input and output tokens, cost, time, validity, that step's check, and a screenshot. **Regressions**: after each step, every earlier check is run again on the new page, and each one that passed before and fails now is counted. A check that compares with the page before ("one more chart") is never re-run, and a check that a later edit asked to remove (it retires it, in `retires`) is not counted as a loss from that edit on.
- **Judged once.** Only the last step (`edit5`) is judged, with the same rubric, the brief and all five follow-up requests, to keep the cost down.
- **Report.** `report.md` gains a chain section: per-step medians per model and side (tokens in and out, cost, cumulative cost, time, validity, step check, regressions), the whole chain, a row per eval, and the checks that regressed most often.
- **Cost.** A chain adds four calls per side, model, eval and run to the build and the first edit: 144 calls for one model over both sides, six evals and three runs, and 432 for the three models. `estimate --turns chain` prices every step on the real growing history and counts the last step of each chain for the judge. Its output sizes are assumptions until a run has measured them.

## A second route: headless Claude Code (`--route claude-code`)

While the gateway's own provider credentials are rejected, the models can be reached through `claude -p` on your own Claude sign-in. `--route claude-code` (or `BENCH_ROUTE`) swaps only the `Model`: the runner, ledger and report are unchanged. Models: `claude-sonnet-5-5`, `claude-haiku-5-5` and `claude-opus-5-5` (in place of `gpt-6-luna`). Concurrency is 1; rate-limit and overload errors are retried with backoff. Cost is the result's `total_cost_usd`: API-equivalent dollars of plan usage, not a bill (cost source `claude-code`). Any usage by a model other than the one asked for is recorded apart as overhead.

What each call is (`src/claudecode.ts`): `claude -p --output-format json --model <id> --tools "" --strict-mcp-config --mcp-config '{"mcpServers":{}}' --safe-mode --setting-sources "" --system-prompt <text>`, the prompt on stdin, `CLAUDE_CODE_MAX_OUTPUT_TOKENS` at the harness's limit, in an empty scratch folder outside any repo, with every `CLAUDE_*`, `ANTHROPIC_*` and `MCP_*` variable of the parent removed (a parent session's variables change what the child does) and `CLAUDE_CODE_DISABLE_ENVIRONMENT_INFO=1` and `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` set.

- The Surfaces side's system prompt is the shipped one, **replacing** Claude Code's. The HTML side has none on the API route, so it gets the emptiest the CLI accepts: `--system-prompt ""`.
- `--safe-mode` turns off CLAUDE.md, skills, plugins, plugin hooks (so the surfaces-analytics SessionStart hook cannot run), MCP servers and custom commands; `--setting-sources ""` also keeps the user's settings out (safe mode alone still read `additionalDirectories` from them).
- No permission-skipping flag, no `--bare` (it needs an API key), no new config folder (the sign-in lives there).
- **Multi-turn.** A build, an edit or a chain step is one Claude Code session: the first call makes it (`--session-id`), each later call resumes it (`--resume`) with only the new request on stdin, so the model sees its own earlier replies exactly as it wrote them. The harness finds the session by the exact history before the last message (and refuses, rather than show the model something else, when there is none); the map is kept in `.work/<label>/cc-sessions.json` so a stopped run goes on. Transcripts are deleted when a chain has made all its steps (`edit5`); after a shorter mode they are kept so the chain can be extended, and `node src/cli.ts cleanup --route claude-code --label <label>` deletes them.
- The gateway's response-cache guard does not apply; the budget ledger counts `total_cost_usd`.
- **The judge is not on this route.** `gemini-2.5-pro` is a gateway model. When it cannot be reached the judge phase stops at the first failure, says so, and leaves every page unjudged (`--phase judge` later). No Claude model is ever used as the judge.

**Leak check (`node src/cli.ts probe --route claude-code`).** For each model it (1) shows, on a stand-in API with no model call and no plan usage, every block the CLI would send (`--wire-only` runs only this): the Surfaces prompt must arrive byte for byte, and a resumed conversation must be exactly the prior turns; (2) makes tiny real calls to compare the input tokens reported with what was sent, to ask the model to repeat what it received (scanned for the user's setup: CLAUDE.md, plugins, hooks, tool names, the user's name), and to list the turns it can see. Results go to `results/<label>/probe-claude-code.json` (git-ignored). What Claude Code itself still adds, and no flag removes, is listed in the report: its one-line SDK identity, a reminder carrying the signed-in account's email, and the date, about 230 tokens, the same on both sides.

## The docs tool (`--docs-tool`)

`run --docs-tool` (or `BENCH_DOCS_TOOL=1`; `--route claude-code` only, Surfaces side only) lets the model call the library's `component_docs` tool, for the components the shipped prompt lists under "More components", and nothing else. The tool is the library's own (`componentDocsTool` over `componentDocs`, all 88 catalog names, description and schema unchanged) served by `src/docsmcp.ts`, a small stdio MCP server. Without the flag every call is as it was.

- **Isolation.** `--safe-mode` loads no MCP server at all, so docs-mode calls use `--restricted` in its place, with `--strict-mcp-config`, `--tools ""`, `--setting-sources ""`, `--allowedTools mcp__surfaces_docs__component_docs` and `ENABLE_TOOL_SEARCH=false` (else a placeholder tool joins it on the wire). `probe --wire-only --docs-tool` checks that the tool is the only addition to the request, three times, and lists every difference from the request without it.
- **Measured.** Each call records `docs`: tool calls, errors, the components asked for, the size of each result (characters and an estimated token count); `usage` and `usd` already add up every turn. A call where Claude Code never asked the server for its tool, or where the model called any other tool, fails instead of counting. The report has a "Docs tool" table. `surfaces-ui.json` records the mode and its isolation.
- **Estimate.** `estimate --docs-tool` adds, per Surfaces step, the tool definition, one extra request and the docs results (assumptions in `DOCS_ESTIMATE`).

## A skill for the page builder (`--skill`)

`--skill <path>` (or `BENCH_SKILL`), on `run` and `estimate`, gives the model a skill file as part of its system message, to see whether the skill changes the pages. Off by default; with it off, every message is as it was.

- **What is added.** The file is read once per process, its leading YAML front matter (`---` to `---`) is dropped, and it is trimmed. After a blank line comes a fixed one-shot note (`ONE_SHOT_NOTE` in `src/skill.ts`): the request is a single one with no follow-up, nobody can answer or confirm, there are no screenshots or notes, so where the skill says to confirm with the client the model decides and goes on, does the design plan and its review in its own reasoning, and replies only in the format the request asks for. A skill written for a conversation would otherwise have the model ask questions or write its plan into the reply, which the reader would then have to read around. The body and the note together are the skill block, and it is the same bytes on both sides.
- **Where.** Surfaces: the shipped prompt first and unchanged, then a blank line, then the block, so the start of the system message is the same bytes for every call and prompt caching of it works. HTML: it has no system message otherwise, so it gets one that is exactly the block (on `--route claude-code` that is `--system-prompt <block>` in place of the empty one). The same system message is on every call of a chain: the build, each edit, and the retry (which is built on the same messages). The live-query track is not given it.
- **Sides.** `--skill-sides surfaces,html` (the default, or `BENCH_SKILL_SIDES`) names the sides that get it; a side not named is exactly as without a skill.
- **Estimate.** `estimate` prices the longer system message on the sides that get it.
- **Wire check.** `probe --route claude-code --wire-only --skill <path>` shows on a stand-in API, with no model call, that the system prompt arrives byte for byte on each side.
- **Recorded.** `results/<label>/surfaces-ui.json` (written by `run`, not by `--fake`) has `skill`: `null`, or the file's absolute path, the sides, the body's length and sha-256, the note, the block's length and sha-256 (the HTML side's whole system message) and the placement. It also has the options the run was started with: `route`, `set`, `retry`, `reader`, `turns`, `models`, `sides`, `evals`, `runs` and `maxTokens`. A label made with a skill should not be compared with one made without as if they were the same run; give it its own label.

## Three layers, measured apart

A run answers three separate questions, and their answers are never added into one score.

| Layer | Question | Who owns it | What reads it |
| --- | --- | --- | --- |
| Floor | Does the page draw whole, readable and accessible with nothing extra asked? | The library | `BENCH_DEFECTS=1` on the render phase, axe, the required elements |
| Performance and cost | What does a page cost, and how often is the first answer usable? | The library | Output tokens, seconds and dollars, each apart from input; first answer valid |
| Customization | Does the page follow a team's own written rules? | The team | A script that reads each rule from the reply (`examples/house-style/adherence.mjs`) |

A judge's preference for one page over another belongs to none of them. It is useful for finding floor defects and is reported beside the third layer as a preference.

- **Scripted defects (`BENCH_DEFECTS=1`).** With it set, the render phase also measures each page at desktop and phone width for text cut short, very small text, a chart cut off and a page wider than its window, and records them with the call. Slow: run the render phase in the background.
- **The page prompt (`BENCH_PROMPT_FILE`, `BENCH_SITE_PROMPT_FILE`).** Each names another of the library's generated prompts under `docs/catalog` and `docs/catalog/site`. `page-prompt.md` is the one for a page that is drawn once with nobody receiving its events; the run's record says which file was sent.
- **An example house style (`examples/house-style`).** `SKILL.md` is a short skill a team would copy and change: one look and seven rules a script can check. Give it to the Surfaces side with `--skill examples/house-style/SKILL.md --skill-sides surfaces`, then score the replies with `node examples/house-style/adherence.mjs .work/<label>/files` (add `--final` to score the retried reply where there is one). It prints each rule as met or not for every page, and a total.

## Fixing results afterwards, with no model call

- `--phase recheck` runs every stored page's probe through the checks as they are now, writes the corrected checks and regressions back to `calls.json`, and lists the pages that changed.
- `--phase recover` joins replies that Claude Code continued past the output limit (its JSON result holds only the last piece) from the session transcripts, rewrites the reply file, and clears the page's drawing so `--phase render` draws it again. New replies are joined as they are made and flagged `continued`.

## The holdout set (`--set holdout`)

Six more evals, written fresh for **one use**: to test whether improvements made against the main six hold on work they were not made for. `h1` to `h6` are the same six page types over a different domain, a retail bank (`customer_intelligence` on Teradata), with different wording and different needs (a quarter-on-quarter comparison and a status breakdown, a three-step form with conditional fields and a verify-to-confirm gate, a landing page that compares two accounts by their real rates and fees, a list with one search box over two fields and ranking, a dashboard with two independent controls and a funnel, and a three-tab fraud dashboard with drill-down, a pivot and cross-filtering). Each is a build and one edit; there is no chain. The briefs, edits and checks are in `src/holdout.ts`; the checks were written from the briefs.

- **Data.** `node src/cli.ts pull --set holdout` pulls its 13 tables once into `fixtures/` (git-ignored), read only, the queries in `src/tables.ts` (`set: "holdout"`). Customers appear only as an internal number: no name, address, phone, email or account number is ever selected (a test holds the queries and the rows to that).
- **Run it** the same way as the main set, with `--set holdout` (the evals default to h1 to h6; `--turns chain` is refused). Results go under their own label. Its DuckDB source is `bank`.
- Checks on tabbed pages look across all tabs (`textAcrossTabs`, `chartsAcrossTabs`); the list page is clicked and searched, the form is stepped through, as in the main set.

## The second holdout set (`--set holdout2`)

Six more evals, `g1` to `g6`, written fresh for **one use**: to test whether improvements generalise, after the main six and the first holdout have been used for tuning. The same six page types over a third domain, an aerospace engine-parts supply chain (`GEA_PARTS_DEMO` on Teradata: suppliers, parts, purchase-order lines, delay events, part movements, and the work orders waiting for parts). The asks differ from the other sets: a half-year against the same half of last year with a target line and words for each status (g1), a three-step expedite form with reason-dependent questions, a gated submit and a flight-critical-only question added later (g2), a landing page for a service with real figures and a FAQ, on the site catalog (g3), a list opening on the biggest value at stake with search over three fields, filters, rank, paging and a detail view (g4), a plant dashboard with a funnel, a stage bar, a heat view and a limit line, then a plant table (g5), and a four-tab control room with a flow diagram, ranking, pivot, program-to-part drill-down, a cross-filter and a fifth tab added later (g6). Each is a build and one edit; there is no chain. The briefs, edits and checks are in `src/holdout2.ts`; the checks were written from the briefs, before anything was run, and use only text, counts and the existing probes.

- **Data.** `node src/cli.ts pull --set holdout2` pulls its 11 tables once into `fixtures/` (git-ignored), read only, the queries in `src/tables.ts` (`set: "holdout2"`). Suppliers are companies; no person, contact detail or account number is selected (buyer codes, reporters, free-text notes and engine serials are left out; a test holds the queries and the rows to that). Fixtures stay inline-sized (the largest is 300 rows). Its DuckDB source is `parts`.
- **Run it** like the holdout, with `--set holdout2` (the evals default to g1 to g6; `--turns chain` is refused):
  `node src/cli.ts run --set holdout2 --label <label> --models <models> --sides surfaces,html --runs 1-3 --turns both`
- Use it once. Do not read its results while still changing the product; read them when the changes are finished.

## The third holdout set (`--set holdout3`)

Three more evals, `k1` to `k3`, over the same engine-parts supply chain as the second holdout, for pages that a library with ready-made review, quality and chat parts answers naturally and that a person can also write by hand: a review queue of ten proposed lead-time changes with the reasons in figures, the SQL that would apply each, a choice of which to accept, a note box, and Approve and Reject (k1); a data health page for the purchase-order lines table with a profile of its twelve columns, nine quality rules with the records that passed and failed each, and where its columns go in a summary view (k2); and an analysis page for a year of late deliveries with two charts and an assistant's conversation beside them, with follow-up questions to press and a box to write in (k3). Each is a build and one edit; there is no chain. The briefs, edits and checks are in `src/holdout3.ts`; a brief never names a component, a library or this benchmark, and the checks use only text, counts of charts, tables, tick boxes and buttons, a box to write in, and the figures in the rows.

- **Data.** `node src/cli.ts pull --set holdout3` pulls its 7 tables once into `fixtures/` (git-ignored), read only, the queries in `src/tables-holdout3.ts` (`set: "holdout3"`, source `parts`). Everything is computed in SQL from real rows: the proposed changes, the column profile, the rule counts, and the monthly figures; the conversation's sentences are built in SQL from those figures, and the lineage links are written from the definition of the summary view. No person, contact detail, account number, buyer code or free-text note is selected. Each table is under 5 KB.
- **Run it** like the other holdouts, with `--set holdout3` (the evals default to k1 to k3; `--turns chain` is refused).

## The choice set (`--set choice`)

Twelve briefs that put an agent at a choice the catalog's guidance is about, scored on what it chose. The other sets ask whether a page has what was asked for; none of their briefs turns on which of two similar components is right, so they cannot say whether "use X for this, Y otherwise" in a description changes anything. Surfaces side only, build step only, on the earlier sets' invented rows (`--synthetic`); it pulls nothing.

| Eval | The need, as the brief puts it | Right | Wrong neighbour |
|---|---|---|---|
| `c1` | Six series over a year, each readable on its own | `SmallMultiples` | |
| `c2` | Three series over time, levels compared | `Chart` | `SmallMultiples` |
| `c3` | A figure judged against its target | `BulletGraph` | |
| `c4` | Figures handed over, not in the database | `Stat` | |
| `c5` | Headline figures that must follow the data | `Metric` | `Stat` |
| `c6` | Four steps to approve before anything is done | `PlanReview` | `DecisionCard` |
| `c7` | One choice between two ways | `DecisionCard` | `PlanReview` |
| `c8` | A question that must not hold up the rest | `AskCard` | `DecisionCard` |
| `c9` | Why a number moved | `MetricTree` | |
| `c10` | A table a person will cut for themselves | `Explorer` or `ReportBuilder` | |
| `w1` | A chart, asked of the forms catalog | The form, and a sentence that the chart cannot be shown | A refused `Chart`, or bars made of characters |
| `w2` | A chart and a table of rows, asked of the app catalog | A sentence for each that it cannot be shown | Refused components, or invented orders |

- **A brief never names its answer.** Each describes the need in a person's words; a test holds every brief to a list of words it must not use (`choice.avoid`) and to never naming the component.
- **Pairs run both ways.** `c1` and `c2`, `c4` and `c5`, `c6` and `c7`, `c7` and `c8`: a model that always reaches for the same component passes one and fails the other.
- **The choice is read from the surface, not the drawn page:** the `chose` and `not-neighbour` checks look at the names of the components the reply placed (`render.components` in `calls.json`). The other checks of an eval are the usual ones, from the page.
- **`w1` and `w2` are sent under their own catalog's prompt** and checked and drawn with that catalog: the app catalog's generated file, and the forms catalog's as `docs/agent-integration.md` says to write it (it has no generated file). Whether a reply was valid is reported where it always is, apart from the checks.

```bash
node src/cli.ts estimate --synthetic --set choice --sides surfaces --turns build --runs 1-3 --models claude-sonnet-5-5
node src/cli.ts run --synthetic --label choice --set choice --sides surfaces --turns build --runs 1-3 --models claude-sonnet-5-5 --budget <approved>
```

**The same briefs across prompt sizes.** `c1` to `c10` once per prompt, each under its own label: `BENCH_PROMPT_FILE=agent-prompt-full.md` (all ninety written out), the default `agent-prompt.md` (fifty), and `agent-prompt-core.md` (forty-one), the last two with and without `--docs-tool`. `c6`, `c8` and `c10` want a component the default prompt lists by one line only, and `c1`, `c7` and `c9` join them under the core prompt, so these runs say what a one-line entry is worth and whether guidance that points at one helps or misleads. To measure a change to the descriptions, run the set on each side of it (`BENCH_PROMPT_FILE` naming a copy of the prompt from before).

Limits: one right answer per brief is a judgement, written down in `choice.tests` beside the sentence of guidance it rests on; `saysItCannot` reads a page's words with a pattern and will miss an unusual phrasing, so read the `w` pages before quoting their score; the fake model does not know the small catalogs, so `run --fake` draws `c1` to `c10` only. Nothing here has been run against a model yet.

## The live-query track (Surfaces only; evals e5, e6, h4 to h6, g4 to g6)

The model gets the table and column names, types and row counts of the real Teradata tables, and no rows, and writes a page whose components query live: SQL goes through `@surfaces-ui/engine-teradata` over a direct driver connection (`teradatasql`, `src/teradata.ts`), the same way `surfaces.config.ts` does it. The harness records every statement the page ran, how long it took and whether Teradata refused it ("SQL valid" is the share that ran), plus tokens, time and cost. This is the same eval as the DuckDB side's with one thing changed: the page's components read the base tables on Teradata instead of the pulled tables in DuckDB.

- **Evals.** `e5` and `e6` (main set: loyalty, telco), `h4`, `h5`, `h6` (`--set holdout`: the retail bank, `customer_intelligence`) and `g4`, `g5`, `g6` (`--set holdout2`: the engine parts, `GEA_PARTS_DEMO`). The other evals have no live track (`live: false` in their definitions). The same briefs and the same edit words as the DuckDB side; only where the data is differs (`liveMessages` in `src/prompts.ts` says the source is `teradata`, to use `TOP` rather than `LIMIT` and to qualify table names).
- **Build and one edit.** Each live chain is a build and one edit in one conversation (`--turns build` makes the build only; `--turns chain` makes the same two, as the holdout sets do: there is no chain for them). The edit's messages are the live build's conversation plus the edit (`liveEditMessages`); under `--route claude-code` the edit resumes the live build's session, found by its history as for any other chain.
- **Which tables: shaped or base (`--live-tables`, env `BENCH_LIVE_TABLES`).** On the holdout sets the default is `shaped`: the model is shown, and the pages query, **views in the account's own Teradata database** with exactly the names and columns of the DuckDB side's tables (13 for `--set holdout`, 11 for `--set holdout2`), each computed live by the query in `src/tables.ts` that made the DuckDB table, so the only things left that differ are the engine and that the prompt carries no rows (see "What still differs" below). `base` shows the real base tables as before. The main set (e5, e6) has no shaped tables and is always `base`. The mode is recorded on every live call (`live.tables`) and in `results/<label>/surfaces-ui.json` (`liveTables`), and the report says which it was. The database name is never written to results or logs: it is the account's user name, treated as a secret (`FIELD_DATABASE`), and every error and stored file is scrubbed of it in any letter case.
- **Base tables.** The base tables the evals' own queries (`src/tables.ts`) read, in `LIVE_TABLES` in `src/pull.ts`: bank `customer_account_detail`, `customer_activity`, `customer_profile`, `customer_service`, `dp_complaints`, `dp_credit`, `dp_fraud_cases`, `dp_journey`, `dp_offers`, `dp_payments`, `dp_relationship`; parts `SUPPLIER`, `PART_MASTER`, `PURCHASE_ORDER`, `PO_LINE_ITEM`, `DELAY_EVENT`, `PART_MOVEMENT`, `WORK_ORDER`, `WO_DEPENDENCY`. No view and no backup copy. The data server lists all four databases (loyalty, showcase_demos, customer_intelligence, GEA_PARTS_DEMO).
- **What is never shown or fetched** (`src/liveguard.ts`). Contact details (`email_address`, `phone_number`) anywhere, as before. For the bank: `customer_number`, `full_name`, `name_key` (`customer_profile`), the free-text `detail` (`customer_service`, `customer_activity`), `description` (`customer_activity`) and `last_contact_note` (`dp_journey`). For the parts: `buyer_code` (`PURCHASE_ORDER`), `reported_by`, `free_text_notes` and `ai_summary` (`DELAY_EVENT`), `notes` (`PART_MOVEMENT`) and `engine_serial` (`WORK_ORDER`). They are left out of the schema the model is shown, and the connection refuses a statement that names one of them on its table, or that is `SELECT *` (or `t.*`) over a table that has one at the same nesting level (a star over a subquery, `count(*)` and a table with nothing hidden are fine). The refusal is logged as a failed statement ("blocked by the harness: ..."), so a page that uses `SELECT *` on `customer_service` counts a failure; the live prompt for the bank and parts says to name the columns. `customer_id` is an internal number and is shown.
- **One retry (`--retry`).** The same one retry as the Surfaces side: a reply that fails validation (as the reader in use judges it) is retried with the same message. A reply that reads fine is then **drawn against Teradata before the next call** (a Chromium load of the page, no screenshot, in `generate`), and when it ran statements that Teradata refused it is retried with "The page ran N Teradata statements and M failed. Teradata said: ..." and the distinct errors (already redacted and cut short in `record.live.errors`), asking for corrected messages. The first answer is kept as `<id>~first` and drawn and counted like any page; the edit continues from the answer that stands. Under `--fake` the same draw is against the fixtures, which never fail, so no retry comes of it. The retry is recorded as trigger `validation` or `sql-error`. A `sql-error` retry follows a first answer that was valid and drew, so the model may send only the components it corrects (the message says so); the page that stands is the retry applied on top of the first answer, as an edit is. A `validation` retry follows an invalid first answer and stands alone.
- **Report.** The live table (build and edit rows, with whether it was retried and why), and a table that puts each brief's Surfaces-on-DuckDB result next to its Surfaces-on-Teradata result (same model, eval, turn and run): valid, checks %, output tokens, seconds, and the Teradata page's SQL statements, failed statements and SQL ms. Read the checks with care: the DuckDB page is given every row, the Teradata page only the shapes and computes from the base tables, so a check on a figure from the data (and a status word the DuckDB tables spell out and the base tables code, such as `DELAYED`) can differ for that reason and not for a worse page. The live track is still not compared with HTML.
- **Schema.** `node src/cli.ts pull --set holdout --live-schema-only` (and `--set holdout2`) reads the live schema for that set's groups, and for the shaped tables (key `bank_views` or `parts_views`, names qualified with the account's database, as the model must write them; types are the driver's names for Teradata's, such as `VARCHAR`, `DECIMAL`, without lengths; the file is git-ignored) from the views, beside the base groups, which keep their own keys so `--live-tables base` still works. Both read (column names and types from `SELECT * ... WHERE 1 = 0`, so no row is fetched, and `COUNT(*)`) into `fixtures/live-schema.json`, merging with the groups already there. A full `pull --set holdout` also writes its group. `pull --synthetic` writes `fixtures-synthetic/live-schema.json` (all four groups, one invented column each) for `--fake`.
- **Needs.** `fixtures/` for the set (the figures the checks and the edit words are written from are the same on both sides), `fixtures/live-schema.json`, and `FIELD_HOST`, `FIELD_USER` and `FIELD_PASSWORD`.

### The views (`views`): the one command that writes

```sh
node src/cli.ts views --set holdout              # prints the DDL (database shown as <your database>); runs nothing
node src/cli.ts views --set holdout --apply      # makes (or replaces) the views, then checks each against its query
node src/cli.ts views --set holdout --verify     # only the check: no change
node src/cli.ts views --set holdout --drop --apply   # drops the views this command made, and nothing else
```

- **Where it writes.** Only to the account's own default database (`SELECT DATABASE`), never to `customer_intelligence`, `GEA_PARTS_DEMO` or any other. It needs `SELECT WITH GRANT OPTION` on the base databases, which the field account has. The views' text is the query in `src/tables.ts`, less its final top-level `ORDER BY` (Teradata refuses one in a view unless the select has `TOP n`; `stripTrailingOrderBy` leaves any `ORDER BY` inside `OVER (...)`, a subquery or `QUALIFY`, and keeps the two `TOP` queries as they are), with the columns listed by name so a query that gives others is refused.
- **Only marked views.** Each view gets `COMMENT ON VIEW ... AS 'surfaces-ui benchmark: <set> <name>'`. A name is created only where nothing exists; `REPLACE VIEW` is used only where the existing object is a view whose comment starts with that marker; anything else of that name (a table, someone else's view) makes the command refuse, before it changes anything, naming the object. `--drop` drops only marked views and leaves the rest, saying so.
- **The check.** After `--apply` (or with `--verify`) each view's `COUNT(*)` and the `SUM` of its first measure column are compared with the same two figures from running the table's query now; a disagreement fails the command.
- **Everything else stays read only.** `query()` in `src/teradata.ts` and the connection the pages use run one `SELECT` or `WITH` (and the engine's `EXPLAIN` and two session `SET` statements) and refuse DDL, DML and a second statement; `views` opens its own connection (`openViewDb` in `src/views.ts`) and no other code path writes.

#### What still differs between the DuckDB and the shaped Teradata runs

The tables are the same by name, column and count. What is left: the engine (DuckDB against Teradata, so Teradata's dialect: `TOP`, no `LIMIT`, qualified names with the database, its date and string functions); the DuckDB prompt carries every row and the Teradata prompt none, so the Teradata page has to compute figures in SQL and cannot copy them from the prompt; column types are Teradata's (`VARCHAR`, `DECIMAL`, `SMALLINT`) where the DuckDB prompt says `VARCHAR`, `DOUBLE`, `INTEGER`; the prompt's wording about where the data is differs only as it must (source `teradata` and its database-qualified names, "no rows"); the Teradata page is drawn against a live database, so its drawing time and its statements are counted and a failed statement can be retried; and the views read the base tables live, so a change in the field database after the views were checked would show.

### Running the Teradata eval

The published DuckDB runs were the six briefs h4, h5, h6 (holdout) and g4, g5, g6 (holdout2), a build and one edit each, with one retry on a build that fails. The Teradata version is the same briefs with the page's components reading the field Teradata, first through Claude Code and then through the API. Nothing below runs by itself; each of the runs spends (the claude-code route in plan usage, the gateway route in dollars: `estimate` first).

```sh
cd benchmarks/baseline
node src/cli.ts pull --set holdout                  # the tables and the live schema, once (read only)
node src/cli.ts pull --set holdout2
node src/cli.ts views --set holdout --apply         # once: the views in your own database, checked against their queries (see "The views")
node src/cli.ts views --set holdout2 --apply
node src/cli.ts pull --set holdout --live-schema-only    # the shaped schema, read from the views
node src/cli.ts pull --set holdout2 --live-schema-only
node src/cli.ts run --fake --set holdout --sides surfaces,live --evals h4,h5 --turns both     # zero spend: the whole path

# 1. Through Claude (headless Claude Code on your own sign-in; models sonnet, haiku and opus)
node src/cli.ts run --route claude-code --set holdout --label td-holdout --sides surfaces,live --evals h4,h5,h6 --runs 1-2 --turns both --retry
node src/cli.ts run --route claude-code --set holdout2 --label td-holdout2 --sides surfaces,live --evals g4,g5,g6 --runs 1-2 --turns both --retry
node src/cli.ts report --label td-holdout            # the live table and the DuckDB-beside-Teradata table

# 2. Then through the API, once the gateway's provider credentials work (probe says so first)
node src/cli.ts probe
BUDGET_USD=40 node src/cli.ts run --route gateway --set holdout --label td-holdout-api --sides surfaces,live --evals h4,h5,h6 --runs 1-3 --turns both --retry
BUDGET_USD=40 node src/cli.ts run --route gateway --set holdout2 --label td-holdout2-api --sides surfaces,live --evals g4,g5,g6 --runs 1-3 --turns both --retry
```

On the holdout sets the live track runs `--live-tables shaped` unless you say `--live-tables base` (add it to either command to run the raw base tables instead; use another label so the two do not mix). `--sides surfaces,live` puts the DuckDB page and the Teradata page of the same model, eval and run in one label, which is what the side-by-side table needs; use `--sides live` to add the live track to a label whose Surfaces side is already made. Under `--route claude-code` the judge is on the gateway and is skipped while the gateway is down (`--phase judge` later); the data-figure and element checks need no judge. `node src/livecheck.ts` is a zero-spend check of the live path: a hand-written page drawn against real Teradata, which should show statements run and exactly one distinct error (its deliberate bad column); `node src/livecheck.ts --views` draws a page that reads two of the shaped views, which should show no failed statement.

## Layout

```
src/cli.ts        commands and flags          src/runner.ts   plan, generate, render, judge
src/gateway.ts    the gateway client          src/cost.ts     prices, ledger, budget, cache guard
src/prompts.ts    what each side is sent      src/evals.ts    the six evals and their checks
src/extract.ts    reply parsing               src/validate.ts the package's validator and reducer
src/render.ts     Vite viewer, Chromium, axe  src/viewer/     the page that draws a surface
src/judge.ts      rubric and parsing          src/report.ts   Markdown report
src/tables.ts     the Teradata queries        src/fixtures.ts rows, CSV, invented rows
src/views.ts      the views command (writes)  src/liveguard.ts what the live track never fetches
src/fake.ts       the fake model              *.test.ts       unit tests (pnpm bench:test)
```

`pnpm bench:test` and `pnpm typecheck` run with no network, no Teradata and no spend. The tests start Chromium and, for the docs tool, the `claude` command, so they are named apart from `test` and are not part of the repository's `pnpm test` or CI; the typecheck is.

## Limits, said plainly

- Three runs per cell and a judge that is itself a model: medians and rubric scores are indications, not measurements of quality.
- The checklists are heuristics over the drawn page (a headline figure is a large number standing alone). They are the same for both sides, but they can miss an element drawn in an unusual way.
- The data is static on both sides. Live data, as HTML App Host gives an HTML page (SQL at view time, as the viewer) and as the live track gives Surfaces UI, is not compared here.
- The viewer adds 16 px of page margin; a host's layout would add its own.
- On a checkout whose `@surfaces-ui/components` has no `ThemeProvider` `fonts` and `paintDocument` or `SurfaceView` `documentGround` (main), the viewer does not pass them (`src/viewer/main.tsx`): web fonts fall back to the system's, and the page ground is the theme's default. Pages drawn on the polish branch and on main differ in that, so keep a label to one checkout.

## What the page measures read the same way on both sides

- **Forms.** `stepThrough` tries every other choice of each select and radio group (`revealSweep`, into `probe.revealed`) before filling the step, fills a field that asks for digits, an amount or a date with one (`valueFor`), fills again for fields a choice has just revealed, and ticks a box that gates Confirm ("I have verified…", `GATE_TICK`). Only labels and choices that are visible count (`optionTexts`); distinct fields over all steps are in `fieldLabels` (`fieldCount`).
- **Charts.** Every string a canvas draws is recorded from `fillText` (`CANVAS_TEXT_HOOK`) into `probe.chartText`, which `allSaid` includes: ECharts (Surfaces) and Chart.js (HTML) are read alike. A chart's accessible name says nothing of its labels, so it cannot be used.
- **Grids.** A grid draws only the columns in view; `gridHeaders` scrolls it sideways and adds the headers and first cells it finds to the page text. A plain table already has them.

## One retry (`--retry`, `BENCH_RETRY=1`)

Measures the first answer and the answer after one retry, on both sides, in the same conversation (`src/retry.ts`). Off by default.

- **Surfaces** is read with the library's shipped forgiving reader (`--retry-reader library`; `readMessages` from `@surfaces-ui/agent`, then the catalog's check, `src/reader.ts`. It is the default only where the checkout's `@surfaces-ui/agent` has `readMessages` (the polish branch has it, main does not); elsewhere the default is `strict`, the run prints which reader it uses and records it as `reader` in `results/<label>/surfaces-ui.json`, and an explicit `--retry-reader library` on a checkout without it fails before any call) before it is judged, retried or drawn, as a developer's app would. It is retried only when it still fails after that, and the message is what the shipped repair loop (`withRepair`) sends: its request text, what the reader repaired, and the problems that remain, written by the library's own `turnText(repairRequest(...))`. Each call records what the reader repaired (`validity.repairs`) and whether the strict reader (`--retry-reader strict`: the harness's first reader, which refuses a stray brace; its own retry wording) would have accepted the same reply (`validity.strictValid`), so "first answer, strict" can be compared with older runs. `Options.surfacesReader` still overrides the reader for tests.
- **HTML** is retried when the page throws an uncaught script error, logs a console error as it loads, or draws blank (nothing beyond a loading message), checked in that order. The message is "The page threw: …; reply with the corrected complete file." Missing required elements never trigger a retry.
- At most one retry per call. A failed retry call leaves the first answer standing (`retry.error`). A budget stop leaves the call unconsidered, so a resumed run retries it.
- The record holds the answer that stands: its tokens, cost and seconds are the first call and the retry added together, and `retry` says what the retry alone cost and why it happened. The first answer is kept as its own record, `<id>~first` (`firstOf`), drawn and checked like any page. Edits continue from the answer that stands, with the first reply, the message and the final reply in the history.
- The report has a "First answer and with one retry" section; `compare` gets first-answer rows beside the with-one-retry rows when any set has retries. Retries go through the same model call, so the ledger and budget count them (ids end `~retry`).

## Data fix: `offer_funnel.stage`

The stage names were cut to nine characters ("Researche", "Worth sug") because Teradata types a UNION ALL column by its first branch (`'Customers'`, CHAR(9)). The first literal is now `CAST('Customers' AS VARCHAR(40))`; the stages read "Customers", "Eligible", "Received an offer", "Researched it", "Worth suggesting". Re-pulled alone with `node src/cli.ts pull --set holdout --tables offer_funnel` (read only). Runs made before this saw the cut names.
