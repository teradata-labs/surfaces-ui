# @surfaces-ui/document

## 0.13.0

### Minor Changes

- 810216a: A document's data is easier to change. The Data panel has a grid of a table's own rows to type in (cells, column names, rows and columns added and removed), cells copied from a spreadsheet paste in from the cell in hand, pasted into a column's name they bring their headings, and "New table" starts an empty one (`cellFromText`, `setRowCell`, `addRow`, `removeRow`, `addColumn`, `removeColumn`, `renameColumn`, `pasteCells`). The deck's chat is shown the tables and may add, replace or remove one (`DeckChat` takes `data` and `onData`; `deckEditPrompt` takes `data`, `deckEditRequest` the tables, and `parseDeckEdits` answers with `data` too). `mountDocument` takes `sources`, so a table can be read, and read again, from a database through the viewer's connector (`connectorQuery`). A page lists the connectors it was granted and offers each without being named them, and where none is granted the Data panel says how to have one connected (`noSource` on `DataPanel`, `DeckEditor` and `ReportEditor`). `connectorQuery` reads any connector that answers with data: one with no tool that takes SQL has the host's model choose a granted tool for the request, and an answer in an unknown form is read from the longest list of records in it or from where the model says the rows are (`findRecords`, `rowsAt`), the values always the connector's own.

### Patch Changes

- @surfaces-ui/tokens@0.13.0

## 0.12.0

### Minor Changes

