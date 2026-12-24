---
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
---

Charts on one page read alike: the same value has the same colour in every chart, a chart says what it shows, and month codes read as months.

- **New: one colour for one value across a page.** `SurfaceView` wraps a surface in `PageColors` (also exported), and each `Chart` tells it what it colours by value: split series, pie slices, bars of `colorBy`, a flow's nodes. A value that two or more charts draw gets one colour in all of them (the colour a `values` map or `splitSlots` gives it where one chart fixes it, else the lowest palette colour no value beside it has), whatever order the charts load in. A value only one chart draws, and a chart on no page, are coloured as before; a chart's other values avoid the colours the page fixed.
- **Changed: a chart with no `title` shows a derived heading even when it has a `label`**, unless a heading text (`Text` h1 to h5, with a caption or body line between at most) already stands directly above it. A `label` names the chart for a screen reader and is not a heading. A flow's heading reads "Flow of order lines", and an axis title of more than a few words is no longer folded into the heading.
- **Changed: text months and quarters ("2026-03", "2026-Q1") on a category axis are written as "Mar 2026"**, then as the month with the year under the first label and each January, then every nth, and are never tilted. The tooltip and the screen-reader text keep the data's own text.
- **Fixed: a reference line with an empty `label`** no longer leaves an empty gutter past the plot. Heat map cells are separated by a line of the surface colour.
