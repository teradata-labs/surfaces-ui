# @surfaces-ui/spec

## 0.16.0

### Minor Changes

- e8d43c1: A catalog for forms alone, and smaller prompts for any small catalog. An agent whose job is a form no longer has to carry the whole analytics catalog as input.
  
  - **`formsCatalog`** (`@surfaces-ui/spec`): `Form` with `Text`, `Row`, `Column` and `Card`, the same definitions the other catalogs hold, drawn by `basicsRenderers`. Anything else an agent sends is refused with the names it may use. `surfaceAgentPrompt(formsCatalog, { functions: FORM_FUNCTIONS })` is about 11,300 characters against 125,900 for the analytics catalog in full.
  - **`functions` on `catalogPrompt` and `surfaceAgentPrompt`** names the functions the prompt describes. Left out, every function is described, as before. A function left out of the prompt still runs.
  - **`surfaceAgentPrompt` leaves out its rules for SQL and for charts** when the catalog has no component that takes `sql` and no `Chart`. The prompt for the analytics and app catalogs is unchanged; the prompt for `basicsCatalog` and `siteCatalog` loses those two sections.

### Patch Changes

- Updated dependencies [e8d43c1]
  - @surfaces-ui/document@0.16.0
  - @surfaces-ui/runtime@0.16.0
  - @surfaces-ui/components@0.16.0
  - @surfaces-ui/data@0.16.0
  - @surfaces-ui/icons@0.16.0
  - @surfaces-ui/proto@0.16.0
  - @surfaces-ui/tokens@0.16.0
  - @surfaces-ui/trace@0.16.0

## 0.15.0

### Minor Changes

- f67bed1: A document page no longer goes blank when its host gives it a model: the document script keeps the code its chat writes its prompt with. Its bar at the top is a ribbon while a document is worked on, with every button the same height, and is shown and hidden from the editor's rail; while presenting it is a short row with its own hide button. `Workspace` takes `railToggles`, for something of the host's own to show and hide beside its panels, and `DeckEditor` and `ReportEditor` pass it on.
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
- 2193aba: A stable package's exports are chosen, not inherited. `@surfaces-ui/spec` and `@surfaces-ui/spec/react` now pass on `@surfaces-ui/document` and `@surfaces-ui/runtime` by a list of names in place of `export *`. Every name they passed on before is on the lists, so no import from `@surfaces-ui/spec` or `@surfaces-ui/spec/react` changes; a name added to `document` or `runtime` later is exported from `spec` only once it is listed there. Two exports that had a second home by accident lost it; change the import. The table is also in `docs/api-stability.md` ("Renamed in 0.15.0").
  
  - **`@surfaces-ui/spec/react`**: `siteLink` is no longer exported from this entry point. Import it from `@surfaces-ui/spec`, where it always was: `import { siteLink } from "@surfaces-ui/spec"`.
  - **`@surfaces-ui/icons`**: `@surfaces-ui/icons/icons/index` is no longer an entry point. It was a list of every icon that the pattern for single icons matched by accident. Import the icons from `@surfaces-ui/icons` (`import { undoIcon } from "@surfaces-ui/icons"`), or one from its own entry point (`@surfaces-ui/icons/icons/undo`), which work as before.
  
  `AppView`, `SurfaceView`, `DeckView`, `ReportView` and `CanvasView` keep their names in both `@surfaces-ui/runtime` and `@surfaces-ui/spec/react`. No CSS class, no catalog component and nothing an agent writes changed.
- 83de160: `Card` takes `tone` (`accent` or `quiet`), which fills the card to set it apart from the cards beside it: a stack of bands, a row where one option is the one to read first. Ordinary and quiet text are tested on both fills in every built-in theme, and a deck's PowerPoint file carries the fill.
  
  A deck's PowerPoint file now writes a row of words (on its own or inside a card) as each child's words side by side in the row's shares of the width, and a `Divider` as a line. Both were left as a dashed "not exported" outline before. In the page, a vertical `Divider` given room of its own is as tall as that room.
  
  The documents plugin gains a second skill, `document-brand-example`: a worked brand for an invented company, with a script that counts the colours and typefaces in an exported PowerPoint file.

### Patch Changes

- ef84592: Five first-view defects found in a blind design round are fixed. A field whose label already says "(required)" or ends in "*" no longer gets a second mark (`Form` fields, `TextField`, `Select`). A `NavBar` with one section draws a single bar with that section's pages in it. A button or badge placed straight in a site `Section` keeps its own width. A `PivotTable` row heading reads as words ("Engine program" for `engine_program`) unless it has a label. `<sf-badge>` in a page's own HTML stays on one line inside a flex row.
  
  Three defaults change. Red is no longer among the first four chart colours of any named order (Classic, Ink, Berry, Aurora, Moss), so a second series beside a target does not read as a warning; a saved theme holding an older order moves to the new one when read. The catalog's `DataGrid` no longer shows the query time or "Run again" (`queryInfo={false}` on the component, which keeps them by default). A loose field (`TextField`, `Select` and the rest) is at most as wide as a form, 40em.
  
  Two more fixes: a `FilterSelect` bar that is wider than its box becomes a select, and a grid column is wide enough for the heading it shows.
  
  A grid column with no width of its own now fits the values in its first rows and its heading, so short codes no longer take the room long names were cut short for. `FeatureGrid` fills its last row, and five, six or nine cards go three across so none is left alone. A loose field drawn in a surface keeps to 40em too.
  
  `catalogPrompt(catalog, { events })` writes the prompt for where the UI is drawn, as `validatePage`'s `events` already told the validator: with `[]` (a page drawn once, nobody listening) it says a control must run a function. `docs/catalog/page-prompt.md` and `docs/catalog/site/page-prompt.md` are that prompt for the two catalogs.
- Updated dependencies [f67bed1]
- Updated dependencies [1f7e793]
- Updated dependencies [dd94f11]
- Updated dependencies [2193aba]
- Updated dependencies [ef84592]
- Updated dependencies [bfd695c]
- Updated dependencies [83de160]
  - @surfaces-ui/components@0.15.0
  - @surfaces-ui/data@0.15.0
  - @surfaces-ui/document@0.15.0
  - @surfaces-ui/runtime@0.15.0
  - @surfaces-ui/tokens@0.15.0
  - @surfaces-ui/icons@0.15.0
  - @surfaces-ui/trace@0.15.0
  - @surfaces-ui/proto@0.15.0

## 0.14.0

### Minor Changes

