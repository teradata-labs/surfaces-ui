# @surfaces-ui/runtime

## 0.16.0

### Patch Changes

- Updated dependencies [e8d43c1]
  - @surfaces-ui/document@0.16.0
  - @surfaces-ui/tokens@0.16.0
  - @surfaces-ui/trace@0.16.0

## 0.15.0

### Minor Changes

- 1f7e793: Three more packages export only what someone outside them uses. 55 names that nothing but their own package imported are no longer exported, before the API is frozen for 1.0. Each was internal: the code is unchanged and still does its work behind the names that stay, and no document, prompt or query comes out different. No catalog component, no field of a saved document and nothing an agent writes has changed. An import of one of these names no longer compiles; the list, with what covers each need, is also in `docs/api-stability.md` ("No longer exported in 0.15.0").
  
  - **`@surfaces-ui/data`** (9)
    - `alertStateFor`: `checkAlert` holds a rule's number against its limits and answers with the state.
    - `contentDigest`: `approvalDigest` gives the digest of an approval and `pipelineDigest` of a pipeline draft. `canonicalJson` stays.
    - `formFields` and `operationNeedsApproval`: `formDefinitions` and `operationDefinitions` write the definitions, and a definition's `risk` says whether a person is asked each time.
    - `pageTables`: `pageDataSource(data, { path })` reads the same tables.
    - `splitStream`: `encodeBatch`, `encodeSchema` and `encodeTable` give the parts of an Arrow stream.
    - `slugId`, `columnWords` and the type `StoredSurfaceVersion`. They were internal to `memorySurfaceLibrary` and `draftSemanticFields`; nothing replaces them.
  - **`@surfaces-ui/data/conformance`** (12)
    - What a check of the suite is written with: `fail`, `skip`, `calling`, `refused`, `show`, `runChecks`, the type `Check`, and the errors `ConformanceFailure`, `ConformanceSkip` and `AdapterRejection`. They were internal; nothing replaces them. Every `check…` function still answers with a `ConformanceReport`, and `formatReport`, `assertConformance`, `vitestConformance` and `nodeTestConformance` read it.
    - `CONFORMANCE_FORM_ID` and `CONFORMANCE_OPERATIONS`: read the ids from `conformanceForm.id` and `conformanceOperations()`.
  - **`@surfaces-ui/runtime`** (4): the contexts `RecordSlots` and `SurfaceRuns`, the path `RECORD_SCOPE` and `reportPageRule`. A renderer lays a record with `useRecordSlot` and reads a run with `useRunState` and `useRunFieldError`; `ReportView` writes a report's print rule itself.
  - **`@surfaces-ui/document`** (30)
    - A deck's numbers: `DECK_CANVAS_SIZE`, `DECK_FIGURE_SCALE`, `DECK_PANEL_PAD` and `DECK_EDIT_ROWS`. Call `deckCanvasSize`, `deckFigureScale`, `deckPanelInset` and `deckEditRequest`, which apply them.
    - Names of the wire format: `SURFACES_THEME`, `SURFACES_EXPECTS`, `SURFACES_LOCKED`, `RECORD_PATH` and `PAGE_RECORD`. They are `surfaces_theme`, `surfaces_expects`, `surfaces_locked` and `/@record/page`, which do not change. `surfaceMetadata` writes the first two, `isLocked` reads the third, and `applyMessage` puts a surface's theme and contracts on it as `theme` and `expects`, which is what `metadataTheme` and `metadataExpects` read.
    - Parts of every component's schema: `accessibility`, `condition`, `extensions` and the type `Condition`. `defineCatalog` adds them to each component; `metadata` and `conditionHolds` stay.
    - Checks that a public check already runs: `recordIssues`, `recordShapeIssues`, `componentRuns` and the type `ComponentRun` (`validatePage` and `validateApp`), `documentDataSchema` and `documentTableSchema` (`parseDocumentData`), `isEarlierVersion` (`upgradeMessage` gives back a current message as it is).
    - Helpers behind a public function: `eventJsonSchema` (`catalogJson`, under `x-events`), `deckExample` (`deckAgentPrompt`), `fillScriptReply` (`scriptEventReply`), `parseDelimited` (`readTableFile` and `pasteCells`), `freshColumnName` (`addColumn`), `tableReadBy` (`tableReaders`), `childIds` and `heldBy` (a component's `children` and `child`).
  - **`@surfaces-ui/spec`** passed all of these on from `document` and `runtime`, and no longer does: 30 names from `@surfaces-ui/spec` and 4 from `@surfaces-ui/spec/react`. Nothing `spec` declares itself has changed.

### Patch Changes

- Updated dependencies [1f7e793]
- Updated dependencies [dd94f11]
- Updated dependencies [ef84592]
  - @surfaces-ui/document@0.15.0
  - @surfaces-ui/tokens@0.15.0
  - @surfaces-ui/trace@0.15.0

## 0.14.0

### Minor Changes

- 983bc95: Present a deck from the keyboard, and see its speaker notes.
  
  - **`DeckView` takes `presenting`**: the deck takes focus when drawn and its keys work wherever focus is, with no click first. Right, Down, Space and Page Down go forward (a slide's build first), Left, Up, Shift+Space and Page Up go back, Home and End as before. Keys are still left alone while a person types, and Space is left to a button it would press.
  - **Speaker notes**: while presenting, a Notes button and the N key show the slide's `notes` as plain text under the slide. They start closed, so a shared screen shows them only when the presenter asks; a slide with none says so.
  - **Presenter view**: `DeckView` takes `presenter` (the notes always open at half the height, with what comes next and the time since it began) and `step` with `onStep`, so a host can hold two views of a deck on the same step. In the document page a Presenter view button turns it on, and every window presenting the same deck stays on the same slide and step: through the host's records (`present/main`) in a Claude artifact, where a page cannot open a window, and between a browser's own windows otherwise. The room's window shows the slide alone.
  - **Escape**: `DeckView` calls `onExit`. In the document page (`surfaces-document.js`) Escape leaves Present, or Read for a report, and returns to the editor whether or not the whole screen was on, with focus back on the button that began it.

### Patch Changes

- 5e1091e: A deck or a report says what looks wrong on it, so an agent that cannot see the page can put it right.
  
  - `deckLayoutNotes(deck)` and `reportLayoutNotes(report)` (`@surfaces-ui/document`) read the document alone: words nearer than `LAYOUT_EDGE` to a slide's edge, two items with words one over the other, and words that stand in for words ("Lorem ipsum", "TODO", "[insert …]"; `isStandInText`). Each is a `LayoutNote`: the slide and its number, the item, and a sentence saying what to change. They are notes, not problems: `validateDeck` is unchanged and a document with notes is drawn, saved and exported.
  - `measureDeckLayout(root, deck)` (`@surfaces-ui/spec/react`) reads the slides as they are drawn under an element (the deck editor's list draws every one): words or a figure larger than their box or their layout holds come back as `cut-off` notes. `DeckView` marks each slide's element with `data-slide`.
  - The document page (`surfaces-document.js`) writes both to `status/main` as `layout`, beside `ok` and `problems`, about a second after a change. `ok` still means only that the records make a document that can be drawn.
  - **A document's PowerPoint and Word files are in its own theme.** `officeLook(request, host, mode)` (`@surfaces-ui/spec/pptx`) reads a document's `theme` as the colours, chart colours and typeface a file takes (`OFFICE_FONTS`: Arial, Calibri, Cambria or Courier New for a theme's four fonts), with no page to read them from. `deckToPptx` writes the chart colours after the first as the file's other accent colours, so a chart added in PowerPoint matches. The document page uses it for both files and for the pictures it takes of charts; before, a deck drawn in its own theme was saved in the page's colours, in Arial, with stock chart colours, and its chart pictures were always taken in dark mode. `status/main` gains `theme`: what the document's theme asked for and did not get.
  - **A person can choose a deck's or report's look.** `DeckEditor` ("Every slide") and `ReportEditor` gain a Look section (`DocumentTheme`): one of the themes, an accent colour and a typeface. `editDeck` and `editReport` take `{ op: "theme", theme? }`, the whole request replacing what was there, refused whole when a theme would refuse it (`checkedTheme`).
  - **A document can carry a brand's whole theme.** The document page reads `themes/<key>` records (`{ name, theme }`: a brand's light and dark colours, and optionally its font, radius, display face and chrome), which the document's `theme.preset` may then name; it is offered in the Look section and written into the PowerPoint and Word files. One that cannot be read, or whose words would not be readable, is left out and reported in `status/main`. `editDeck`, `editReport`, `checkedTheme` and `DocumentTheme` take a host's own `themes`.
  - Fixed: a surface, deck or report that names one of the host's own themes is redrawn in it when the host gains that theme after the first draw (`SurfaceTheme`); before, it stayed in the host's look until something else changed.
  - Fixed: the deck and report editors failed to draw for a document with no table, because the Data panel read a rename that nobody had started.
- cda555e: Small clean-ups found by a linter, with no change to what anything does or looks like: imports nothing used are gone, and the stylesheet rule for a pill (`.sf-pill`) no longer sets its least height twice (the second, which already won, is kept).
- 9a1925e: A `Table` that holds its own rows is written as a real table in the PowerPoint, Word, HTML and Markdown files. Before, a deck's PowerPoint file showed "Table (not exported)" in its place unless the host could take a picture.
  
  A new layout note, `split-word`, says when a drawn slide breaks one word or number across two lines ("$7,277,70" over "5"), which fits its box and so was never reported as cut off. `measureDeckLayout` finds it, and the document page writes it to `status/main` with the other notes.
  
  A chart that groups a date by the day, week, month, quarter or year (`xGrain`) is now written as an editable chart in the PowerPoint and Word files, grouped as the chart's own query would. Before, it went in as a picture. Hours and minutes, and `xBins`, are still pictured.
  
  A slide can be set apart with `"tone": "accent"`: it is drawn on the theme's accent colour with its words in the colour that reads there, on the page and in the PowerPoint file. It is meant for the slide a deck opens with and the one it closes with.
  
  A bar chart in a PowerPoint or Word file now carries its amounts on a few bars, as it does on the page, and its axis numbers are written short above ten thousand (12K, 1.5M) and by the chart's `yFormat`, so they no longer run together.
  
  A `title` or `split` slide takes `"list": "numbered"` or `"list": "bullets"`: its points are one plain list, with numbers or bullets, in place of a card each. A numbered Markdown list stays numbered in the PowerPoint file, where it was written as bullets.
  
  The document page reports a new layout note, `unfilled`, for figures or a table that take under half the height of a tall item on a slide, with the `scale` that would fill it.
  
  The document page reports a component that reads the document's own tables with anything but `SELECT * FROM <name>`, or names a table the document does not have, as a `query` note in `status/main`. Such a component shows an error on the page and went into a file as "not exported", and the page said nothing.
  
  A number tile's figure is set smaller in the PowerPoint file where it would not fit on one line, in place of being broken across two.
  
  A deck has two more layouts that set themselves out. `stats` draws two to six headline numbers as tiles that fill the slide, every figure at one size. `figure` draws one chart or one table as large as the slide allows, with a sentence and points beside it when it has them. Both are placed the same on the page, in the editor and in the PowerPoint file, where the tiles are text and the chart or table is a real one.
  
  A bar chart can carry a second figure beside each bar's amount ("$1.2M · 49.7%"): a `y` entry with `show: "label"` and its own `format`. It draws no bars, and it is written into the PowerPoint and Word charts too. A currency amount over a bar is now written to the dollar from a thousand up.
  
  On a `figure` slide the figure and the words beside it are each drawn on a panel, and the words are a plain list. In a PowerPoint file a line chart's first label no longer overlaps the axis, and a table's columns are sized to what they hold, so long names stay on one line.
- Updated dependencies [c3d287a]
- Updated dependencies [5e1091e]
- Updated dependencies [cda555e]
- Updated dependencies [4e972bc]
- Updated dependencies [825e1b0]
- Updated dependencies [7181eae]
- Updated dependencies [779e32b]
- Updated dependencies [8830018]
- Updated dependencies [8031be5]
- Updated dependencies [9a1925e]
  - @surfaces-ui/tokens@0.14.0
  - @surfaces-ui/document@0.14.0
  - @surfaces-ui/trace@0.14.0

## 0.13.0

### Minor Changes

- d89808b: The deck editor has a toolbar above the slide (Previous, Next, Undo, Redo and the host's controls), and its slides are listed down the left as thumbnails: each slide drawn whole and scaled to the list. What every slide carries is a panel of its own. `DeckView` takes `bar` (`"bottom"`, `"top"` or `"none"`) to say where its controls go. The canvas grid is fainter.

### Patch Changes

- Updated dependencies [810216a]
  - @surfaces-ui/document@0.13.0
  - @surfaces-ui/tokens@0.13.0
  - @surfaces-ui/trace@0.13.0

## 0.12.0

### Patch Changes

- Updated dependencies [b68e5b0]
- Updated dependencies [5d074d3]
- Updated dependencies [721a273]
  - @surfaces-ui/document@0.12.0
  - @surfaces-ui/tokens@0.12.0
  - @surfaces-ui/trace@0.12.0

## 0.11.2

### Patch Changes

- @surfaces-ui/document@0.11.2
  - @surfaces-ui/tokens@0.11.2
  - @surfaces-ui/trace@0.11.2

## 0.11.1

### Patch Changes

- @surfaces-ui/document@0.11.1
  - @surfaces-ui/tokens@0.11.1
  - @surfaces-ui/trace@0.11.1

## 0.11.0

### Patch Changes

- Updated dependencies [b5a849a]
  - @surfaces-ui/tokens@0.11.0
  - @surfaces-ui/document@0.11.0
  - @surfaces-ui/trace@0.11.0

## 0.10.0

### Patch Changes

- Updated dependencies [757b31b]
  - @surfaces-ui/document@0.10.0
  - @surfaces-ui/trace@0.10.0
  - @surfaces-ui/tokens@0.10.0

## 0.9.0

### Minor Changes

- d74204c: Three things for a host that draws a prototype or a product as an app (`AppView`):
  
  - A `SideNav` item's `href` may be a route of the app (`/orders`), as a `Link`'s `url` may. Inside an app it opens in place; `validateApp` reports one that goes to no route. A catalog says where its own components hold an address with `links` on a component's definition. `SideNav`'s `onSelect` is now also given the click.
  - `navigate` may carry values the app keeps in the address: a name in `values` that is not in the route's brackets and is declared in `state` with `keep: "url"` is set as the app goes there (`{ "to": "/orders", "values": { "region": { "@path": "/@event/value" } } }` opens `/orders?region=South`). This is how a chart's bar opens another page filtered to it. `validateApp` refuses any other extra name, and says why.
  - `AppView` takes `pageClassName({ route, page })`: a class for the page on show, put on its surface's box inside the page's theme.

### Patch Changes

- Updated dependencies [d74204c]
  - @surfaces-ui/document@0.9.0
  - @surfaces-ui/trace@0.9.0
  - @surfaces-ui/tokens@0.9.0

## 0.8.0

### Minor Changes

- 7e1d7c6: An input the app emptied (a run's `then` clearing a note box) no longer says "is required" as if the person had left it empty. `useInputCheck` gives `restart` for your own renderers. Status colours (success, warning, danger, info) now read at 4.5:1 on the raised surface too, so an error inside a dialog meets WCAG AA in every preset; before, the danger red in a dark dialog was 3.7:1.
- 071e6f0: An agent writing an app is now told what each operation argument takes: the choices of a choice, a whole number, bounds and lengths, so it offers a status as a pick list rather than a text box. After a bulk run, the receipt lists the rows left alone by reason with at most ten keys each, says "Nothing changed" when no row changed (a new `none` outcome on `ActionReceipt`), and goes away without running `then` when the person moves to another page.
  
  Two fixes found by drawing apps with shadcn/ui: an operation argument bound to a value the page does not hold is left out of the request, so the server says it is required instead of the page saying the operation could not be reached; and a `number` value in app state takes what a person types into a text box ("1042"), where every keystroke used to be dropped.
- 4dbc4fa: A button in an app document can change data. `run` is a new action function: it names an operation the server defines and gives it arguments, with `matching` (every row a data component's query matches) and `then` (a `navigate` or `setValue` once it is done). An app lists the operations it runs in `operations`, and `validateApp(app, catalog, options)` checks every `run`, against the server's definitions when given them (`appOperationChecks` in `@surfaces-ui/spec`). `AppView` takes `operations` (any `Operations`: `memoryOperations`, a client over `fetch` to your own route, the Connect client) and does the rest: one press is one request, the button says it is working, a value the server refuses is said beside its field, an operation that needs approval asks in a dialog after the digest of what it shows has been recomputed (with a word to type when it cannot be undone), a partial run shows what was left alone, data components on the sources the operation `refreshes` read again, and how it went is at `/@run/<component id>`. `operationRunner` does the same for a surface outside an app, and `mountApp` takes `operations` and `operationDefinitions`. `appAgentPrompt(catalog, { operations })` lists the operations an agent may use. `ConfirmDialog` takes `typedWord` and `reason`, and `useConfirm` gives `ask`. `SurfaceView`'s `onAction` is given a second argument for an action with something to run later. `CONFIRM_WORD` and `needsTypedConfirmation` moved to `@surfaces-ui/data`; `@surfaces-ui/agent` still exports them.
- 0073994: Two new packages for teams with their own component library. `@surfaces-ui/document` is the documents with no React and no components: `defineCatalog`, the A2UI surface model, page and app documents with their validation, and the agent prompts. `@surfaces-ui/runtime` draws them in React with your renderers (`SurfaceView`, `AppView`, `useHashLocation`), and takes the theme, images and navigation as slots (`themeScope`, `imageScope`, `nav`). `@surfaces-ui/spec` is built on both and re-exports them, so every import from `@surfaces-ui/spec` and `@surfaces-ui/spec/react` works as before. `catalogPrompt` and `appAgentPrompt` leave out rules about components a catalog does not have, and `appAgentPrompt` takes an `example`.
- 1343077: A page about one record, and a form that saves it. A `PageDocument` takes `record` (`{ sourceId, sql, key: { column, value } }`): one read-only query, read once for every component on the page and laid at `/@record/page`. The row is never in the page's data, so `onDataChange` and an agent's turn never hold it. `RecordForm` (`@surfaces-ui/components`, and a catalog component) shows one record and saves it by running an operation the server defines: its fields are that operation's arguments, the draft holds only what changed, a value the server refuses is said beside its field and several are listed above the fields, a save over someone else's change is refused with what was typed kept, and with no `recordKey` it creates a record and can move to its page. `AppView` asks before leaving changes that are not saved (`leave` for a dialog of your own), reads a page's record through `readRecord` (`recordReader(dataSource)`), and takes `operationDefinitions` so a server render has the form's fields.
  
  `appCatalog` and `appRenderers` (`@surfaces-ui/spec`) are the basics and the record components with no charts, for apps about records; `analyticsCatalog` lists the record components too, and `siteComponents` is the site's own set for `extendCatalog(appCatalog, …)`. `validatePage` checks a `record`'s shape and every binding to `/@record`; `validateApp` holds a form's `save` to what a `run` is (a catalog names such props with `runs`); `validateAppData` checks a record's key and the columns a page binds to. For a host with its own components, `@surfaces-ui/runtime` has `useRecord`, `useRecordSlot`, `useUnsavedChanges`, `useOperationDefinition`, `records` on `SurfaceView` and `getData` for a renderer.
  
  `surfaces-page.js` is 9 KB larger gzipped (408 KB), and its budget is now 410 KB.

### Patch Changes

- 9c40154: The app's live region is emptied as each operation starts, so after a refusal it no longer still says an earlier run's "done". The own-components recipe shows how a team's own button and text box draw what the server refused.
- Updated dependencies [7e1d7c6]
- Updated dependencies [278dbe8]
- Updated dependencies [071e6f0]
- Updated dependencies [4dbc4fa]
- Updated dependencies [0073994]
- Updated dependencies [1343077]
- Updated dependencies [6fef942]
  - @surfaces-ui/tokens@0.8.0
  - @surfaces-ui/document@0.8.0
  - @surfaces-ui/trace@0.8.0
