# Pages built with Surfaces UI against pages written as HTML

A model was asked to build the same data pages two ways and then change them: as Surfaces UI components (A2UI messages against the analytics catalog), and as one free-form HTML file written with Anthropic's `frontend-design` skill. This page reports what each cost and how often each was right.

Measured from 25 to 27 December 2026 with Sonnet 5.5.

## Results

Surfaces UI wrote about a quarter of the output tokens HTML did to build a page, in under a third of the time. Both ways passed the same share of correctness checks. No Surfaces UI page had an accessibility violation; a third of the HTML pages in the larger set did. Built three times over, a Surfaces UI page keeps its fonts, sizes and colours; an HTML page chooses new ones each time.

### Six briefs, a build and one change each, run twice

A list page and two dashboards from each of two data sets (a bank, and an engine-parts supply chain). Figures are the totals for the six briefs, first run / second run.

| | Surfaces UI | HTML, whole file rewritten on a change | HTML, change sent as a patch |
|---|---|---|---|
| Output tokens to build | 51,239 / 42,512 | 192,566 / 205,818 | same builds |
| Seconds to build | 347 / 283 | 1,197 / 1,340 | same builds |
| Output tokens to change | 16,500 / 15,936 | 120,300 / 123,441 | 24,487 / 27,947 |
| Seconds to change | 123 / 175 | 565 / 668 | 170 / 232 |
| Input tokens to build (estimated) | 229,994 / 229,994 | 132,794 / 99,584 | same builds |
| Input tokens to change (estimated) | 245,888 / 245,288 | 172,003 / 165,049 | 172,583 / 165,630 |
| Checks passed, of 76 | 76 / 74 | 75 / 73 | 75 / 73 |
| Checks that passed before the change and failed after | 0 / 0 | 0 / 0 | 0 / 0 |
| Pages with an accessibility violation, of 12 | 0 / 0 | 4 / 4 | 4 / 4 |
| Builds that failed on the first answer, of 6 | 0 / 0 | 1 / 0 | same builds |

### Three briefs, a build and five changes each, run once

A list page, a dashboard and a complex dashboard over a loyalty program.

| | Surfaces UI | HTML, whole file rewritten on a change | HTML, change sent as a patch |
|---|---|---|---|
| Output tokens to build | 18,264 | 89,059 | same builds |
| Output tokens for five changes | 25,049 | 301,161 | 50,057 |
| Seconds to build | 115 | 555 | same builds |
| Seconds for five changes | 233 | 1,426 | 373 |
| Checks passed, of 35 | 34 | 33 | 33 |
| Pages with an accessibility violation, of 18 | 0 | 18 | 18 |

### The same six briefs on the released library

The six briefs again, a build and one change each, with every page written fresh and the library as published after the fixes this work led to. HTML rewrote the whole file on a change.

| | Surfaces UI | HTML |
|---|---|---|
| Seconds to write all twelve pages | 786 | 2,284 |
| Seconds to build a page, on average | 107 | 256 |
| Seconds to change a page, on average | 24 | 125 |
| Output tokens | 109,085 | 378,902 |
| Cost at Sonnet's prices, no caching | $2.02 | $4.33 |
| Checks passed, of 76 | 75 | 74 |
| Pages with an accessibility violation, of 12 | 0 | 4 |
| Pages with a layout fault at desktop width, of 12 | 0 | 0 |
| Pages with a layout fault at phone width, of 12 | 0 | 2 |
| Answers refused or retried | 0 | 0 |

Surfaces UI took about a third of the time (2.9 times faster) and 47% of the cost. A layout fault is text cut off, parts overlapping or a page that scrolls sideways, found by measuring the drawn page.

### How alike three builds of one brief are

Each of the six briefs was built three times on each side, from nothing each time, and the drawn pages were compared at desktop width.

| | Surfaces UI | HTML |
|---|---|---|
| Fonts shared by all three builds | 100% | 46% |
| Text sizes shared | 78% | 26% |
| Text colours shared | 96% | 3% |
| Background colours shared | 96% | 1% |
| Spread in the number of charts | 6% | 38% |
| Spread in the number of tables | 19% | 53% |
| Spread in page length | 7% | 16% |
| Spread in the number of words | 33% | 27% |

