---
"@surfaces-ui/components": patch
"@surfaces-ui/spec": patch
---

A table shows its columns before it scrolls, and a table that is the page is drawn whole.

- **Fixed: a table that does not fit gives up room in a set order before any column goes behind the scroll.** Headings break onto two lines, then cells give up a third of their padding and long text wraps, then the text drops one size. A table that fits as it is keeps none of them, and one that would scroll anyway keeps its size.
- **Changed: in an editorial layout a table may grow wider than the reading measure, up to the page,** equally on both sides, so six or seven columns are all there. The text above and below it stays at the measure.
- **Fixed: a paged table that is the page's main content ignores a `height` it was given,** which showed a few of its rows with the window empty below; where it stands beside other things the height is kept. A page of rows is drawn up to 2000px tall, not 1200px.