- f247a7d: Four chart props, each in the catalog, and one CSS variable.
  
  - **`flag` on a reference line** (`references: [{ value: 900, label: "Target", flag: "above" }]`, or `"below"` for a floor): the bars or points past the line take the theme's danger colour, the legend names that colour, and a note under the chart lists them in words. With several series only the last one's marks are coloured.
  - **`orderBy`**: a column that gives the categories their order (a process's stages, sizes small to large). The engine sorts on it.
  - **`table`**: offers the chart's numbers as a table folded under it ("Show as table"), up to 200 rows.
  - **`valueLabels: "none"`**: leaves off the amounts a few bars otherwise carry.
  - **`--sf-chart-font-size`** (px or rem), set on or above a chart, sizes its axis labels, legend and amounts.
- 5ed07cf: The deck's chat says what answered. A `DeckAsk` may resolve with `{ text, model }` in place of the text alone, and `DeckChat` then writes "Answered by …" under that answer. A document in a Claude artifact shows what the host reports: the kind of model ("Claude, default model") when the host chose, since it gives no name then, and the model's own name when the page named one with the new `model` option of `mountDocument` and it answered.
  
  Saving a file while presenting works in a Claude artifact: the page leaves the whole screen first, so the host's confirmation can be seen, and stays in the presenting view.
- a4b806f: The deck, report and canvas editors are described as app components (`@surfaces-ui/spec/app-components`), so each has a page in the docs and is drawn live in the playground's Components area under Documents.
- 5e1091e: A deck or a report says what looks wrong on it, so an agent that cannot see the page can put it right.
  
  - `deckLayoutNotes(deck)` and `reportLayoutNotes(report)` (`@surfaces-ui/document`) read the document alone: words nearer than `LAYOUT_EDGE` to a slide's edge, two items with words one over the other, and words that stand in for words ("Lorem ipsum", "TODO", "[insert …]"; `isStandInText`). Each is a `LayoutNote`: the slide and its number, the item, and a sentence saying what to change. They are notes, not problems: `validateDeck` is unchanged and a document with notes is drawn, saved and exported.
  - `measureDeckLayout(root, deck)` (`@surfaces-ui/spec/react`) reads the slides as they are drawn under an element (the deck editor's list draws every one): words or a figure larger than their box or their layout holds come back as `cut-off` notes. `DeckView` marks each slide's element with `data-slide`.
  - The document page (`surfaces-document.js`) writes both to `status/main` as `layout`, beside `ok` and `problems`, about a second after a change. `ok` still means only that the records make a document that can be drawn.
  - **A document's PowerPoint and Word files are in its own theme.** `officeLook(request, host, mode)` (`@surfaces-ui/spec/pptx`) reads a document's `theme` as the colours, chart colours and typeface a file takes (`OFFICE_FONTS`: Arial, Calibri, Cambria or Courier New for a theme's four fonts), with no page to read them from. `deckToPptx` writes the chart colours after the first as the file's other accent colours, so a chart added in PowerPoint matches. The document page uses it for both files and for the pictures it takes of charts; before, a deck drawn in its own theme was saved in the page's colours, in Arial, with stock chart colours, and its chart pictures were always taken in dark mode. `status/main` gains `theme`: what the document's theme asked for and did not get.
  - **A person can choose a deck's or report's look.** `DeckEditor` ("Every slide") and `ReportEditor` gain a Look section (`DocumentTheme`): one of the themes, an accent colour and a typeface. `editDeck` and `editReport` take `{ op: "theme", theme? }`, the whole request replacing what was there, refused whole when a theme would refuse it (`checkedTheme`).
  - **A document can carry a brand's whole theme.** The document page reads `themes/<key>` records (`{ name, theme }`: a brand's light and dark colours, and optionally its font, radius, display face and chrome), which the document's `theme.preset` may then name; it is offered in the Look section and written into the PowerPoint and Word files. One that cannot be read, or whose words would not be readable, is left out and reported in `status/main`. `editDeck`, `editReport`, `checkedTheme` and `DocumentTheme` take a host's own `themes`.
  - Fixed: a surface, deck or report that names one of the host's own themes is redrawn in it when the host gains that theme after the first draw (`SurfaceTheme`); before, it stayed in the host's look until something else changed.
  - Fixed: the deck and report editors failed to draw for a document with no table, because the Data panel read a rename that nobody had started.
- d36f487: A document's data can be saved as an Excel workbook. `workbookToXlsx(tables, charts)` and `documentToXlsx(document, { rows })` (`@surfaces-ui/spec/xlsx`) write a sheet for each table with a table of Excel's own, a sheet for each plain chart with its numbers and a chart of Excel's own in the theme's colours, and a first sheet that lists them with the query each came from. In a document page, a deck and a report both have an "Excel" button.
- 67989cb: A page's reader no longer sees a developer's notice or a database's error in place of a table, chart or number.
  
  - **Changed: a component that depends on a choice nobody has made waits quietly.** A table, chart or number whose `filters` read a path nothing has written yet draws one plain line, its own `emptyMessage` or "Make a choice above to see this.", instead of "The filter on supplier_name has no value yet." The agent gets an `advice.filter` note saying which filter waits; filters that cannot be read are a plain line too, with the reason in `data-error`.
  - **Changed: a query that fails reads plainly.** Pages drawn by `SurfaceView` show the author's `errorMessage`, else "This could not be shown right now.", where the database's text used to be. The text goes to the agent as an `advice.query` note and stays in `data-error`. A test or host that read the database's text from the page must read `data-error`.
  - **Changed: one failure state for every data component** (`QueryFailure`, exported). A failed table, chart, number or pivot shows a plain sentence, a "Try again" button, and the engine's text under "What went wrong" (closed when the page gave an `errorMessage`, open when it did not), in the page's own type instead of red monospace. The other data components show the same without the button. A test that read the alert's whole text must read `.sf-failure-line` or `data-error`.
  - **New: `onError(message)` on the data components** (`DataMessages`), told the engine's text once for each failure.
  - **New: `turnText` lists `advice.*` notes apart from what the person did**, under "Notes on what you drew".
  - **New: a calculation written with aggregate calls works.** A chart measure `expression: "SUM(delay_days) / SUM(movements)"` with no `terms` was refused. It is now read as the same calculation with its terms named (`liftAggregateCalls` in `@surfaces-ui/data`).
- 825e1b0: A refused component says what would have been accepted.
  
  - **Changed: validation messages name what is allowed.** `validateComponent` and `validateMessage` used to pass on the validator's own words ("Invalid input", "Invalid option: expected one of …"). A wrong value now lists the allowed ones (`variant must be one of "h1", "h2", …`), a number out of range says its range (`pageSize must be an integer from 1 to 100.`), a missing prop says what to give, and an unknown key lists the keys the component takes and the closest match (`"varient" is probably "variant"`). Messages written by hand on a schema are unchanged. Code that matched the old wording must match the new.
- 7181eae: A page with no agent can say so when it is checked: `validatePage(page, catalog, { events: [] })` reports every control that only sends an event, since pressing it would do nothing, and says to run `setValue` in its place. Pass the names your host handles to allow those. `unheardEvents(components, heard)` is the same check for a host that reads A2UI messages itself. Without `events`, nothing changes.
- a84eab4: A report or a dashboard becomes a deck in one call. `deckFromReport(report)` and `deckFromPage(page)` set what is already written out as slides: the title on an opening slide, a row of `Stat` numbers as a slide of tiles, each chart or table as a figure slide with the words before it beside it, and a part that is only words as a slide of points. The deck is a `DeckDocument` like any other, so it opens in the deck editor and its charts are charts in the PowerPoint file. In a document page, a report has two new buttons: "Slides" saves that PowerPoint file and "Deck" saves the deck to go on working on.
- 779e32b: A select filter for a page, and an editor a keyboard can scroll. `FilterSelect` is a labelled choice of one column's values (a select, a bar of up to six with `display: "segmented"`, or chips with `multiple`) that writes an `eq` or `in` filter into a page's shared filter list, beside `FilterSearch` and `DateRangePicker`; the choices are `options` or the column's distinct values read by the database, and `words` shows codes as words. A catalog component can check props together with `refine`. An SQL or code editor whose text is taller or wider than its box is now a keyboard stop, so what is out of view can be reached without a mouse.
- 8830018: A shorter prompt for agents that build pages, and a search box. The generated page prompt (`docs/catalog/agent-prompt.md`) is now less than half its size: it writes the components a page, report or dashboard is made of in full (`pageAnalyticsComponents`), lists the rest by one line for the `component_docs` tool, and says a prop line once when three or more components share it (`sharedProps`, on by default in `catalogPrompt`). Every component in full is in `agent-prompt-full.md`. `FilterSearch` is a labelled search box over one text column that writes a `contains` filter into a page's shared filter list (`withTextFilter` and `textOfFilters` in `@surfaces-ui/data`). A `Row` child that is not drawn no longer keeps its share of the width.
- bf78118: A smaller page prompt for an agent that can look a component up.
  
  - **`corePageAnalyticsComponents`**: `pageAnalyticsComponents` without nine specialist components (`specialistPageComponents`: MetricTree, CohortGrid, SmallMultiples, TreeTable, GeoMap, DecisionCard, StepFlow, Masthead, SideNav). Pass it as `catalogPrompt(catalog, { components })` when the agent has the `component_docs` tool (`componentDocsTool` in `@surfaces-ui/agent`): the nine are then listed by one line each and read when a page needs one. The prompt is about a fifth shorter (`docs/catalog/agent-prompt-core.md`).
  - An agent with no such tool keeps `pageAnalyticsComponents`, which is unchanged.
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

### Patch Changes

- ab8bdf4: The `DeckEditor` component page now says that `ask` may answer with `{ text, model }`, so the chat names the model under a reply.
- cda555e: Small clean-ups found by a linter, with no change to what anything does or looks like: imports nothing used are gone, and the stylesheet rule for a pill (`.sf-pill`) no longer sets its least height twice (the second, which already won, is kept).
- 4e972bc: Two fixes to themes.
  
  - **The Broadsheet and Atlas looks get the muted chart colours they ask for.** Their charts were drawn in the full tested colours and opened with an orange, because too few quiet hues stood apart from a quiet accent (a brass, a salmon). A quiet hue may now be a little deeper or paler beside such an accent, still 3:1 on the theme's surfaces and still passing every series check, so both looks lead with their own accent, and so do `muted` and `ink` on every built-in theme with a coloured accent. Themes whose tone already applied keep the colours they had. A theme whose accent is a grey (Mono, High contrast) has no colour to lead with: a `chartTone` in a request is now reported in `problems` and the theme keeps its charts, where before it was given another theme's colours with nothing said. `chartColorsLedBy` answers with nothing where `chartColorsFrom` falls back.
  - **An accent too faint for a background is still moved until it can be seen, and now says so.** `applyThemeRequest` adds to `problems` that the accent was too faint against the light or dark background and names the colour used in its place (white on Ink: `#8F8F8F` in light, white kept in dark), and lists the entry in a new `adjusted`, which sets what was changed apart from what was refused. It is shown wherever theme problems are: above a surface, page, deck or report, beside a `ThemeSwitch`, in an office file's `officeLook().problems`, in a document page's `status/main`, and under the accent box of a document's Look section. A theme edit with such an accent is kept, not refused (`checkedTheme` gives `adjusted`).
- 6f69860: A deck's PowerPoint file keeps its facts, its links and its tables' columns.
  
  - **Facts and links are text.** A `KeyValue` and a `Link` on a slide, alone or in a `Column` with other words, are written as text. Where no picture of them could be taken, as in a Claude artifact, the whole column was a dashed box reading "Column (not exported)".
  - **A table has the grid's own columns.** `columns.order`, `hidden`, `labels` and `widths` are followed: the file had every column in the query's order, equally wide, under its raw name ("Ms" for a column labelled "Median milliseconds").
  - A column with no number in it is set to the left. An empty one was set to the right as if it held numbers.
- 85f6fbc: Shorter catalog entries for Chart, Row, DateRangePicker and FilterSelect, and a shorter padding note: the same rules in fewer words, about 1,900 characters off the page prompt.
- Updated dependencies [c3d287a]
- Updated dependencies [f247a7d]
- Updated dependencies [9f462e1]
- Updated dependencies [4b83917]
- Updated dependencies [1c4d792]
- Updated dependencies [5e1091e]
- Updated dependencies [779e32b]
- Updated dependencies [cda555e]
- Updated dependencies [4e972bc]
- Updated dependencies [864fc2c]
- Updated dependencies [a4b806f]
- Updated dependencies [983bc95]
- Updated dependencies [67989cb]
- Updated dependencies [825e1b0]
- Updated dependencies [7181eae]
- Updated dependencies [779e32b]
- Updated dependencies [8830018]
- Updated dependencies [8031be5]
- Updated dependencies [7726dae]
- Updated dependencies [abc529e]
- Updated dependencies [f9730d9]
- Updated dependencies [a6b24ee]
- Updated dependencies [2c115d9]
- Updated dependencies [9a1925e]
  - @surfaces-ui/tokens@0.14.0
  - @surfaces-ui/components@0.14.0
  - @surfaces-ui/data@0.14.0
  - @surfaces-ui/document@0.14.0
  - @surfaces-ui/runtime@0.14.0
  - @surfaces-ui/icons@0.14.0
  - @surfaces-ui/trace@0.14.0
  - @surfaces-ui/proto@0.14.0

## 0.13.0

### Minor Changes

- d89808b: The deck editor has a toolbar above the slide (Previous, Next, Undo, Redo and the host's controls), and its slides are listed down the left as thumbnails: each slide drawn whole and scaled to the list. What every slide carries is a panel of its own. `DeckView` takes `bar` (`"bottom"`, `"top"` or `"none"`) to say where its controls go. The canvas grid is fainter.
- 810216a: A document's data is easier to change. The Data panel has a grid of a table's own rows to type in (cells, column names, rows and columns added and removed), cells copied from a spreadsheet paste in from the cell in hand, pasted into a column's name they bring their headings, and "New table" starts an empty one (`cellFromText`, `setRowCell`, `addRow`, `removeRow`, `addColumn`, `removeColumn`, `renameColumn`, `pasteCells`). The deck's chat is shown the tables and may add, replace or remove one (`DeckChat` takes `data` and `onData`; `deckEditPrompt` takes `data`, `deckEditRequest` the tables, and `parseDeckEdits` answers with `data` too). `mountDocument` takes `sources`, so a table can be read, and read again, from a database through the viewer's connector (`connectorQuery`). A page lists the connectors it was granted and offers each without being named them, and where none is granted the Data panel says how to have one connected (`noSource` on `DataPanel`, `DeckEditor` and `ReportEditor`). `connectorQuery` reads any connector that answers with data: one with no tool that takes SQL has the host's model choose a granted tool for the request, and an answer in an unknown form is read from the longest list of records in it or from where the model says the rows are (`findRecords`, `rowsAt`), the values always the connector's own.
- c1b5e7d: `Workspace` can show a column's panels one at a time. A layout's `oneAtATime` puts the open panel of each column alone at full height, and the rail brings another forward in its place. It is the host's choice: the rail has no switch for it, and `showOneAtATime` turns it on or off in a layout a host holds. The deck and report editors now show their panels one at a time.

### Patch Changes

- d092b8f: Add `surfaces-document.js` to `@surfaces-ui/page`: `surfaces.mountDocument(element, file, { host })` draws a deck or a report to work on, with its editor, a presenting view and its files. With a host that keeps records (a Claude artifact) the document is kept a record for each slide or block, so a person's change and an agent's are each one small write. `DeckEditor` takes `print={false}` for a host whose pages cannot print.
  
  The new `surfaces-documents` plugin publishes a document this way from Claude.
- Updated dependencies [d89808b]
- Updated dependencies [810216a]
- Updated dependencies [c1b5e7d]
  - @surfaces-ui/runtime@0.13.0
  - @surfaces-ui/components@0.13.0
  - @surfaces-ui/document@0.13.0
  - @surfaces-ui/data@0.13.0
  - @surfaces-ui/icons@0.13.0
  - @surfaces-ui/proto@0.13.0
  - @surfaces-ui/tokens@0.13.0
  - @surfaces-ui/trace@0.13.0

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
- 721a273: A theme's charts can lead with its own accent (`chartColorsFrom` in tokens; the page script uses it for a theme given with no `charts`), and the catalog's `Chart` takes `splitSlots`, so a value of `splitBy` keeps one of the theme's series colours in every chart.
  
  A figure without its card, and chart colours that follow a theme's accent. `Metric` and the catalog's `Stat` take `plain`, which draws the label and the number alone for a page that lays its own figures out; `--sf-figure-size` sizes the number. `chartColorsNear(accent)` gives the tested series order that leads with an accent's hue, and the page script uses it for a theme passed with no `charts`.
  
  A table without its box, and a figure in a page's own face. `DataGrid` takes `plain` (a catalog prop too): rules alone, with no outer edge, no filled header or footer, no striped rows and no query time, for a page that sets its own tables out. `--sf-figure-font` and `--sf-figure-weight` set the face and weight of a `Metric`'s or `Stat`'s number, beside `--sf-figure-size`.
  
  A look in the theme. A theme takes `display`, a named face for headings and headline figures (`didone`, `grotesque`, `condensed`, `old-style`, `mono`, or `body` for the theme's own font), and `chrome`: `panes` gives each figure, card and table its box, `rules` draws them with lines alone. Both are in a theme request, so a page's `theme`, a surface's `surfaces_theme` and `ThemeSwitch` take them, and `ThemePicker` offers them.
  
  Quieter charts, a data face and outlined chrome. `chartColorsFrom(theme, tone)` takes a tone for the colours beside the accent: `muted` (the tested hues at six tenths of their strength) or `ink` (greys of the text first); each set is checked as the full one is and holds about four colours. A theme request takes it as `chartTone`, and the page script on a theme with no `charts`. A theme takes `dataFace: "display"`, which sets a figure's label, a table's headings and cells and a chart's axis and legend text in the display face (`--sf-font-data`), and `chrome: "outlines"`, a hairline box with square corners and no fill round each figure, card and table.
  
  Five looks as built-in themes: `Broadsheet`, `Swiss`, `Zine`, `Atlas` and `Logbook` (`lookPresets`; `builtInThemes` is the presets and the looks). Each is chosen by name wherever a preset is: `presetByName`, a theme request's `preset`, `ThemeSwitch`, the page script's `theme`, and `ThemePicker`, which also gains controls for the data face and the chart tone. `docs/looks.md` explains what a look is and how to write one.
  
  `Masthead` and `SectionHead`: a page's furniture as components, in the layout of a look (`plain`, `broadsheet`, `swiss`, `zine`, `atlas`, `logbook`), following the theme's look when no `layout` is given. Both are in the basics catalog, so an agent's surface, a page document and a plain page (`<sf-masthead>`, `<sf-section-head>`) can have them.
  
  `toElements` (`@surfaces-ui/document`) writes components as the tags `defineElements` draws; each component's generated docs page ends with its tag, and `docs/html-elements.md` is the guide to custom pages in plain HTML.

### Patch Changes

- Updated dependencies [b68e5b0]
- Updated dependencies [5d074d3]
- Updated dependencies [721a273]
  - @surfaces-ui/document@0.12.0
  - @surfaces-ui/components@0.12.0
  - @surfaces-ui/tokens@0.12.0
  - @surfaces-ui/runtime@0.12.0
  - @surfaces-ui/icons@0.12.0
  - @surfaces-ui/data@0.12.0
  - @surfaces-ui/proto@0.12.0
  - @surfaces-ui/trace@0.12.0

## 0.11.2

### Patch Changes

- @surfaces-ui/components@0.11.2
  - @surfaces-ui/data@0.11.2
  - @surfaces-ui/document@0.11.2
  - @surfaces-ui/icons@0.11.2
  - @surfaces-ui/proto@0.11.2
  - @surfaces-ui/runtime@0.11.2
  - @surfaces-ui/tokens@0.11.2
  - @surfaces-ui/trace@0.11.2

## 0.11.1

### Patch Changes

- Updated dependencies [040f0d2]
  - @surfaces-ui/components@0.11.1
  - @surfaces-ui/data@0.11.1
  - @surfaces-ui/document@0.11.1
  - @surfaces-ui/icons@0.11.1
  - @surfaces-ui/proto@0.11.1
  - @surfaces-ui/runtime@0.11.1
  - @surfaces-ui/tokens@0.11.1
  - @surfaces-ui/trace@0.11.1

## 0.11.0

### Minor Changes

- b5a849a: An agent can ask a person for something without stopping its run, and trees, files and tree tables can show which rows can be picked.
  
  - **`AskCard` and `AskPointer`.** One card for every way an agent or a step of a run asks a person for something: a written answer, a choice, a file, a connector, an approval of held SQL or a review of a result. Each kind answers through one `onAnswer({ kind, action, ... })`, and in the catalog through one `answer` event. While the answer is sent, only the button pressed shows progress and the others wait; once sent, the card shows what was answered. SQL too long for the card is cut short with "Review the full SQL", and approving happens in that view. A file is handed to the host and never uploaded by the card. `asker` is optional, so the card names no agent when there is none. `AskPointer` is a line in a thread that points back to a question still waiting and takes the person to it.
  - **Pick rows by check mark.** `ObjectBrowser`, `FileBrowser` and `TreeTable` take `checkboxes`, off by default: a check mark on each row that can be picked, pressed to add or remove it (Ctrl or ⌘ click, Shift click and Space still work). `TreeTable` gains `selected`, `defaultSelected` and `onSelectedChange`. All three take `checkboxes` in the catalog too, and a `TreeTable`'s picks come back as its `selected` control.
  - **Query artifacts show their rows.** In a chat's Artifacts panel, an opened query shows its first rows under its SQL, read-only and paged in SQL. `ArtifactList` takes `sourceId`, and `AnalyticsChat` passes its source.
  - **`DataProfile` tooltips.** A histogram bar shows its range, rows and share on hover. The quartile band and the filled meter have tooltips too. The histogram takes focus, and the arrow keys step through its bars, which are read aloud.
  - **Tab and segment tracks match their card.** A new token, `--sf-color-track`, is drawn from the card's colour rather than the page's. A tab bar on a card in a theme whose page and cards differ in hue no longer sits in a grey strip.
  - **Smaller fixes.** `Button` honours an `aria-disabled` it is given: it is drawn disabled, a press does nothing, and it keeps focus. `Dialog` and `ConfirmDialog` stay centred under a host's CSS reset that takes away the browser's `margin: auto`.

### Patch Changes

- Updated dependencies [b5a849a]
  - @surfaces-ui/components@0.11.0
  - @surfaces-ui/tokens@0.11.0
  - @surfaces-ui/document@0.11.0
  - @surfaces-ui/icons@0.11.0
  - @surfaces-ui/runtime@0.11.0
  - @surfaces-ui/data@0.11.0
  - @surfaces-ui/proto@0.11.0
  - @surfaces-ui/trace@0.11.0

## 0.10.0

### Minor Changes

- 757b31b: Alerts on a number. A rule is one summarised number from a read-only query held against a limit: above it, below it, or outside a range. `alerts.proto` is the contract (`AlertService`), `Alerts` the interface a team implements, `checkAlert(rule, dataSource)` the plain function a backend calls from its own scheduler, and `memoryAlerts` the reference for tests and demos. `AlertList` shows each alert's state, last value, since when and how its last checks went, with check now, mute, "Tell me" and delete; `AlertEditor` writes or changes one and can try it before saving. Both are catalog components, so an agent can propose an alert for a person to save. The library schedules nothing and sends nothing: your backend runs the checks and tells the subscribers.
- 757b31b: New components: `Breadcrumbs` (with a menu to switch to a sibling level), `Accordion`, `Avatar` and `AvatarGroup`; `DataProfile` (every column's fill, distinct values, range and distribution), `BoxPlot`, `CorrelationMatrix`, `TableCompare` (what changed between two sets of rows) and `DataFreshness`; `QueryHistory` and `QueryParameters` (`findParameters`, `bindParameters`).
  
  `DataGrid` pins columns (`columns.pinned`, and "Pin column" in the header menu), marks cells or rows by rule (`rules`) and draws bars behind numbers (`bars`), and opens a cell's whole value or a row to read (double click, Space, or the cell menu; `detail={false}` turns it off). `Chart` draws reference lines (`references`) and `Metric` compares its number with another set of rows (`compare`). The catalog's `DataGrid`, `QueryResult`, `Chart` and `Metric` take the same props.
- 757b31b: Add `CohortGrid`, how groups that began at different times hold up over the periods after (retention by signup month), and `MetricTree`, a headline number broken into the numbers that drive it, each saying how far it moved. `Chart` takes `band`, the range its first measure was expected to stay in, read from two columns of its query: a strip behind the measure, a ring round each point outside it, and those points named beneath the chart. All three are in the analytics catalog, so an agent can draw them.
  
  `DataFreshness`'s card now has the theme's rounded corners; it named a radius that does not exist and was drawn square.
- 757b31b: Column-level lineage. `lineage.proto` is the contract (`LineageService.GetColumnLineage`): tables and the edges between their columns, each saying how one is made from the other (copied, computed, summarised, or only choosing the rows) and the expression where the backend has it. `Lineage` is the interface a team implements; `traceColumns` and `sliceColumnLineage` are the walk as plain functions, and `memoryLineage` the reference for tests and demos. `ColumnLineage` draws tables as cards of their columns with a line from each column to every column made from it; choosing a column lights what it is made from and what it feeds, says so in a sentence and lists the links in a table. `ColumnLineageView` reads the same from the backend. Both are catalog components. The library works no lineage out and parses no SQL: your backend answers from what it already knows.
  
  A diagram that cannot shrink enough to fit its box (`usePanZoom` with a `min`) now starts at its start, where it was centred with both ends cut off.
- 757b31b: Add `QualityScorecard`, data quality over time: every check of every dataset with how it stands now, how long it has stood that way and how it went in each of the last runs, failing checks first, with what began failing and what recovered in the latest run. `PipelineQuality` reads the same from a `Pipelines` backend's own runs (`getPipeline` and `listRuns`; no new call for a backend to implement), and `qualityOf(pipeline, runs)` gives the scorecard's data from them. Both are in the analytics catalog.
- 757b31b: A JSON editor that knows a catalog: `CodeEditor` takes `schema` for JSON, offers the keys and values that fit with their descriptions, shows a key's description on hover, and marks what does not fit with the name probably meant. `catalogEditorSchema(catalog, "page" | "components" | "component")` gives the schema for a catalog's components and pages; `jsonSchemaProblems` checks a text outside an editor. A host's `problems` are no longer cleared when JSON's own checks run.
- 757b31b: `SideNav` collapses to a strip of icons instead of a menu button. A mouse over the strip, or the keyboard in it, opens it over the page, which does not move; it folds again when the pointer leaves, on Escape, or on a press elsewhere. "Keep open" and "Collapse" at its foot replace the pin at its top, and under 40rem that button opens and closes it. Items take `count` and `countOf`, one with no `icon` shows its first letter, and `footerItems` and `mark` are new; the catalog's `SideNav` takes `icon`, `count`, `countOf` and `footerItems` too. Existing props work as before.
  
  What changes for an app that already uses it: not pinned, it takes 3.5rem beside the page where it took a button's width; it no longer opens as a modal dialog with a dimmed page, a close button and held focus; `header` and `footer` are hidden while it is folded, and a `header` gets a mark before it. `drawerBox`, `stageBox`, `SIDENAV_LEAST` and `NavBox` are removed, since nothing is placed over the window any more, and the buttons named "Show … navigation", "Close … navigation" and "Fold away" are gone.
- 757b31b: Add `Calendar` and `DateField`, a month of days drawn with the theme, and use them in place of the browser's date box: `DateRangePicker` now offers fixed days as "Custom", pressed on the calendar or typed, and `FilterBar`'s date value is a `DateField`. `TreeTable` scrolls past `height` and draws only the rows in view (`height`, `rowHeight`). `GeoMap` takes shapes that are already drawn flat (`projected`) and a `map` a host offers by name through `MapShapesProvider`. `SmallMultiples` draws `scatter` as well as `line`, `bar` and `area`. All five send `onContext` notes, and `SmallMultiples`, `GeoMap`, `DateRangePicker`, `ExportButton` and `TreeTable` are in the analytics catalog, so an agent can draw them.
  
  A `DateRangePicker` no longer has the two date boxes it had: code that looked for them by their type finds text fields labelled From and To under "Custom".

### Patch Changes

- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [10cd223]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
  - @surfaces-ui/proto@0.10.0
  - @surfaces-ui/data@0.10.0
  - @surfaces-ui/components@0.10.0
  - @surfaces-ui/document@0.10.0
  - @surfaces-ui/icons@0.10.0
  - @surfaces-ui/trace@0.10.0
  - @surfaces-ui/runtime@0.10.0
  - @surfaces-ui/tokens@0.10.0

## 0.9.0

### Minor Changes

- d74204c: Three things for a host that draws a prototype or a product as an app (`AppView`):
  
  - A `SideNav` item's `href` may be a route of the app (`/orders`), as a `Link`'s `url` may. Inside an app it opens in place; `validateApp` reports one that goes to no route. A catalog says where its own components hold an address with `links` on a component's definition. `SideNav`'s `onSelect` is now also given the click.
  - `navigate` may carry values the app keeps in the address: a name in `values` that is not in the route's brackets and is declared in `state` with `keep: "url"` is set as the app goes there (`{ "to": "/orders", "values": { "region": { "@path": "/@event/value" } } }` opens `/orders?region=South`). This is how a chart's bar opens another page filtered to it. `validateApp` refuses any other extra name, and says why.
  - `AppView` takes `pageClassName({ route, page })`: a class for the page on show, put on its surface's box inside the page's theme.

### Patch Changes

- ce3071d: Everyday controls for apps that are not only data screens: `Button`, `Dialog`, `TextField`, `Select`, `Checkbox`, `Switch`, `MenuButton` (with `MenuOption` and `MenuGroup`), `Notice`, `Tooltip`, `ChoiceCards`, `ChipGroup`, `PermissionPrompt`, `ToastProvider` with `useToast`, and `DiffView` (with `diffLines` and `parseUnifiedDiff`). `Popover` takes `icon`, `iconOnly` and `quiet`; a `SideNav` item takes an `icon`. A `Chart` given `chosen` outlines its chosen bars and names them beneath, and a catalog `Chart` with `select` does so by itself.
- Updated dependencies [d74204c]
- Updated dependencies [ec6f194]
- Updated dependencies [ce3071d]
- Updated dependencies [5deca7b]
- Updated dependencies [cb4b02e]
- Updated dependencies [a10d225]
- Updated dependencies [c673757]
  - @surfaces-ui/document@0.9.0
  - @surfaces-ui/runtime@0.9.0
  - @surfaces-ui/components@0.9.0
  - @surfaces-ui/data@0.9.0
  - @surfaces-ui/trace@0.9.0
  - @surfaces-ui/icons@0.9.0
  - @surfaces-ui/proto@0.9.0
  - @surfaces-ui/tokens@0.9.0

## 0.8.0

### Minor Changes

- 78729a3: Apps as documents. `AppDocument` holds a whole app: pages on routes ("/orders/[id]"), values every page shares at `/app` (kept in the address or the tab's storage when declared so), and navigation. `parseApp` and `validateApp` check it, including every `navigate`, link and binding against the routes and declared values. `AppView` (`@surfaces-ui/spec/react`) runs one under any router, and `mountApp` (`@surfaces-ui/page`) runs one from a plain HTML page with hash routing. A `DataGrid` with `rowKey` and an `action` opens a row (its key at `/@event/key`), a filter value may be a binding such as `/@route/id`, `navigate` fills a route's brackets from its values, and a `Link` to a path opens in place inside an app. Route parsing moved from `@surfaces-ui/next` to `@surfaces-ui/spec`; `next` exports the same names.
- 3a576da: Generate whole apps. `appAgentPrompt` tells a model how to write an `AppDocument`, and `appTool` (`write_app`) returns `validateApp`'s problems to the model in the same turn. App documents take slot pages the host draws (`slots`), and `AppView` takes `navFooter` and `onPage`. `useHashLocation` routes an app with no router. `create-surfaces` now writes the app as one document, `src/app.json`, with a single shell, `src/main.tsx`.
- bf760bb: `pageMessages` sends a whole page as one `createSurface` carrying its components and data, as A2UI v1.0 allows, where it sent `createSurface`, `updateComponents` and `updateDataModel`. Any A2UI v1.0 renderer draws the same surface. The agent prompt (`catalogPrompt`) and the `render_surface` tool now ask for a new surface in one `createSurface` and, after that, only what changed, never the whole surface again. Over the 30 sample starter pages a whole page is about 6% fewer tokens; a change to a dashboard is about a thirteenth of resending it.
- 4dbc4fa: A button in an app document can change data. `run` is a new action function: it names an operation the server defines and gives it arguments, with `matching` (every row a data component's query matches) and `then` (a `navigate` or `setValue` once it is done). An app lists the operations it runs in `operations`, and `validateApp(app, catalog, options)` checks every `run`, against the server's definitions when given them (`appOperationChecks` in `@surfaces-ui/spec`). `AppView` takes `operations` (any `Operations`: `memoryOperations`, a client over `fetch` to your own route, the Connect client) and does the rest: one press is one request, the button says it is working, a value the server refuses is said beside its field, an operation that needs approval asks in a dialog after the digest of what it shows has been recomputed (with a word to type when it cannot be undone), a partial run shows what was left alone, data components on the sources the operation `refreshes` read again, and how it went is at `/@run/<component id>`. `operationRunner` does the same for a surface outside an app, and `mountApp` takes `operations` and `operationDefinitions`. `appAgentPrompt(catalog, { operations })` lists the operations an agent may use. `ConfirmDialog` takes `typedWord` and `reason`, and `useConfirm` gives `ask`. `SurfaceView`'s `onAction` is given a second argument for an action with something to run later. `CONFIRM_WORD` and `needsTypedConfirmation` moved to `@surfaces-ui/data`; `@surfaces-ui/agent` still exports them.
- 0073994: Two new packages for teams with their own component library. `@surfaces-ui/document` is the documents with no React and no components: `defineCatalog`, the A2UI surface model, page and app documents with their validation, and the agent prompts. `@surfaces-ui/runtime` draws them in React with your renderers (`SurfaceView`, `AppView`, `useHashLocation`), and takes the theme, images and navigation as slots (`themeScope`, `imageScope`, `nav`). `@surfaces-ui/spec` is built on both and re-exports them, so every import from `@surfaces-ui/spec` and `@surfaces-ui/spec/react` works as before. `catalogPrompt` and `appAgentPrompt` leave out rules about components a catalog does not have, and `appAgentPrompt` takes an `example`.
- c238a23: `PromptReveal` now plays once by default and stops on the answer, with a Replay button in place of Pause. Pass `loop` (or `loop: true` in the site catalog) to keep the old behaviour: it starts again after a pause and has a Pause button.
- 1343077: A page about one record, and a form that saves it. A `PageDocument` takes `record` (`{ sourceId, sql, key: { column, value } }`): one read-only query, read once for every component on the page and laid at `/@record/page`. The row is never in the page's data, so `onDataChange` and an agent's turn never hold it. `RecordForm` (`@surfaces-ui/components`, and a catalog component) shows one record and saves it by running an operation the server defines: its fields are that operation's arguments, the draft holds only what changed, a value the server refuses is said beside its field and several are listed above the fields, a save over someone else's change is refused with what was typed kept, and with no `recordKey` it creates a record and can move to its page. `AppView` asks before leaving changes that are not saved (`leave` for a dialog of your own), reads a page's record through `readRecord` (`recordReader(dataSource)`), and takes `operationDefinitions` so a server render has the form's fields.
  
  `appCatalog` and `appRenderers` (`@surfaces-ui/spec`) are the basics and the record components with no charts, for apps about records; `analyticsCatalog` lists the record components too, and `siteComponents` is the site's own set for `extendCatalog(appCatalog, …)`. `validatePage` checks a `record`'s shape and every binding to `/@record`; `validateApp` holds a form's `save` to what a `run` is (a catalog names such props with `runs`); `validateAppData` checks a record's key and the columns a page binds to. For a host with its own components, `@surfaces-ui/runtime` has `useRecord`, `useRecordSlot`, `useUnsavedChanges`, `useOperationDefinition`, `records` on `SurfaceView` and `getData` for a renderer.
  
  `surfaces-page.js` is 9 KB larger gzipped (408 KB), and its budget is now 410 KB.
- 0fa3ad7: Two catalog functions a control runs with no host code: `setValue` (`{ path, value }`, `value` may be a binding) writes into the surface's data model, so a multi-step form or a wizard moves between its steps by itself, and `navigate` (`{ to, values? }`) asks the host for a path of this app with a `navigate` event, refusing any other address. When the control that ran `setValue` is hidden by the change, focus moves to the first control the change showed.
- 0fa3ad7: A smaller agent prompt. `catalogPrompt` and `surfaceAgentPrompt` take `components`: those are written in full and the rest of the catalog is listed with one sentence each. `componentDocs(catalog, names)` writes the rest on demand, and `componentDocsTool` in `@surfaces-ui/agent` gives it to a model as the read-only `component_docs` tool. `commonAnalyticsComponents` is a default set (19 of the analytics catalog's 70); with it the repo's agent prompt is about 42% of its full size. The app `create-surfaces` writes uses both.
- 6fef942: Check a generated app against the real data. `validateAppData(app, catalog, dataSource)` reports a `sourceId` that is not a source, SQL that fails (with the backend's message and position) and a column a component names that its query does not have: a filter's, a sort's, a grid's `rowKey`, a chart's fields, a `RowList` row's relative paths. Each distinct statement runs once for its column names and no row is read. A component definition takes `query` to say where its source, SQL and column names are; the analytics catalog's data components declare it. `appTool`'s `check` may return a promise, so `write_app` gives a model the wrong column in the same turn. The `create-surfaces` shell runs the check while developing.

### Patch Changes

- 7e1d7c6: An input the app emptied (a run's `then` clearing a note box) no longer says "is required" as if the person had left it empty. `useInputCheck` gives `restart` for your own renderers. Status colours (success, warning, danger, info) now read at 4.5:1 on the raised surface too, so an error inside a dialog meets WCAG AA in every preset; before, the danger red in a dark dialog was 3.7:1.
- 53737b8: Fixes from the first live run of models writing whole apps. `appAgentPrompt` now says that only a string, number or boolean can be kept in the address (a filter list takes `session`), that a data component's `height` is in pixels and 160 at the least, and that an app only reads data. Every number in a catalog prompt states its range (`height`: "integer, 160 to 1200"), and the refusals for a height out of range and for a list kept in the address say how to correct them.
- 071e6f0: An agent writing an app is now told what each operation argument takes: the choices of a choice, a whole number, bounds and lengths, so it offers a status as a pick list rather than a text box. After a bulk run, the receipt lists the rows left alone by reason with at most ten keys each, says "Nothing changed" when no row changed (a new `none` outcome on `ActionReceipt`), and goes away without running `then` when the person moves to another page.
  
  Two fixes found by drawing apps with shadcn/ui: an operation argument bound to a value the page does not hold is left out of the request, so the server says it is required instead of the page saying the operation could not be reached; and a `number` value in app state takes what a person types into a text box ("1042"), where every keystroke used to be dropped.
- Updated dependencies [1caf80d]
- Updated dependencies [7e1d7c6]
- Updated dependencies [78729a3]
- Updated dependencies [278dbe8]
- Updated dependencies [071e6f0]
- Updated dependencies [4dbc4fa]
- Updated dependencies [f37363d]
- Updated dependencies [0073994]
- Updated dependencies [c238a23]
- Updated dependencies [1343077]
- Updated dependencies [9c40154]
- Updated dependencies [6fef942]
  - @surfaces-ui/data@0.8.0
  - @surfaces-ui/runtime@0.8.0
  - @surfaces-ui/tokens@0.8.0
  - @surfaces-ui/components@0.8.0
  - @surfaces-ui/document@0.8.0
  - @surfaces-ui/proto@0.8.0
  - @surfaces-ui/trace@0.8.0
  - @surfaces-ui/icons@0.8.0

## 0.7.0

### Minor Changes

- 186f433: **Behaviour change: Arrange's drop targets are steady, and a column is made only where it is dropped.** Dragging a component with `useArrange` used to guess from how long the pointer rested: resting at the edge of a stacked element put two side by side, and resting at the page's edge turned the whole page side by side, with a thin line that vanished in gaps. Now where a drag lands is worked out from where things are drawn (`dropTarget`, `besideAt`, `halfOf` in `@surfaces-ui/spec`: pure, on `DropBox`es), so every spot has an answer, the same spot gives the same answer whatever path the pointer took (with a small hold near a boundary so it does not flicker), and nothing changes by resting. A column beside something comes only from the bars at its sides, marked while dragging, and only where it will be drawn side by side: the stylesheet decides, read from a hidden `.sf-a2-grid` of two put where the element is (`measurePair`, `measureDrop`, `aimDrop`), and the half the new column takes is drawn before the drop, at the width it will have. In a Row or Grid cell the sides put the row in order when the dragged element comes from that row, and otherwise leave room for a column in the cell. The marks (`ArrangeMarks`, drawn by `useArrange`) are a line about a gap's smallest step thick the width of what is there, the receiving container outlined, side bars, the half, and words by the pointer naming the place, with forced-colours and reduced-motion rules; they are a fixed layer, so starting a drag never moves the page. A page that lays out across (a Row or Grid root) gets bands above and below everything (`pageEndMessages`, `arrange.toPageEnd(id, "above" | "below")`), and a drag carried by a host (a component dragged in from a panel) uses `arrange.drag.start / move / end` and `dropMessages`. A Grid that `besideMessages` makes carries the `surfaces_beside` extension (`isMadeBeside`), and any move that leaves it with one child, where it had two or more, takes it off again and puts that child in its place (never one marked `surfaces_locked` or one a person made; grids made before this are not tidied). A right-to-left page counts its places from the right.
  
  Removed from `@surfaces-ui/spec`: `BESIDE_HOLD`, `BESIDE_EDGE`, `PAGE_EDGE`, `pageEdge`, `landing`, `drawnAcross` and `receiverOf`; `receivingContainer(target)` now takes a `DropTarget`. Resting at the page's edge no longer makes a column: `arrange.toPageSide(id, side)` stays for a host to offer. The `.sf-arrange-insert` and `.sf-arrange-inside` classes are gone from `@surfaces-ui/components/styles.css`; the marks are `.sf-arrange-mark-*`.
  
  A drop above or below the surface in its scrolling area is its first or last place, and within 24 px of its sides is on it; farther out it lands nowhere. Components inside a Button have no frame of their own (a frame's bar holds buttons, which a button cannot hold): the Button is moved as a whole.
  
  An empty Row, Column or Grid, a Card's own stack included, has room (about 40 px) for as long as a person is arranging, so it can be dropped into and starting a drag moves nothing; aimed at, it is filled (`DropTarget.empty`, and `DropBox.room` is what is marked). It replaces the strip that gave an empty container its room.
  
  Putting something above or below everything keeps a Row, Column or Grid a person made when that empties it; only a Grid that a drop made is taken off.
  
  The words by the pointer and the chip name a component by its kind and what it shows (Text “Welcome back”), or its kind and id where it shows nothing to call it by (`componentLabel`, `componentName`). `kindName` changes the kind and `dropWords` all of the words.
  
  The marks and the chip (`ArrangeMarks`, `ArrangeGhost`) are drawn in the browser's top layer, so a host whose surface is in a contained, transformed or filtered box sees them in the right place. A browser without popovers draws them as fixed elements, as before.
  
  The half a new column would take says "New column" in a pill, left out where it does not fit; `dropWords(target, part)` gives it a host's own words (`part` is "column", and "pointer" for the rest). A point covered by something that is neither the surface nor what it sits in (a panel over the foot of the page) lands nowhere and shows no mark (`coveredAt`, `DropMeasure.covered`); what takes no pointer (`pointer-events: none`) covers nothing, so a host's own chip needs that.
  
  One label for each drop: the words by the pointer are there for a column only where its pill does not fit, and not at all over a band, which says where it is. The bars at an element's sides carry a drawn + where it fits, and Arrange's resize handles are out of sight during a drag.
  
  `--sf-arrange-mark` and `--sf-arrange-on-mark` give the marks and the chip a host's own colour, which a theme nested in the host does not override; without them it is the theme's accent.
  
  **Upgrading.** A host that covers the surface to do its own targeting over `useArrange` takes that layer off in the same upgrade: a layer that takes the pointer makes Arrange's own drop land nowhere, and with one that does not, the marks are drawn twice and each drop is made twice (two steps to undo). Code that imports a removed name (`import { landing } from "@surfaces-ui/spec/react"`, say) does not build until it is changed: for a drag of the host's own, use `arrange.drag` with `dropMessages`, or `measureDrop` and `aimDrop`.
- 6038fdd: Icons: a new package, `@surfaces-ui/icons`, with one `Icon` component and one typed list of names over 180 Lucide icons and 12 drawn for data work (joins, lineage, pivot, schema drift and more), each importable on its own, and `searchIcons` to find one by what it means. The line weight of every icon is a new variable, `--sf-icon-stroke` (1.6). `ControlIcon` gains `undo` and `redo`. Chat icons are drawn at 1.6 instead of 1.7, so every icon has one weight. Every catalog has an `Icon` component (`name`, `size`, `label`): an invented name is refused with the closest that exist, the agent prompt gives a short sample rather than every name, and the drawings load only when the first icon is drawn. The guide is docs/icons.md. A wrong icon name costs only that icon: tool-calling agents with `checkSurface`, MCP's `render_surface` and `show_dashboard`, and `PageStudio` draw the rest, show its label as words and tell the agent (`withInstead` in `@surfaces-ui/agent`, `editPage`'s `leaveOut` and `leftOut`). Everything else is refused as before.
  
  `CodeBlock`'s Copy says when the browser did not allow it, and leaves the code selected; `QueryResult`'s Copy SQL says so where there is no clipboard at all.
- 2b0b12f: `Chart` draws four more types beside the basic ones (bar, line, area, scatter, pie), each from one measure and the same query: `heatmap` (x across, `splitBy` down, the measure as colour on the theme's sequential ramp), `funnel` (x as stages), `treemap` (x as parts, grouped by `splitBy`) and `sankey` (flows from x to `splitBy`). The catalog lists them after the basic types and tells an agent to prefer a basic chart, `chartAdvice` says when one is the wrong choice, and `BASIC_CHART_TYPES` and `OTHER_CHART_TYPES` name them. The catalog's `Chart` also takes `horizontal`, which turns bars on their side. The MCP server's `show_chart` takes the same types and uses the catalog's description.

### Patch Changes

- Updated dependencies [186f433]
- Updated dependencies [7945dd4]
- Updated dependencies [6038fdd]
- Updated dependencies [7945dd4]
- Updated dependencies [2b0b12f]
- Updated dependencies [d3cfb17]
- Updated dependencies [63577cc]
  - @surfaces-ui/components@0.7.0
  - @surfaces-ui/icons@0.7.0
  - @surfaces-ui/tokens@0.7.0
  - @surfaces-ui/trace@0.7.0
  - @surfaces-ui/data@0.7.0
  - @surfaces-ui/proto@0.7.0

## 0.6.0

### Patch Changes

- Updated dependencies [e9b8211]
- Updated dependencies [6a59d3b]
  - @surfaces-ui/components@0.6.0
  - @surfaces-ui/data@0.6.0
  - @surfaces-ui/proto@0.6.0
  - @surfaces-ui/tokens@0.6.0
  - @surfaces-ui/trace@0.6.0

## 0.5.0

### Minor Changes

- e69df08: Pictures in the chat, and a way to draw them that a model cannot steer:
  
  - The catalog has an `Image` (`src`, required `alt`, `caption`, `width`, `height`, `fit`, `maxHeight`). Its address is drawn only through a host-supplied resolver: `resolveImage` on `SurfaceView`, `MessageList`, `Chat` and `AnalyticsChat`, or an `ImageResolverProvider` (`@surfaces-ui/components`) above them. Without one, or when it returns nothing, the `alt` text is shown. `Markdown` uses the same resolver when it has no `resolveImage` of its own, so a host no longer replaces the catalog's Markdown renderer to draw images. A resolver may return http(s), a `blob:`, a raster `data:image/` or a same-origin path (`safeImageAddress`); the `Image` component is exported too.
  - An `AttachResult` can say `attachment` (attached as something other than data, with a thumbnail chip and given to `onSend` as its third argument) or `taken` (handled elsewhere: no chip, no error). A result with neither, and no `ref`, still reads as failed. `ChatAttachment` is a new `attachments` part of a person's message, shown by `MessageList`; `useChat`'s `send` takes it as a third argument. The agent is not sent it.
  - `ChatComposer` takes `accept` for the file picker, `uploadDetail` for the menu text, `dropTarget` (an element or a ref) to accept drops on a surrounding panel, `attachments` and `onAttachmentsChange`, and `handleRef` for `attach(files)` and `focus()` (`ComposerHandle`). `Chat` and `AnalyticsChat` pass them on, `Chat` also takes `attachFiles`.
  - `@surfaces-ui/datasource-duckdb-wasm`: `registerDuckDbFile(bindings, name, fileOrBytes)` and `dropDuckDbFile` register a `File` (read from disk a piece at a time) or bytes under a name; the engine's `registerFile` and `registerParquet` take a `File`, and `dropFile` removes a table with its file.
- 6554a70: Add `Conversation` to the analytics catalog: a whole chat in one component, with the thread, suggested replies and a box to write in. A sent turn shows at once and is sent as `send`; the agent keeps the thread in `messages` (a list or a data path). `replies` answer in order for a prototype with no agent.

### Patch Changes

- Updated dependencies [e69df08]
- Updated dependencies [6554a70]
- Updated dependencies [0f25721]
- Updated dependencies [8ef3d89]
  - @surfaces-ui/components@0.5.0
  - @surfaces-ui/proto@0.5.0
  - @surfaces-ui/data@0.5.0
  - @surfaces-ui/trace@0.5.0
  - @surfaces-ui/tokens@0.5.0

## 0.4.0

### Patch Changes

- 8074076: Arranging by hand, as people found it in an editor:
  
  - A move keeps a Row's `sizes` and `widths` with their children, in the Row and into another, instead of leaving a Fixed or Hug width on whatever lands in its place, or a list of the wrong length that is then ignored.
  - Starting a drag no longer moves the page: the strip for dropping at a container's end is drawn over its foot (`data-overlay`), and takes room only in an empty container. Only the innermost container under the pointer shows its strip.
  - Beside needs the pointer to rest at a stacked element's edge (`BESIDE_HOLD`, 350 ms), and the edge is the outer tenth (48 px at most, `BESIDE_EDGE`) rather than the outer fifth (96 px). A bar is held at its left end, so dragging straight up or down ran along that edge and made a side-by-side grid by accident.
  - A Row or Grid that has stacked (a narrow container) drops above and below, with a level line, as it is drawn (`drawnAcross`).
  - Dropping over the middle of a Card puts the component into the list the card holds (`receiverOf`); near its top or bottom, above or below it.
  - A drop where the component already is says "It is already there."
  - After a bar's arrow moves a component, focus goes back to the same arrow, so pressing Enter again moves it again instead of back.
  - A Row whose children are sized (`sizes`) offers no width handle, which would have replaced the sizes with equal shares.
  - The id in "Drop at the end of …" is in a `<code>`, as on the bar, so a host can hide it.
  - A component can go in a column down the left or right of the whole page: resting at the page's own edge (the outer 24 px, `PAGE_EDGE`) shows a wider line down that edge, and the drop makes a stacked root a Row of that column (`PAGE_COLUMN_WIDTH`, 280 px, to start) and a Column of everything else, keeping the root's id and padding; a root that is already a row of columns takes it as its first or last. `besidePageMessages` sends it, and `useArrange` returns `toPageSide(id, side)` for a host's menu or keys.
- bdbb8d0: New package `@surfaces-ui/next`: serve site-catalog pages as the routes of a Next.js app (15 or later, App Router), with Next.js as a peer dependency. `siteParams` for `generateStaticParams`, `siteMetadata` for `generateMetadata`, and `SitePage`, a server component that matches the address (a 404 otherwise), fills the page from the app's data and the route's values, resolves image names on the server and draws it with `SiteSurface`, which renders to HTML on the server and moves between the site's pages through Next.js's router. `SurfaceSection` draws one page document as a part of a Next.js page the app writes itself, themed in its own region. Static export works.
  
  `ThemeProvider`'s `setTheme` and `setMode` are the same functions on every render, and setting what is already set changes nothing, so a host that keeps the mode in step with its own toggle from an effect no longer renders without end. `ThemeProvider` hydrates without a mismatch when the system asks for dark: the server and the first browser render both use light, then the system's choice is read (the CSS already followed it). In the site catalog a `Link` may be a path on the site, opened in place; `siteLink` is now exported from `@surfaces-ui/spec` as well as `@surfaces-ui/spec/react`.
- Updated dependencies [8074076]
- Updated dependencies [bdbb8d0]
- Updated dependencies [0507c47]
  - @surfaces-ui/components@0.4.0
  - @surfaces-ui/data@0.4.0
  - @surfaces-ui/proto@0.4.0
  - @surfaces-ui/tokens@0.4.0
  - @surfaces-ui/trace@0.4.0

## 0.3.0

### Minor Changes

- 1999320: A host can add its own named themes beside the built-in presets: `ThemeProvider` takes `themes`, and a page's `theme`, an agent surface's `surfaces_theme` and `ThemePicker` choose them by name. `applyThemeRequest`, `editPage` and `presetByName` take the same list as an option. A built-in name always means the built-in preset.

### Patch Changes

- 5f620c2: A view filtered on a column its own rows lack now draws without that filter and says so, instead of failing. A page-wide `FilterBar` by region over a total with no region column used to stop the total drawing ("could not be loaded"). When the engine reports an unknown column, the engine service reads the base query's columns (`columnsQuery`, no rows), drops the filters on missing columns (`withoutMissingFilters`, names compared without regard to case), runs the view again, and adds a `FILTER_COLUMN_MISSING` notice: "Not filtered by region: its rows have no region column." Any other unknown column still fails as before. `memoryDataSource` does the same. `Chart`, `Sparkline`, `BulletGraph`, `Metric`, `PivotTable`, `RowList` and `DataGrid` show the notice under the view in words (`DataNotes`, `role="note"`); `QueryResult` already lists notices with its SQL.
- Updated dependencies [f5a2c37]
- Updated dependencies [5f620c2]
- Updated dependencies [1999320]
- Updated dependencies [51de362]
- Updated dependencies [2d99b9f]
- Updated dependencies [1c60f3a]
- Updated dependencies [e0d5679]
  - @surfaces-ui/components@0.3.0
  - @surfaces-ui/data@0.3.0
  - @surfaces-ui/tokens@0.3.0
  - @surfaces-ui/trace@0.3.0
  - @surfaces-ui/proto@0.3.0

## 0.2.0

### Minor Changes

- febcda0: Analytics components say what their numbers are:
  
  - `PivotTable` heads its totals "Total" only when every measure adds up (sum, count, count distinct); otherwise "All" (`pivot.all`), since a maximum or an average over everything is not a total.
  - `formatMetric` writes money one way: cents under a thousand, whole units to a hundred thousand, then compact. A `Sparkline` beside a `Metric` reads "$1,904" and "$498.2K", not "$1,904.00".
  - `DataGrid` takes `columns.labels`, headers to show in place of column names ("Starts" for `starts_at`); sorting, filters and the layout keep the names. The catalog's `DataGrid` takes it too.
  - `exploreChart` keeps the split when several measures are shown: each measure for each of the split's values, as `Chart` draws it ("North · Revenue"). A second attribute on the rows still splits one measure only. A chart on a page with a split and several measures now opens in Explore and goes back unchanged.
- 05b01f6: `useArrange` takes `kindName(kind)`, so a host can name a kind of component in its own words on the arrange bar and in the controls' labels ("Stack across" for a Row, say). Without it, the catalog's names are used as before.
- cc51d18: Arranging, Tab stops once on each component: at its controls, which select it. Its size handles join the order only while it is selected, as its gap and padding handles already did. `ResizeHandle` takes `tabbable` (default true) for this; viewing, with no controls, keeps every handle in order.
- 7edc469: `basicsCatalog`: the components every catalog shares (layout, text, links, buttons, inputs and forms, navigation and the theme switch) as a catalog of their own, with `basicComponents` and `basicsRenderers`. The analytics catalog is built on the same definitions and is unchanged. A catalog that needs no data components can now be built with `extendCatalog(basicsCatalog, …)`.
- 9b07da7: Layout props for the basic containers, so a page can be laid out like frames with auto layout while staying on the theme's spacing:
  
  - `gap` on Row, Column and Grid, and `padding` on Row, Column and Card: a step of the spacing scale, `"none" | 1 | 2 | 3 | 4 | 6 | 8` (`--sf-space-<step>`). Gap defaults to 4; padding to "none", and to 4 on a Card.
  - `wrap` on Row (default true): false keeps the children on one line, even in a narrow container.
  - `sizes` on Row: one per child, `"hug"`, `"fill"` or `{ fixed: px }` (24 to 1600). It wins over `widths` when both have one entry per child; with neither, the children share the width as before. Resizing a Row's children by hand gives them `widths` and takes `sizes` off.
  - A page that uses none of them is drawn exactly as before: the props add `data-gap`, `data-padding`, `data-wrap` and `data-sizes` only when they are set.
  - `spaceStep`, `spaceVar`, `spaceName`, `nextSpaceStep`, `rowSizes`, `spaceMessages`, `spaceProps` and `spaceDefault` read and set them.
  
  Arrange (`useArrange`): a drag shows a line in the gap where the component will land and outlines the container that takes it, in place of a shadow on the neighbour. Clicking a frame, or reaching its bar by keyboard, selects it (`selected`, `select`, and the `selected` and `onSelect` options for a host with its own selection); a selected Row, Column or Grid shows a handle in its gap and at its padding (a Card at its padding) that drags, or steps by arrow key, from one token to the next, labelled "16 px · space-4", and sends the change through `apply` like any other arrangement. The root is wrapped in `.sf-arrange-root` while arranging so it can be selected and outlined.
  
  Icons: `bell` and `person` for a workspace's rail (and the Workspace panel `icon` enum, which now also lists `people`); `more` and `bell` for ChatIcon, so `<MenuButton iconOnly icon="more" label="More for …">` is an overflow menu.
- caab7c1: Fixes and catalog additions from the Surfaces Studio pressure tests.
  
  - `extractSurfaces` reads an A2UI message written over several lines, and a list of messages; a block holding text that is not a message ends in one `error` event (`UNREAD_SURFACE`) instead of losing the change in silence.
  - The catalog prompt writes every prop's shape (`array of { column: string, desc?: boolean }`; `shapeText`), lists each function's arguments, and shows both forms of a control's `action`. A value that fits no form of a union is refused with the problems of the closest form, never a bare "Invalid input".
  - `formatString` takes `${path|words}` for a value that is not there yet.
  - New catalog components: `RowList` (one component drawn per row of a query, with the row's key in a Button's event; `RowList` in `@surfaces-ui/components`) and `Message` (one turn of a conversation).
  - Every catalog component takes `visibleWhen: { path, equals }` (or `in`). `TextField`, `NumberField`, `ChoicePicker`, `CheckBox` and `DateTimeInput` take `required` (`TextField` also `pattern`) and say what is wrong beside the field once it has been left.
  - Charts: a row with no x is left off a time or number axis and no longer sizes the y axis, and the chart says so; axis titles are placed from their tick labels and no longer clipped.
  - Series colours: every named order is rearranged so any two of its first five colours can be told apart, not only neighbours (blue and indigo no longer both lead). `checkSeries` reports such pairs. A saved theme holding an earlier order is moved to the current one when read.
  - `SideNav`: the menu button of a folded navigation sits in its own container (sticky), not fixed to the window, and tells what follows it the room to leave (`--sf-sidenav-inset`); its accessible name no longer says "navigation" twice.
  - `KeyValue` rows are no wider than 36rem, so a label and its value stay a pair on a wide page.
  - Seeds: a seed number above 22018 no longer overflows a 32-bit integer in DuckDB.
- 7343db7: The rest of three issues from the Surfaces Studio pressure tests.
  
  - Series colours can be told apart with red-green colour blindness: any two of an order's first five now differ for those readers too, because the series hues no longer share one lightness (on light surfaces red is a crimson and green a forest green, pink and magenta are deeper; on dark surfaces green and teal are brighter). `HUES` holds the new steps and `RETIRED_HUES` the old; a saved theme using a named order is moved to them when read (`currentSeries`, `currentHue`). `checkSeries` warns about two of the first five that only colour blindness brings together.
  - A `Button` waits for loose inputs it names in `requires`: while one is missing or wrong it is marked unavailable, and a press sends nothing, says what is wrong beside each and moves to the first (`useInputCheck`, `useRequiredInputs` for your own renderers).
  - A `Form` field takes `visibleWhen: { field, equals }` (or `in`): it is asked for only while another field holds that value, and is not required and stored as null otherwise. `FormField.visible_when` in the contract, `fieldAsked` in `@surfaces-ui/data`, checked the same way by `checkSubmission`.
  - A folded `SideNav` keeps a slim strip for its menu button instead of floating over the page, so nothing needs to step aside for it (`--sf-sidenav-inset` is gone). Its drawer opens over the surface it is drawn in, not the window, when it is inside one, and it folds for a narrow surface as it does for a narrow window.
- bbb0b52: One resize handle, for Arrange and for apps.
  
  - `ResizeHandle` (`@surfaces-ui/components`): a handle on the right or bottom edge of a positioned parent that sizes a width or a height. A focusable `separator` with `aria-valuenow`, `aria-valuemin` and `aria-valuemax`; dragged with pointer events, so a mouse, a pen and a finger all work; arrows (Shift for five steps), Home and End move it, Enter or a double click resets it, Escape gives up a drag, and so does the handle going away mid-drag. Props: `edge`, `value`, `min`, `max`, `snap`, `step`, `unitPixels`, `startFrom`, `onChange`, `onChangeEnd`, `onReset`, `label`, `valueText`, `always`. Its maths are plain functions: `clampResize`, `dragResize`, `keyResize`, `defaultResizeStep`. Described as an app component, with a demo in the playground.
  - Arrange draws its height and width handles with `ResizeHandle`. Each press target is now at least `--sf-target-min` across, and Enter or a double click puts a size back (the widths and height the page shipped with when `useArrange` is given `shipped`; equal widths and the height the component chooses otherwise).
  - `useArrange({ resizeWhileViewing: true })` keeps the width handles between a `Grid`'s or `Row`'s columns, and the height handle under a component with a height of its own (a chart or a table, say) or one whose height is set, while nobody is arranging. A drag sends the same messages Arrange sends, as one step. Pass the new `arrange.surfaceFrame` to `SurfaceView` as `frame`; `arrange.shown(surface)` is the surface itself when nothing is being sized, so it can be drawn always.
  - `PageStudio` takes `resizeWhileViewing` beside `arrange`.
- c3481a2: Add the site catalog: `siteCatalog` (the basic components plus Hero, Section, FeatureGrid, DeviceFrame, PromptReveal, Showcase, NavBar, Footer, Media, Quote, Callout, PostCard and PostList), `siteRenderers`, `siteMarkup`, `siteLink` and `MediaPolicyProvider`, with the components themselves in `@surfaces-ui/components` and their `sf-site-*` styles. A Media loads only an address the page gives or an origin it allows. `catalogDocs` takes a `markup` name.

### Patch Changes

- 6384252: A Form stretched taller than its fields keeps them together at the top, instead of spreading the fields, and each field's label and control, down its height. Grid takes `align` (`start`, `center`, `end`, `stretch`; default `stretch`) so each child can keep its own height in a row of mixed content.
- 0487cde: `SurfaceView` no longer records two trace events with one id. A component drawn under an id that another kind of component held before (or drawn again after a frame was put around it) reused the first one's span, so the dev tools Timeline held rows with the same key and React warned about it. A scope now belongs to a component's place, id and kind, is recorded once, and is let go when the component is gone.
- Updated dependencies [febcda0]
- Updated dependencies [62a8fce]
- Updated dependencies [cc51d18]
- Updated dependencies [32556a0]
- Updated dependencies [2e1d220]
- Updated dependencies [695a82a]
- Updated dependencies [a07ca52]
- Updated dependencies [6384252]
- Updated dependencies [9b07da7]
- Updated dependencies [432f0fc]
- Updated dependencies [b4b5fb0]
- Updated dependencies [d118da4]
- Updated dependencies [caab7c1]
- Updated dependencies [7343db7]
- Updated dependencies [bbb0b52]
- Updated dependencies [f481687]
- Updated dependencies [c3481a2]
  - @surfaces-ui/components@0.2.0
  - @surfaces-ui/tokens@0.2.0
  - @surfaces-ui/data@0.2.0
  - @surfaces-ui/proto@0.2.0
  - @surfaces-ui/trace@0.2.0

## 0.1.0

### Minor Changes

- 582569d: Surfaces now speaks A2UI v1.0, the current version of the protocol, and still reads v0.9.
  
  What changes in what the library writes and accepts:
  
  - A binding is `{ "@path": "/a" }` and a function call `{ "@call": "name", "args": {} }`.
  - A component's `accessibility` is `@accessibility`, and a component may name its catalog with `@catalogId`.
  - `createSurface` is sent once for a surface, may carry its first `components` and `dataModel`, and no longer takes `theme`. A surface's theme and its reply contracts are the `surfaces_theme` and `surfaces_expects` extensions in `createSurface.metadata`.
  - `updateDataModel` needs a `value`; `null` removes what is at the path.
  - Metadata that is never drawn travels in A2UI's `extensions`: `@metadata` on a component, `metadata` on a surface and an action, and `metadata` on a json-render element and spec.
  
  Nothing saved breaks: a v0.9 message, page, surface or conversation is turned into v1.0 when it is read (`upgradeMessage`, `upgradePage`, `upgradeSurface`). Code that builds components by hand needs `{ "@path": … }` where it wrote `{ path: … }`; `binding("/a")` writes one.
  
  Not taken up from v1.0 yet: functions called across the wire, several catalogs in one surface, `allowedParents`, `@checks` and `@index`.
- 582569d: Arranging a surface by hand is part of the library, not only the playground. `useArrange` (with `ArrangeToggle`, `ArrangeHelp` and `ArrangeGhost`) in `@surfaces-ui/spec/react` lets a person move components by dragging or by keyboard, put two side by side, and set heights and column widths, on any surface; the pure helpers behind it (`moveComponentMessages`, `stepComponentMessages`, `besideMessages`, `heightMessages`, `gridWidthsMessages` and others) are in `@surfaces-ui/spec`. What it sends is the same JSON an agent sends to arrange a page. `PageStudio` takes `arrange` (off by default): each arrangement is one undo step, logged by the person who made it, and told to the agent with the next instruction as a `layout.changed` note. The styles are in `@surfaces-ui/components/styles.css` as `sf-arrange-*`.
  
  `editsFromMessages` no longer removes a component that a message moves from one container to another.
- 582569d: Developer tools for agent-generated UI. `<SurfacesDevTools>` from the new `@surfaces-ui/devtools`, placed once around an app, records what the library does inside it and shows it in a drawer (a button, or Ctrl+Shift+D): every message in (as it arrived, as it was read, and what the catalog said), each component drawn, problems, state, events sent back, agent turns and service calls with their SQL and timings, with a scrubber that redraws any surface as it stood at an earlier step. It is on in a development build and absent in production unless `enabled` says otherwise, and its panel is loaded only when opened.
  
  The new `@surfaces-ui/trace` holds the recorder (`createRecorder`), wrappers for backends used outside the providers (`traceDataSource`, `traceAgent`, `traceService`), pure replay and diff (`replay`, `diffJson`, `stepDiff`) and `TraceProvider`. `DataSourceProvider`, `DiscoveryProvider`, `PipelinesProvider`, `SemanticsProvider`, `SurfaceView`, `useSurfaces` and `useChat` record themselves when a recorder is above them, and do nothing differently when none is. A trace never holds row values or credentials.
  
  `SurfaceView` now catches a component that throws while it is drawn: the usual notice is shown in its place, the rest of the surface stays, and `onProblem` is told `RENDER_FAILED`. An app made with `create-surfaces` starts with the dev tools in place.
  
  Picking a component, in the Components pane or by pressing it on the page, outlines it, narrows the lists to what it did, and lists likely causes for it by fixed rules (`componentFindings`).
- 582569d: `Explorer` and `ReportBuilder`: each shelf says which axis it is; the chart is drawn as bars, a line or an area; bars can be swapped onto their side; each measure can take its own kind and a right-hand scale, marked "left" or "right" on its pill (`ExploreState.chart`, also the `chart` prop in the catalog and kept on report tiles); pills move along a shelf by drag, touch included, or Alt+arrows; a field in use can be taken off from the field list, and a person's own field removed with Shift+Delete. `Chart` takes `horizontal`.
- 582569d: Write a surface three ways. `analyticsMarkup` (from `@surfaces-ui/spec/react`) draws catalog components written as JSX (`<Ui.Metric … />`), `toMarkup` and `toJsonRender` write components back as JSX or a json-render spec, and `markupComponents` reads JSX into components. `fromJsonRender` now takes any type that names a catalog component as that component (an explicit `typeMap` still wins, and a `Table` with `sql` is still a `DataGrid`). `defineCatalog` adds `names`, the catalog's component names, typed. The generated component pages show each example as JSX, A2UI and json-render.
- e6fb0a5: Three things an app built on the catalog needs.
  
  - `NodeGraph`: things and the links between them as a graph (ECharts' graph series), with the same things listed beside it so it works without a pointer. A group takes a colour; a level is how full a node is drawn. In the catalog as `NodeGraph`.
  - `extendCatalog(base, { id, title, description, components })`: one catalog that draws everything the base does plus an app's own components.
  - A person's own layout of a shipped page, kept as edits and replayed over it (`layoutEdits`, `personalisePage`, `parsePersonalLayout`). A component marked with the `surfaces_locked` extension stays on the page: Arrange can move and size it but not remove it.
- 5812a44: State is held one way across the library.
  
  - The plain filter form (`FilterSpec`, `filtersFromSpec`, `toggleValueFilter` and the rest) lives in `@surfaces-ui/data`; `@surfaces-ui/components` still exports it. New: `parseFilterSpecs`, `parseSortSpecs`, `chosenValues`, `selectValues`.
  - `createViewState` holds `{ filters: FilterSpec[], sorts: SortSpec[] }`, the form page filters and agents use, and gains `setFilters`. `parseViewState` still reads the older `{ selections, ranges }`.
  - A second click on a bar adds its value to the filter (`in`) and a click on a chosen bar takes it out, in hand-built dashboards, reports and agent-drawn pages alike.
  - One storage interface: `StateStorage`, `memoryStorage` and `browserStorage` are in `@surfaces-ui/data` (and still in `@surfaces-ui/state`); `LibraryStorage` is gone. `ThemeProvider` takes `storage` and `storageKey` in place of `store`, and `SurfacesDevTools` takes `storage`.
  - `persist` puts a part saved with `select` back without losing the rest (or through `restore`), and a change made while the saved value loads is no longer overwritten. The same holds for the theme.
  - `ReadableStore` names what `derive` returns and `useStore` reads.

### Patch Changes

- 582569d: `analyticsMarkup` draws with the renderers loaded on first use, so a page written with a few `Ui.*` elements no longer loads every chart, editor and grid up front. Use `createMarkup(analyticsCatalog, analyticsRenderers)` for the renderers loaded at once.
- 582569d: Five presets replace the ten: Ink (the new default), Aurora (the demo theme), Sand, Berry and Mono. A theme that names an old preset is refused by `applyThemeRequest` with the list of new names; a saved theme document still loads through `parseTheme`.
  
  Twelve new hues built in OKLCH replace the eight, with series orders Classic, Aurora, Sand, Ink and Berry, each tested for red-green colour blindness and for 3:1 on every preset's panes.
  
  Colours now come in ranges generated by the contrast each level must reach (`stepByContrast`, `mixOklab`): `--sf-color-bg-1..4`, `--sf-color-label-1..4`, `--sf-color-fill-1..4`, `--sf-color-gray-1..6`, `--sf-color-divider` and `--sf-color-accent-hover` / `-pressed`. Glass for floating controls (`--sf-glass-regular`, `-thick`, `-clear`, `-filter`, `-edge`, `-highlight`, `-shadow`, `--sf-glass-muted`) is tested against the worst thing behind it, and turns solid under reduced transparency, increased contrast and forced colours. A type scale adds `--sf-font-size-xs` and title sizes, weights and line heights.
  
  Motion is timed by tokens (`--sf-duration-fast`, `--sf-duration`, `--sf-duration-slow`, `--sf-ease`, `--sf-ease-out`, `--sf-ease-spring`, `--sf-press-scale`), all stopped under reduced motion. Components follow the new look: buttons are fills that answer a press, menus, popovers, tooltips and the side navigation's drawer are glass, cards and panels lose their outlines, and a box inside a box gives up its fill. `NavBar` is new in `@surfaces-ui/components`: sections across the top on glass, the current section's pages beneath, and a full-screen menu on a narrow screen.
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [2d542c5]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [e6fb0a5]
- Updated dependencies [582569d]
- Updated dependencies [582569d]
- Updated dependencies [5812a44]
- Updated dependencies [582569d]
  - @surfaces-ui/tokens@0.1.0
  - @surfaces-ui/components@0.1.0
  - @surfaces-ui/trace@0.1.0
  - @surfaces-ui/data@0.1.0
  - @surfaces-ui/proto@0.1.0
