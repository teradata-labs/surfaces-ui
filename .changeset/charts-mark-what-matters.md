---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/page": minor
---

A chart can mark values past a limit, say what it shows in a caption, and name itself.

- **New: `references[].emphasize: "above" | "below"`** (with `tone`, default `warning`) draws the marks beyond a reference line striped (bars) or as outlined diamonds (lines, areas, points) so they do not rest on colour, says so beneath the chart ("Striped bars are above Limit (900): 4 of 12.") and in the chart's reading and table. One unsplit, unstacked measure on the left scale; elsewhere it is not drawn and the author is told (`emphasis-ignored`, in `advice.chart`).
- **Changed: a reference line's name** is set once the chart is laid out and the name measured: on one line past the plot's right edge when that costs the plot at most 16% of the chart's width, else above the line at its end on a halo of the surface colour (its start over bars, and where a legend or line-end names take the right side), never more than two lines. The note "Marked on the chart: …" is no longer shown beside a line that names itself; it stays for assistive technology, and says a value once ("Limit: 900 days", not "Limit: 900 days (900)").
- **Changed: the series of a split chart** are listed, and take palette colours, in the natural order of their values (names sorted, numbers and dates ascending: 2025 before 2026), not the order the rows arrived in, so two charts that split by one column colour a value alike. A `values` map still decides its own.
- **New: `title`, `caption` and `summary`.** `title` is a heading in the figure and names the chart; `caption` is one sentence beneath it; `summary: true` adds a factual line from the data (highest, lowest, first to last, how many marks are past a line). A chart's accessible name says a title that only repeats its reading once ("Revenue by region: bar chart, 4 categories."). `label` stays the accessible name when there is no title.
- **Changed, on a page: a chart with neither `title` nor `label`** is drawn with a heading made from its columns ("Revenue by region"); `title: ""` says none, and the author is told (`no-title`). `Chart` itself never makes one, so the explorer, the workbench and small multiples are unchanged.
- **Changed: a time axis** whose ticks are months or finer writes a year start as "Jan" over "2026" in bold, the first tick carries its year, and tooltips read "Jan 2026". A bare year stays where the ticks are years.
- Locale keys, for a host that calls `setLabels`: added `chart.emphasis.*`, `chart.emphasisIgnored`, `chart.emphasisIgnoredInstead`, `chart.heading` and `chart.reading.phrase`; `chart.reading.lead` is now "{kind} of {phrase}.".
