---
"@surfaces-ui/document": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/page": patch
---

A `Table` that holds its own rows is written as a real table in the PowerPoint, Word, HTML and Markdown files. Before, a deck's PowerPoint file showed "Table (not exported)" in its place unless the host could take a picture.

A new layout note, `split-word`, says when a drawn slide breaks one word or number across two lines ("$7,277,70" over "5"), which fits its box and so was never reported as cut off. `measureDeckLayout` finds it, and the document page writes it to `status/main` with the other notes.

A chart that groups a date by the day, week, month, quarter or year (`xGrain`) is now written as an editable chart in the PowerPoint and Word files, grouped as the chart's own query would. Before, it went in as a picture. Hours and minutes, and `xBins`, are still pictured.
