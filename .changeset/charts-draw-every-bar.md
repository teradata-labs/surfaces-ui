---
"@surfaces-ui/components": patch
---

Fixes to how bars, keys and axes read.

- Bars under a reference line that marks what is past it are drawn in the series colour again (only the bars past the line showed), for any number of bars on a category or a time axis.
- The key under such a chart is a sentence: "4 of 12 months are above the target (800 days a month)."; the reading and the table say the same.
- Months of one year drawn against other years (a split by year over dates in one year) no longer print a year under a month.
- Bars are sized by their room: three fifths of a band, at most 72px upright (28px across), at least 3px, so a few bars are not strands and many stay slim.
- A chart measure written as `delay / movements` with `aggregate` `sum` or `avg` and no `terms` is drawn as the rate of those totals or averages instead of failing.
