---
"@surfaces-ui/spec": patch
"@surfaces-ui/page": patch
---

A deck's PowerPoint file keeps its facts, its links and its tables' columns.

- **Facts and links are text.** A `KeyValue` and a `Link` on a slide, alone or in a `Column` with other words, are written as text. Where no picture of them could be taken, as in a Claude artifact, the whole column was a dashed box reading "Column (not exported)".
- **A table has the grid's own columns.** `columns.order`, `hidden`, `labels` and `widths` are followed: the file had every column in the query's order, equally wide, under its raw name ("Ms" for a column labelled "Median milliseconds").
- A column with no number in it is set to the left. An empty one was set to the right as if it held numbers.