- b68e5b0: Decks are a new kind of document: slides shown one at a time, for a walkthrough, a readout or a briefing. A slide has one of four layouts. Three are fixed (`title`, `media`, `split`), so whoever writes one gives its words and its picture and nothing about where they go; the fourth (`free`) holds a page of catalog components, for a chart, a table or anything the three cannot say. `parseDeck`, `validateDeck`, `editDeck` and `deckAgentPrompt` are in `@surfaces-ui/document`, `DeckView` draws one (Previous and Next, the arrow keys, each slide named for a screen reader), and `mountDeck` in `@surfaces-ui/page` shows one from plain HTML with the slide in the address. Printing a deck gives every slide on a sheet of its own, which is how it becomes a PDF with no server. A saved deck is filed under the new kind `deck`.
  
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
  
  A report is a fourth kind of document, for what is written to be read: `ReportDocument` in `@surfaces-ui/document` is a title and blocks in reading order (headings, Markdown text, figures and page breaks), a figure being any component of the catalog. It is read with `parseReport`, checked with `validateReport` and changed with `editReport`, as a deck is, and `reportPromptLines` tells an agent how to write one. `ReportView` draws it as one column that flows, and printed it is set on A4 or Letter sheets with the report's header, footer and page numbers in the margins, headings kept with what follows and figures kept whole: a PDF with no server. `ReportEditor` (in `@surfaces-ui/spec/react`) is the report with an outline, settings and the component library beside it; text is typed where it stands, blocks are dragged to reorder, and components are dragged in. `reportToDocx` (in `@surfaces-ui/spec/docx`) writes a Word file with real headings, lists, tables of the host's data and pictures, and `snapshotReportFigure` takes the picture of a chart for it. `reportToHtml` (in `@surfaces-ui/spec/html`) writes the same report as one HTML file with its styles and pictures inside, headings that can be linked to and a contents list of links, with no script and nothing fetched: a page of documentation to keep in a folder or put on any web server. Its Markdown also takes fenced code, tables and quotes. `reportToMarkdown` (in `@surfaces-ui/spec/markdown`) writes the report as a Markdown file for a repository or a wiki: the text as it is, tables as Markdown tables, and each picture as a file to save beside it.
  
  A document can keep the rows its charts and tables read. `DocumentData` in `@surfaces-ui/document` is tables by name, each with its rows as they were read, when, where from (a query on one of the host's sources, or a file a person gave) and the steps that shape them: keep or drop columns, rename, filter, read a column as numbers or dates, work out a column, total by columns, sort and limit. `applyTableSteps` and `documentTables` give what is read; `readTableFile` reads a CSV, TSV or JSON file; `editDocumentData` changes it with `DataEdit`s; `refreshDocumentData` reads tables again and keeps the rows of one that fails. A deck's package file holds the same tables, steps included. `DataPanel` (in `@surfaces-ui/spec/react`) is all of that for a person, and `DeckEditor`, `ReportEditor` and `CanvasEditor` show it when given `data` and `onData`, with `sources` and `runQuery` for a host that has live sources.
- 5d074d3: Documents: joins, undo for data, a report file, and charts that can be edited in PowerPoint and Word.
  
  - **Joins.** A table kept with a document takes a `join` step: it adds the columns of another of the document's tables where the `on` columns are equal ("inner", or "left" to keep rows with no match). The other table is read after its own steps. `shapeDocumentTable(data, name)` shapes one table with its joins, `applyTableSteps` takes a third argument that answers with another table's rows, and the Data panel has "Join another table". A table that another joins cannot be removed, and a rename is followed.
  - **More rows.** A table kept with a document holds 250,000 rows (it was 50,000), which is what an engine answers with at most. A join stops at the same number.
  - **Undo for data.** In the deck, canvas and report editors a change made in the Data panel (a table added, a step set, rows read again) is a step in the same history as a change to the document: Undo and Redo take them in the order they were made. `useHistory` takes the second value as `also`.
  - **A report's package file.** `ReportPackage` (`parseReportPackage`, `validateReportPackage`, `reportImageNames`, `reportPackageAddress`, `reportPackageTables`, `reportPackageAsOf`, `refreshReportPackage`) is one JSON file with a report, the pictures its figures name and the rows it reads, as `DeckPackage` is for a deck.
  - **Charts to edit in PowerPoint and Word.** Where the host gives `rows`, `deckToPptx` and `reportToDocx` write a bar, line, area or pie chart on one scale as a chart of the program's own, with its numbers in a workbook inside the file, so it can be restyled and its numbers changed there. The result lists them as `charted`. Such a chart is drawn by the program and does not look exactly as it does on the page; pass `charts: "pictures"` for pictures as before. A chart with no such form (a scatter, a heatmap, two scales, a calculation, dates in buckets) is still a picture. `@surfaces-ui/spec/office-chart` exports `officeChartData`, `officeChartXml` and `officeChartWorkbook`.

### Patch Changes

- Updated dependencies [721a273]
  - @surfaces-ui/tokens@0.12.0

## 0.11.2

### Patch Changes

- @surfaces-ui/tokens@0.11.2

## 0.11.1

### Patch Changes

- @surfaces-ui/tokens@0.11.1

## 0.11.0

### Patch Changes

- Updated dependencies [b5a849a]
  - @surfaces-ui/tokens@0.11.0

## 0.10.0

### Minor Changes

- 757b31b: A JSON editor that knows a catalog: `CodeEditor` takes `schema` for JSON, offers the keys and values that fit with their descriptions, shows a key's description on hover, and marks what does not fit with the name probably meant. `catalogEditorSchema(catalog, "page" | "components" | "component")` gives the schema for a catalog's components and pages; `jsonSchemaProblems` checks a text outside an editor. A host's `problems` are no longer cleared when JSON's own checks run.

### Patch Changes

- @surfaces-ui/tokens@0.10.0

## 0.9.0

### Minor Changes

- d74204c: Three things for a host that draws a prototype or a product as an app (`AppView`):
  
  - A `SideNav` item's `href` may be a route of the app (`/orders`), as a `Link`'s `url` may. Inside an app it opens in place; `validateApp` reports one that goes to no route. A catalog says where its own components hold an address with `links` on a component's definition. `SideNav`'s `onSelect` is now also given the click.
  - `navigate` may carry values the app keeps in the address: a name in `values` that is not in the route's brackets and is declared in `state` with `keep: "url"` is set as the app goes there (`{ "to": "/orders", "values": { "region": { "@path": "/@event/value" } } }` opens `/orders?region=South`). This is how a chart's bar opens another page filtered to it. `validateApp` refuses any other extra name, and says why.
  - `AppView` takes `pageClassName({ route, page })`: a class for the page on show, put on its surface's box inside the page's theme.

### Patch Changes

- @surfaces-ui/tokens@0.9.0

## 0.8.0

### Minor Changes

- 071e6f0: An agent writing an app is now told what each operation argument takes: the choices of a choice, a whole number, bounds and lengths, so it offers a status as a pick list rather than a text box. After a bulk run, the receipt lists the rows left alone by reason with at most ten keys each, says "Nothing changed" when no row changed (a new `none` outcome on `ActionReceipt`), and goes away without running `then` when the person moves to another page.
  
  Two fixes found by drawing apps with shadcn/ui: an operation argument bound to a value the page does not hold is left out of the request, so the server says it is required instead of the page saying the operation could not be reached; and a `number` value in app state takes what a person types into a text box ("1042"), where every keystroke used to be dropped.
- 4dbc4fa: A button in an app document can change data. `run` is a new action function: it names an operation the server defines and gives it arguments, with `matching` (every row a data component's query matches) and `then` (a `navigate` or `setValue` once it is done). An app lists the operations it runs in `operations`, and `validateApp(app, catalog, options)` checks every `run`, against the server's definitions when given them (`appOperationChecks` in `@surfaces-ui/spec`). `AppView` takes `operations` (any `Operations`: `memoryOperations`, a client over `fetch` to your own route, the Connect client) and does the rest: one press is one request, the button says it is working, a value the server refuses is said beside its field, an operation that needs approval asks in a dialog after the digest of what it shows has been recomputed (with a word to type when it cannot be undone), a partial run shows what was left alone, data components on the sources the operation `refreshes` read again, and how it went is at `/@run/<component id>`. `operationRunner` does the same for a surface outside an app, and `mountApp` takes `operations` and `operationDefinitions`. `appAgentPrompt(catalog, { operations })` lists the operations an agent may use. `ConfirmDialog` takes `typedWord` and `reason`, and `useConfirm` gives `ask`. `SurfaceView`'s `onAction` is given a second argument for an action with something to run later. `CONFIRM_WORD` and `needsTypedConfirmation` moved to `@surfaces-ui/data`; `@surfaces-ui/agent` still exports them.
- 0073994: Two new packages for teams with their own component library. `@surfaces-ui/document` is the documents with no React and no components: `defineCatalog`, the A2UI surface model, page and app documents with their validation, and the agent prompts. `@surfaces-ui/runtime` draws them in React with your renderers (`SurfaceView`, `AppView`, `useHashLocation`), and takes the theme, images and navigation as slots (`themeScope`, `imageScope`, `nav`). `@surfaces-ui/spec` is built on both and re-exports them, so every import from `@surfaces-ui/spec` and `@surfaces-ui/spec/react` works as before. `catalogPrompt` and `appAgentPrompt` leave out rules about components a catalog does not have, and `appAgentPrompt` takes an `example`.
- 1343077: A page about one record, and a form that saves it. A `PageDocument` takes `record` (`{ sourceId, sql, key: { column, value } }`): one read-only query, read once for every component on the page and laid at `/@record/page`. The row is never in the page's data, so `onDataChange` and an agent's turn never hold it. `RecordForm` (`@surfaces-ui/components`, and a catalog component) shows one record and saves it by running an operation the server defines: its fields are that operation's arguments, the draft holds only what changed, a value the server refuses is said beside its field and several are listed above the fields, a save over someone else's change is refused with what was typed kept, and with no `recordKey` it creates a record and can move to its page. `AppView` asks before leaving changes that are not saved (`leave` for a dialog of your own), reads a page's record through `readRecord` (`recordReader(dataSource)`), and takes `operationDefinitions` so a server render has the form's fields.
  
  `appCatalog` and `appRenderers` (`@surfaces-ui/spec`) are the basics and the record components with no charts, for apps about records; `analyticsCatalog` lists the record components too, and `siteComponents` is the site's own set for `extendCatalog(appCatalog, …)`. `validatePage` checks a `record`'s shape and every binding to `/@record`; `validateApp` holds a form's `save` to what a `run` is (a catalog names such props with `runs`); `validateAppData` checks a record's key and the columns a page binds to. For a host with its own components, `@surfaces-ui/runtime` has `useRecord`, `useRecordSlot`, `useUnsavedChanges`, `useOperationDefinition`, `records` on `SurfaceView` and `getData` for a renderer.
  
  `surfaces-page.js` is 9 KB larger gzipped (408 KB), and its budget is now 410 KB.
- 6fef942: Check a generated app against the real data. `validateAppData(app, catalog, dataSource)` reports a `sourceId` that is not a source, SQL that fails (with the backend's message and position) and a column a component names that its query does not have: a filter's, a sort's, a grid's `rowKey`, a chart's fields, a `RowList` row's relative paths. Each distinct statement runs once for its column names and no row is read. A component definition takes `query` to say where its source, SQL and column names are; the analytics catalog's data components declare it. `appTool`'s `check` may return a promise, so `write_app` gives a model the wrong column in the same turn. The `create-surfaces` shell runs the check while developing.

### Patch Changes

- 278dbe8: `formatString` reads a template in one pass. A template with many `${` and no closing `}` took seconds before (2.5 seconds for 150,000 characters); it now takes as long as the text is long. Every other template gives the same text as before.
- Updated dependencies [7e1d7c6]
  - @surfaces-ui/tokens@0.8.0
