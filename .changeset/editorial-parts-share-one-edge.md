---
"@surfaces-ui/components": patch
---

In an editorial page every part shares the measure's left and right edge, and headline figures read as rows of a table.

- **Changed: an editorial table no longer grows past the measure.** The title, lead, figures, chart, table and read-out end at the same edges; the measure is 72rem. A table that does not fit still breaks its headings, tightens and shrinks before it scrolls.
- **Fixed: headline figures with an earlier figure beside each no longer run into the next one.** In a page with room they stack, one to a row, a rule between and the columns of figures aligned from row to row; in a narrow one they keep the two-by-two form.
