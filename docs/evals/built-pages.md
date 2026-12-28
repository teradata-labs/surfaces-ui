# Pages a model built with Surfaces UI, checked as drawn

One model was given six briefs for data pages. It built each with Surfaces UI components and then made one change to each, which gives twelve pages. Every page was drawn in Chromium, reading its data from DuckDB with SQL, and checked by a script, and nothing was edited by hand between the model's answer and the checks.

This page reports Surfaces UI alone. It gives no times or costs.

## Results

### Twelve pages

| Measure | Result |
|---|---|
| Correctness checks passed | 75 of 76 |
| Pages with a violation found by automated accessibility checks | 0 of 12 |
| Pages with a layout fault at desktop width | 0 of 12 |
| Pages with a layout fault at phone width | 0 of 12 |
| Answers the model refused or had to retry | 0 of 12 |

- **Correctness checks** are written per brief: the figures the data gives, the charts, the table, a filter that filters, a search that searches. The checks from before a change are run again after it. One check failed.
- **Accessibility checks** are axe's rules for WCAG 2.2 level AA, run on each drawn page.
- **A layout fault** is text cut off, parts overlapping or a page that scrolls sideways, found by measuring the drawn page.

### Three builds of the same brief

Each of the six briefs was also built three times from nothing, which gives eighteen builds, and the three drawn pages of each brief were compared at desktop width.

| Measure | Result |
|---|---|
| Fonts used by all three builds | 100% |
| Text colours used by all three | 96% |
| Background colours used by all three | 96% |
| Text sizes used by all three | 78% |
| Range in the number of charts | 6% |
| Range in page length | 7% |
| Range in the number of tables | 19% |
| Range in the number of words | 33% |
| Builds that missed at least one correctness check | 2 of 18 |

"Used by all three" is the share of the values used by any of the three builds that all three use. "Range" is the largest minus the smallest across the three builds, over their average.

The look changes little between builds because it comes from the theme. The content does change: the model still chooses the words and, within a few, the views.

## What these numbers do not show

- **The sample is small.** Six briefs, twelve pages, and eighteen builds for the comparison of rebuilds.
- **One model wrote every page.** Another model, or other briefs, may give other results.
- **The database was DuckDB over files, not a production warehouse.** Every page's components queried it with SQL, but nothing here says how a page behaves against Teradata or another engine, or at a warehouse's sizes.
- **The pages are dashboards and list pages.** Decks and reports were not measured.
- **Passing automated accessibility checks is not the same as being accessible.** Automated rules find some faults, not all; a person still has to test with a keyboard and a screen reader.
- **The checks are scripts, and some misjudge.** A headline figure written with its unit is not counted, and one check looks for a particular wording.
- **How a page looks was not scored.**
- **The model was reached through an agent harness**, one fresh agent per build or change, not through the API directly.
- **The harness that ran the checks is not in this repository yet**, so these results cannot be rerun from it today.

## How it was measured

- **One model call per build or change.** The model is given `docs/catalog/agent-prompt.md` as its system prompt, the brief and a description of the tables, and answers with A2UI messages.
- **Every page reads its data from a database.** A data server (DuckDB over the tables' files, through `@surfaces-ui/dev-server`) answers the SQL each component sends: sorting, filtering and totals are run there, not on rows copied into the page.
- **Every page is drawn in Chromium** at desktop and phone width and checked there.
- **A build that does not draw gets one retry**, with the error. None needed it.
- **The library is the published one.**
