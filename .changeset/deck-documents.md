---
"@surfaces-ui/document": minor
"@surfaces-ui/spec": minor
---

Decks are a new kind of document: slides shown one at a time, for a walkthrough, a readout or a briefing. A slide has one of four layouts. Three are fixed (`title`, `media`, `split`), so whoever writes one gives its words and its picture and nothing about where they go; the fourth (`free`) holds a page of catalog components, for a chart, a table or anything the three cannot say. `parseDeck`, `validateDeck`, `editDeck` and `deckAgentPrompt` are in `@surfaces-ui/document`, `DeckView` draws one (Previous and Next, the arrow keys, each slide named for a screen reader), and `mountDeck` in `@surfaces-ui/page` shows one from plain HTML with the slide in the address. Printing a deck gives every slide on a sheet of its own, which is how it becomes a PDF with no server. A saved deck is filed under the new kind `deck`. 

`DeckEditor` (`@surfaces-ui/spec/react`) edits a deck in a `Workspace`: the slide in the middle, and on the rail the list of slides and the current slide's layout, words, picture and notes, with a `chat` slot for a host that has a model. A free slide is arranged in place (`ArrangeableSlide`, with Undo), and its page is laid out at one width and zoomed to the slide. Every control applies a `DeckEdit` with `editDeck`.

A canvas is a document of its own (`CanvasDocument`, `validateCanvas`, `editCanvas`): catalog components placed freely on a board of a fixed size, each with a position and a size, drawn at that size and scaled to the room it has (`CanvasView`). `CanvasStage` lets a person arrange one by hand, with a grid and snapping that switch on and off, and `CanvasEditor` is that with its controls in a `Workspace`. A deck's free slide now holds a canvas the size of the slide, not a page.

A page and a canvas turn into one another: `pageToCanvas` takes a page's stacks, rows and grids apart and places the rest where they would have been at the canvas's width, and `canvasToPage` reads a canvas top to bottom and left to right into stacks and rows that reflow. `canvasFromPage` and `pageFromCanvas` are those for this library's catalogs, and `CanvasEditor` offers the second as `onPage`. In `DeckEditor`, every slide is drawn on a canvas, so anything on a slide in a fixed layout can be moved at once: the slide stays in its layout while only its words change, becomes a free slide that remembers the layout it came from (`from`) once something moves, and "Put the layout back" returns it. An empty free slide starts from a template.

`Text` takes a `color` ("default", "muted" or "accent"), and a canvas item takes a `scale` that draws what it holds larger or smaller in the same box; a slide arranged from a layout uses both to keep its type.

The editor types in place on any item, keeps Undo and Redo, copies and pastes items and whole slides, selects several items with Shift, replaces or adds a picture from the person's computer, and edits a chart's data.

A canvas made from a page remembers the page's containers (`containers`), and `canvasToPage` puts them back with their ids and settings where their members are still together, so a page that goes to a canvas and back unchanged is the same page; what sits inside tabs comes along.

`deckToPptx` (`@surfaces-ui/spec/pptx`, an entry of its own that nothing else loads) writes a deck as a PowerPoint file with no server and no other package: every slide from its canvas, so words are text boxes a person goes on editing, a picture is a picture, and speaker notes come along. What PowerPoint has no shape for (a chart, a table) is a picture the host takes (`snapshotCanvasItem` in `@surfaces-ui/spec/react` takes one of a chart), or a labelled outline; the answer lists both. `pptxPictureFrom` and `pptxColorsOf` read a browser's pictures and the theme a person is looking at.

A deck now carries more than its slides. `transition: "fade"` fades each slide in, and a slide with `build` brings its points (or, on a free slide, the items it names) one step at a time; `DeckView` steps through them, and `still` shows everything at once for an editor. `look` puts a footer, slide numbers and a logo at the foot of every slide, with `dataAsOf` saying when the numbers were read. All of it is written to PowerPoint: the fade, the builds as click animations, the foot, and a table of the host's data as a real table where the host answers `rows`.

A canvas item may be in a `group` (the `group` edit), selected, moved and copied as one. The editors gain a `ComponentLibrary`: every component of the catalog, to drag onto the canvas or add with a button, each made whole from the catalog's example (`makeCanvasComponent`), so a canvas is also a place to mock a screen up. Words typed as Markdown take bold, italic and lists in place, and several slides can be picked in the deck's list and duplicated, moved, copied or removed together.

`DeckPackage` is one JSON file holding a deck, the pictures it names and the rows its charts read, each table with when it was read and, optionally, where from, so `refreshDeckPackage` can read it again.
