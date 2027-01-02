---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/document": minor
---

A catalog page can lead with a finding and state figures. New: `BarList` (horizontal bars over numbers the page already has, as a table, with one bar highlighted) and, in every catalog, `Figure` (a chart or table with a numbered caption and its source). `Stat` takes `size: "lead"` for the one number a page leads with, and `Callout` takes a `figure`. The site catalog gains `Stat`, `Table` and `BarList`, so a landing page can show its numbers without a query; the analytics catalog gains `Callout`. The catalog prompt's look section asks for a lead finding, bars for compared amounts, unequal columns and numbered figures, each only where the catalog has the part.

`pagesCatalog` and `pagesRenderers` are the site and analytics catalogs in one, so a landing page can hold a chart over a query; `landingPageComponents` is the list its prompt writes in full, with every other component listed by one line.

Styling fixes from a blind design review: a smaller `swiss` masthead title and section numerals, a rule between one `Section` and the next, figures kept together in a row, a reading measure for prose in a surface, and a one-group `Footer` set in a line.