Shared is the share of the values used by any of the three builds that all three use. Spread is the range across the three builds over their mean. The look is the same every time with Surfaces UI, since it comes from the theme. The content is not identical on either side: the model still chooses the words and, within a few, the views.

Of the 18 builds on each side, 2 Surfaces UI builds and 4 HTML builds missed at least one check.

### Cost

Computed from the token counts at the prices used for Sonnet 5.5 on the run dates, 25 and 26 December 2026 ($2 a million input tokens, $10 output, $0.10 read from the cache, $2.50 written to it). Six briefs, a build and one change each, first run / second run.

| | Surfaces UI | HTML, whole file rewritten | HTML, patched |
|---|---|---|---|
| No caching | $1.63 / $1.54 | $3.74 / $3.82 | $2.78 / $2.87 |
| The system prompt cached | $1.12 / $1.03 | $3.67 / $3.76 | $2.71 / $2.80 |
| The whole build prompt cached and read again on the change | $1.01 / $0.91 | $3.52 / $3.64 | $2.56 / $2.69 |

Surfaces UI reads more than HTML does, because every call carries the component catalog (about 25,000 tokens), and writes far less. Output costs five times what input does, so the total is lower. The catalog is the same text on every call, which is why caching helps Surfaces UI most. Without caching, one change to a page costs a few cents more with Surfaces UI than with patched HTML; with caching it costs less.

## What to take from it

- **Building is where the saving is largest.** A page is a list of components with their props, where HTML is markup, styles and script.
- **A change is cheap either way if HTML is patched.** A model that rewrites the whole file on every change pays for the page again each time; one that sends a patch comes close to Surfaces UI.
- **Correctness is level.** The differences in checks passed are one or two pages a run, and some of those are the checks, not the pages (see the limits).
- **Accessibility comes with the components.** A component is checked once, in the library; an HTML page has to get it right for itself each time it is written.
- **Design is not scored here.** The checks are about what a page shows and does. How the pages look was compared separately and is a matter of taste beyond a floor of legibility.

## How it was measured

- **One model call per build or change.** The Surfaces UI side is given `docs/catalog/agent-prompt.md` as its system prompt and answers with A2UI messages. The HTML side is given the `frontend-design` skill and answers with a complete file, or with search-and-replace blocks when changes are sent as patches. Both get the same brief and the same description of the tables.
- **Every page is drawn in Chromium** and checked: each brief has its own checks (the figures the data gives, the charts, the table, a filter that filters, a search that searches), the checks from before a change are run again after it, and axe looks for WCAG 2.2 AA violations.
- **A build that does not draw gets one retry**, with the error, and the retry's tokens are counted.
- **Nothing is edited by hand** between the model's answer and the checks.

## Limits

- **Small samples.** Six briefs run three times and three run once, and three builds of a brief for the comparison of looks. Between the first two runs the output token totals moved by less than a fifth. Seconds moved more: Surfaces UI's time to change went from 123 to 175.
- **The model was reached through an agent harness**, one fresh agent per call, not the API directly. Output tokens are the model's own count. Input tokens are estimated as a third of the prompt's characters, seconds include the harness's overhead, and dollars are computed, not billed.
- **Some checks misjudge.** A chart drawn with plain boxes was first not counted as a chart (fixed, and the pages scored again); a headline figure written with its unit is still not counted; and one check looks for a particular wording. These touched both sides.
- **The tables were described in the prompt**; no page read a live database.
- **The Surfaces UI library that was measured had other fixes in it** that are not part of the change this page ships with (chart, grid and metric fixes from earlier rounds). The token counts depend on the prompt and the components a page is written with, which are as measured here.
- **The harness is not in this repository yet.** It needs pieces that are still in review.

## What changed in the library because of it

- **The page prompt is less than half its size** (153,000 characters to 71,000). It writes the components a page is made of in full, lists the rest by one line, and says a prop once when several components share it.
- **A search box** (`FilterSearch`). The catalog had none, and a list page asked to search by name could not do it.
- **A page with no agent refuses a control that sends an event nobody receives** (`unheardEvents`, and `validatePage` with `events`), with words that say how to change the page with a function. One build had a table whose rows did nothing when pressed; with the check, the model's second answer worked.
- **A `Row` child that is not shown no longer keeps its share of the width**, so a table beside a detail panel is the full width until a row is opened.
