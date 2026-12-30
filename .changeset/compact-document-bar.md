---
"@surfaces-ui/page": patch
"@surfaces-ui/components": minor
"@surfaces-ui/spec": minor
---

A document page no longer goes blank when its host gives it a model: the document script keeps the code its chat writes its prompt with. Its bar at the top is a ribbon while a document is worked on, with every button the same height, and is shown and hidden from the editor's rail; while presenting it is a short row with its own hide button. `Workspace` takes `railToggles`, for something of the host's own to show and hide beside its panels, and `DeckEditor` and `ReportEditor` pass it on.
