---
"@surfaces-ui/document": minor
"@surfaces-ui/spec": minor
"@surfaces-ui/page": patch
"@surfaces-ui/components": patch
"@surfaces-ui/runtime": patch
---

A `Table` that holds its own rows is written as a real table in the PowerPoint, Word, HTML and Markdown files. Before, a deck's PowerPoint file showed "Table (not exported)" in its place unless the host could take a picture.

A new layout note, `split-word`, says when a drawn slide breaks one word or number across two lines ("$7,277,70" over "5"), which fits its box and so was never reported as cut off. `measureDeckLayout` finds it, and the document page writes it to `status/main` with the other notes.

A chart that groups a date by the day, week, month, quarter or year (`xGrain`) is now written as an editable chart in the PowerPoint and Word files, grouped as the chart's own query would. Before, it went in as a picture. Hours and minutes, and `xBins`, are still pictured.

A slide can be set apart with `"tone": "accent"`: it is drawn on the theme's accent colour with its words in the colour that reads there, on the page and in the PowerPoint file. It is meant for the slide a deck opens with and the one it closes with.

A bar chart in a PowerPoint or Word file now carries its amounts on a few bars, as it does on the page, and its axis numbers are written short above ten thousand (12K, 1.5M) and by the chart's `yFormat`, so they no longer run together.

A `title` or `split` slide takes `"list": "numbered"` or `"list": "bullets"`: its points are one plain list, with numbers or bullets, in place of a card each. A numbered Markdown list stays numbered in the PowerPoint file, where it was written as bullets.

The document page reports a new layout note, `unfilled`, for figures or a table that take under half the height of a tall item on a slide, with the `scale` that would fill it.

The document page reports a component that reads the document's own tables with anything but `SELECT * FROM <name>`, or names a table the document does not have, as a `query` note in `status/main`. Such a component shows an error on the page and went into a file as "not exported", and the page said nothing.

A number tile's figure is set smaller in the PowerPoint file where it would not fit on one line, in place of being broken across two.
