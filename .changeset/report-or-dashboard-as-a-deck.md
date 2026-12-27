---
"@surfaces-ui/spec": minor
"@surfaces-ui/page": minor
---

A report or a dashboard becomes a deck in one call. `deckFromReport(report)` and `deckFromPage(page)` set what is already written out as slides: the title on an opening slide, a row of `Stat` numbers as a slide of tiles, each chart or table as a figure slide with the words before it beside it, and a part that is only words as a slide of points. The deck is a `DeckDocument` like any other, so it opens in the deck editor and its charts are charts in the PowerPoint file. In a document page, a report has two new buttons: "Slides" saves that PowerPoint file and "Deck" saves the deck to go on working on.
