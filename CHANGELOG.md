# Changelog

Every release of Surfaces UI, newest first. All `@surfaces-ui/*` packages and `create-surfaces` share one version. This file is written by `scripts/release-notes.mjs` from the pages in [docs/releases](docs/releases/README.md); change those, not this.

## 0.16.0 (2026-12-30)

### New

A catalog for forms alone, and smaller prompts for any small catalog. An agent whose job is a form no longer has to carry the whole analytics catalog as input.

- **`formsCatalog`** (`@surfaces-ui/spec`): `Form` with `Text`, `Row`, `Column` and `Card`, the same definitions the other catalogs hold, drawn by `basicsRenderers`. Anything else an agent sends is refused with the names it may use. `surfaceAgentPrompt(formsCatalog, { functions: FORM_FUNCTIONS })` is about 11,300 characters against 125,900 for the analytics catalog in full.
- **`functions` on `catalogPrompt` and `surfaceAgentPrompt`** names the functions the prompt describes. Left out, every function is described, as before. A function left out of the prompt still runs.
- **`surfaceAgentPrompt` leaves out its rules for SQL and for charts** when the catalog has no component that takes `sql` and no `Chart`. The prompt for the analytics and app catalogs is unchanged; the prompt for `basicsCatalog` and `siteCatalog` loses those two sections.

*In `document`, `spec`.*

### Fixed and improved

A document page no longer says "Following the window that is already presenting this deck." when a second window joins a presentation: it opens on the presenter's slide and says nothing. The Present and Read buttons now have a tooltip that says what presenting does and which keys it takes, and the full screen button has one while presenting, like the buttons beside it.

*In `page`.*

## 0.15.0 (2026-12-30)

### New

A document page no longer goes blank when its host gives it a model: the document script keeps the code its chat writes its prompt with. Its bar at the top is a ribbon while a document is worked on, with every button the same height, and is shown and hidden from the editor's rail; while presenting it is a short row with its own hide button. `Workspace` takes `railToggles`, for something of the host's own to show and hide beside its panels, and `DeckEditor` and `ReportEditor` pass it on.

*In `components`, `page`, `spec`.*

Three more packages export only what someone outside them uses. 55 names that nothing but their own package imported are no longer exported, before the API is frozen for 1.0. Each was internal: the code is unchanged and still does its work behind the names that stay, and no document, prompt or query comes out different. No catalog component, no field of a saved document and nothing an agent writes has changed. An import of one of these names no longer compiles; the list, with what covers each need, is also in `docs/api-stability.md` ("No longer exported in 0.15.0").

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

*In `data`, `document`, `runtime`, `spec`.*

Four packages export only what someone outside them uses. 47 names that nothing but their own package imported are no longer exported, before the API is frozen for 1.0. Each was internal: the code is unchanged and still does its work behind the names that stay, and no theme, stylesheet or query comes out different. An import of one of these names no longer compiles; the list, with what covers each need, is also in `docs/api-stability.md` ("No longer exported in 0.15.0").

- **`@surfaces-ui/tokens`** (37)
  - Colour arithmetic: `hexToRgb`, `rgbToHex`, `rgbToHsl`, `hslToRgb`, `toOklab`, `fromOklab`, `rotateHue`, `over`, `rgbChannels`, `isHex`, `normalizeHex`, and the types `Rgb` and `Hsl`. They were internal; nothing replaces them. What a component of your own needs is still exported: `contrast`, `luminance`, `mix`, `mixOklab`, `readableOn`, `ensureContrast`, `stepByContrast`. Check a colour from outside with `parseTheme`. `rotateHue` was used by nothing and is deleted.
  - Moving a saved theme to the current chart colours: `RETIRED_HUES`, `RETIRED_ORDERS`, `currentHue`, `currentSeries`, `parseChartColors`. `parseTheme` does all of it.
  - The thresholds of the chart colour check: `DISTANCE_FLOOR`, `CVD_FLOOR`, `CVD_TARGET`, `LEGEND_SLOTS`, `LEGEND_FLOOR`, `MARK_CONTRAST`. Call `checkSeries`, which applies them and says what it found.
  - `isGreyAccent`: `chartColorsLedBy` gives `undefined` for a grey accent. `HueName`: write `keyof typeof HUES`.
  - Parts of a resolved theme: `FONT_STACKS`, `MONO_STACK`, `DISPLAY_STACKS`, `codeColors`, `GLASS`, `glassBackdrops`, `glassOver`. Read the result from `resolveTheme(theme)` or `resolveColors(palette)`.
  - Parts of the stylesheet: `VAR_PREFIX`, `MOTION`, `CHROME_RULES`, `CHROME_OUTLINES`. Read the variables from `themeVars(theme, mode)` or `themeCss(theme)`.
- **`@surfaces-ui/sql`** (2): `mysqlNames` and `numberPlaceholders`. They were internal; `rewriteQuery`, `countQuery`, `columnsQuery` and `checkQuery` already write names and placeholders the way each dialect takes them.
- **`@surfaces-ui/engine-duckdb`** (1): `secretSql`. It was internal; give `createDuckDbEngine` the connection and a `resolveSecret`.
- **`@surfaces-ui/engine-teradata`** (7): `APPLICATION_NAME`, `applicationName`, `quoteName`, `scrub`, `parseReply`, `nativeType` and the type `DictionaryColumn`. They were internal; nothing replaces them. A transport of your own still has `sessionStatements`, `teradataError`, `queryServiceClient`, `envTeradataSecret` and `columnType`.

*In `engine-duckdb`, `engine-teradata`, `sql`, `tokens`.*

A stable package's exports are chosen, not inherited. `@surfaces-ui/spec` and `@surfaces-ui/spec/react` now pass on `@surfaces-ui/document` and `@surfaces-ui/runtime` by a list of names in place of `export *`. Every name they passed on before is on the lists, so no import from `@surfaces-ui/spec` or `@surfaces-ui/spec/react` changes; a name added to `document` or `runtime` later is exported from `spec` only once it is listed there. Two exports that had a second home by accident lost it; change the import. The table is also in `docs/api-stability.md` ("Renamed in 0.15.0").

- **`@surfaces-ui/spec/react`**: `siteLink` is no longer exported from this entry point. Import it from `@surfaces-ui/spec`, where it always was: `import { siteLink } from "@surfaces-ui/spec"`.
- **`@surfaces-ui/icons`**: `@surfaces-ui/icons/icons/index` is no longer an entry point. It was a list of every icon that the pattern for single icons matched by accident. Import the icons from `@surfaces-ui/icons` (`import { undoIcon } from "@surfaces-ui/icons"`), or one from its own entry point (`@surfaces-ui/icons/icons/undo`), which work as before.

`AppView`, `SurfaceView`, `DeckView`, `ReportView` and `CanvasView` keep their names in both `@surfaces-ui/runtime` and `@surfaces-ui/spec/react`. No CSS class, no catalog component and nothing an agent writes changed.

*In `icons`, `spec`.*

One name means one thing across the stable packages. Nine names that two packages declared were renamed or are no longer exported; the old names are gone, so change the import. The table is also in `docs/api-stability.md` ("Renamed in 0.15.0").

- **`@surfaces-ui/chat`**: `MenuButton` is now `ChatMenuButton`; change the import. `MenuButtonProps` is now `ChatMenuButtonProps`; change the import. `MenuItem` is now `ChatMenuItem`; change the import. `MenuGroup` is now `ChatMenuGroup`; change the import. They are the chat's popover (a dialog that holds checkboxes and links), not the menu of `@surfaces-ui/components`, which keeps `MenuButton`, `MenuItem` and `MenuGroup`.
- **`@surfaces-ui/chat`**: `DataPanel` is now `AttachDataPanel`; change the import. `DataPanelProps` is now `AttachDataPanelProps`; change the import. It attaches domains, tables and files to a message; `DataPanel` of `@surfaces-ui/spec/react`, which edits a document's data, keeps its name. The `browse` prop of `AnalyticsChat` and `ChatComposer` takes the same object as before.
- **`@surfaces-ui/components`**: `emptyReport` is now `emptyReportState`; change the import. It is the empty `ReportState` of `ReportBuilder`; `emptyReport` of `@surfaces-ui/document`, which makes a report document, keeps its name.
- **`@surfaces-ui/components`**: `useImageResolver` is now `useProvidedImageResolver`; change the import. It reads the resolver given to `ImageResolverProvider`; `useImageResolver` of `@surfaces-ui/runtime` (and `@surfaces-ui/spec/react`), which reads a surface's `resolveImage`, keeps its name.
- **`@surfaces-ui/data/conformance`**: `messageOf` is no longer exported. It was the suite's own helper and read an error differently from `messageOf` of `@surfaces-ui/components`; write `error instanceof Error ? error.message : String(error)` in a check of your own.

No CSS class, no catalog component and nothing an agent writes changed.

`pnpm check:api` now ends with the names that more than one stable package declares and marks a new one; the twenty that remain, each with its reason, are in `docs/api-stability.md` and `api/duplicate-names.md`.

*In `chat`, `components`, `data`.*

`Card` takes `tone` (`accent` or `quiet`), which fills the card to set it apart from the cards beside it: a stack of bands, a row where one option is the one to read first. Ordinary and quiet text are tested on both fills in every built-in theme, and a deck's PowerPoint file carries the fill.

A deck's PowerPoint file now writes a row of words (on its own or inside a card) as each child's words side by side in the row's shares of the width, and a `Divider` as a line. Both were left as a dashed "not exported" outline before. In the page, a vertical `Divider` given room of its own is as tall as that room.

The documents plugin gains a second skill, `document-brand-example`: a worked brand for an invented company, with a script that counts the colours and typefaces in an exported PowerPoint file.

*In `components`, `spec`.*

### Fixed and improved

Five first-view defects found in a blind design round are fixed. A field whose label already says "(required)" or ends in "*" no longer gets a second mark (`Form` fields, `TextField`, `Select`). A `NavBar` with one section draws a single bar with that section's pages in it. A button or badge placed straight in a site `Section` keeps its own width. A `PivotTable` row heading reads as words ("Engine program" for `engine_program`) unless it has a label. `<sf-badge>` in a page's own HTML stays on one line inside a flex row.

Three defaults change. Red is no longer among the first four chart colours of any named order (Classic, Ink, Berry, Aurora, Moss), so a second series beside a target does not read as a warning; a saved theme holding an older order moves to the new one when read. The catalog's `DataGrid` no longer shows the query time or "Run again" (`queryInfo={false}` on the component, which keeps them by default). A loose field (`TextField`, `Select` and the rest) is at most as wide as a form, 40em.

Two more fixes: a `FilterSelect` bar that is wider than its box becomes a select, and a grid column is wide enough for the heading it shows.

A grid column with no width of its own now fits the values in its first rows and its heading, so short codes no longer take the room long names were cut short for. `FeatureGrid` fills its last row, and five, six or nine cards go three across so none is left alone. A loose field drawn in a surface keeps to 40em too.

`catalogPrompt(catalog, { events })` writes the prompt for where the UI is drawn, as `validatePage`'s `events` already told the validator: with `[]` (a page drawn once, nobody listening) it says a control must run a function. `docs/catalog/page-prompt.md` and `docs/catalog/site/page-prompt.md` are that prompt for the two catalogs.

*In `components`, `document`, `page`, `spec`, `tokens`.*

Two windows presenting the same deck follow each other in a Claude artifact.

- A move is now told between a browser's own windows as well as through the host's records, so a second window of the same browser follows at once. Through the records alone a move could arrive as late as the host's next refresh, about half a minute.
- A window that begins presenting while another already is goes to that window's slide and leaves it there. Before, it told its own first slide and pulled the presenter back to it.
- A window that stops presenting says so, so the next one to begin starts where it is.

*In `page`.*

## 0.14.0 (2026-12-28)

### New

A new spacing token, `--sf-space-half`, for the smallest gap or padding: half of `--sf-space-1`, rounded to a whole pixel, so 2px in a comfortable theme and in a compact one. The components use it where their stylesheet had a fixed 2px (the padding of a segmented control and the inset of its thumb, the gap between a label and its field, and the like), and `--sf-space-1` for three fixed 4px gaps in the draft card. Nothing moves in a comfortable theme; in a compact one (the Mono and Logbook themes among them) the 2px gaps stay 2px and the draft card's three gaps go from 4px to 3px, in step with the rest of the spacing.

*In `components`, `tokens`.*

Four chart props, each in the catalog, and one CSS variable.

- **`flag` on a reference line** (`references: [{ value: 900, label: "Target", flag: "above" }]`, or `"below"` for a floor): the bars or points past the line take the theme's danger colour, the legend names that colour, and a note under the chart lists them in words. With several series only the last one's marks are coloured.
- **`orderBy`**: a column that gives the categories their order (a process's stages, sizes small to large). The engine sorts on it.
- **`table`**: offers the chart's numbers as a table folded under it ("Show as table"), up to 200 rows.
- **`valueLabels: "none"`**: leaves off the amounts a few bars otherwise carry.
- **`--sf-chart-font-size`** (px or rem), set on or above a chart, sizes its axis labels, legend and amounts.

*In `components`, `page`, `spec`.*

Charts give their numbers by default, with no new props.

- **Bars carry their amounts**: up to 24 unstacked bars, and the parts of up to 6 stacked bars. An axis writes a number in full under ten thousand ("1,200", not "1.2K"), so it agrees with the bars.
- **A category with no value is "No value"**, drawn last, where it was "null". A click on it reports `null`. Set the words with the label `chart.noValue`.
- **A split line no longer slopes across points a group has no rows for**: the amount there is 0 for a sum or a count, and the line breaks for anything else.
- **A funnel is drawn as centred bars**, each named with its amount and its share of the largest stage.
- **A heat map writes its cells' numbers** where they fit, names its months briefly, marks an empty cell with a dash and puts figures at the ends of its legend.
- **A flow chart is one colour with quiet nodes**, each named with its amount, ordered so the fewest ribbons cross.
- **A line named at its end has room for its whole name**, and a stack with more parts than the theme has colours gives each its own tint. The note that colours repeat now shows only past three times the palette.
- **Changed: a chart's advice goes to the console in a production build**, and stays on the page in development. `advice` now also takes `"console"`; `advice: true` always shows it on the page.

*In `components`, `page`.*

The deck's chat says what answered. A `DeckAsk` may resolve with `{ text, model }` in place of the text alone, and `DeckChat` then writes "Answered by …" under that answer. A document in a Claude artifact shows what the host reports: the kind of model ("Claude, default model") when the host chose, since it gives no name then, and the model's own name when the page named one with the new `model` option of `mountDocument` and it answered.

Saving a file while presenting works in a Claude artifact: the page leaves the whole screen first, so the host's confirmation can be seen, and stays in the presenting view.

*In `page`, `spec`.*

The deck, report and canvas editors are described as app components (`@surfaces-ui/spec/app-components`), so each has a page in the docs and is drawn live in the playground's Components area under Documents.

*In `spec`.*

A deck or a report says what looks wrong on it, so an agent that cannot see the page can put it right.

- `deckLayoutNotes(deck)` and `reportLayoutNotes(report)` (`@surfaces-ui/document`) read the document alone: words nearer than `LAYOUT_EDGE` to a slide's edge, two items with words one over the other, and words that stand in for words ("Lorem ipsum", "TODO", "[insert …]"; `isStandInText`). Each is a `LayoutNote`: the slide and its number, the item, and a sentence saying what to change. They are notes, not problems: `validateDeck` is unchanged and a document with notes is drawn, saved and exported.
- `measureDeckLayout(root, deck)` (`@surfaces-ui/spec/react`) reads the slides as they are drawn under an element (the deck editor's list draws every one): words or a figure larger than their box or their layout holds come back as `cut-off` notes. `DeckView` marks each slide's element with `data-slide`.
- The document page (`surfaces-document.js`) writes both to `status/main` as `layout`, beside `ok` and `problems`, about a second after a change. `ok` still means only that the records make a document that can be drawn.
- **A document's PowerPoint and Word files are in its own theme.** `officeLook(request, host, mode)` (`@surfaces-ui/spec/pptx`) reads a document's `theme` as the colours, chart colours and typeface a file takes (`OFFICE_FONTS`: Arial, Calibri, Cambria or Courier New for a theme's four fonts), with no page to read them from. `deckToPptx` writes the chart colours after the first as the file's other accent colours, so a chart added in PowerPoint matches. The document page uses it for both files and for the pictures it takes of charts; before, a deck drawn in its own theme was saved in the page's colours, in Arial, with stock chart colours, and its chart pictures were always taken in dark mode. `status/main` gains `theme`: what the document's theme asked for and did not get.
- **A person can choose a deck's or report's look.** `DeckEditor` ("Every slide") and `ReportEditor` gain a Look section (`DocumentTheme`): one of the themes, an accent colour and a typeface. `editDeck` and `editReport` take `{ op: "theme", theme? }`, the whole request replacing what was there, refused whole when a theme would refuse it (`checkedTheme`).
- **A document can carry a brand's whole theme.** The document page reads `themes/<key>` records (`{ name, theme }`: a brand's light and dark colours, and optionally its font, radius, display face and chrome), which the document's `theme.preset` may then name; it is offered in the Look section and written into the PowerPoint and Word files. One that cannot be read, or whose words would not be readable, is left out and reported in `status/main`. `editDeck`, `editReport`, `checkedTheme` and `DocumentTheme` take a host's own `themes`.
- Fixed: a surface, deck or report that names one of the host's own themes is redrawn in it when the host gains that theme after the first draw (`SurfaceTheme`); before, it stayed in the host's look until something else changed.
- Fixed: the deck and report editors failed to draw for a document with no table, because the Data panel read a rename that nobody had started.

*In `document`, `page`, `runtime`, `spec`.*

A document's data can be saved as an Excel workbook. `workbookToXlsx(tables, charts)` and `documentToXlsx(document, { rows })` (`@surfaces-ui/spec/xlsx`) write a sheet for each table with a table of Excel's own, a sheet for each plain chart with its numbers and a chart of Excel's own in the theme's colours, and a first sheet that lists them with the query each came from. In a document page, a deck and a report both have an "Excel" button.

*In `page`, `spec`.*

Present a deck from the keyboard, and see its speaker notes.

- **`DeckView` takes `presenting`**: the deck takes focus when drawn and its keys work wherever focus is, with no click first. Right, Down, Space and Page Down go forward (a slide's build first), Left, Up, Shift+Space and Page Up go back, Home and End as before. Keys are still left alone while a person types, and Space is left to a button it would press.
- **Speaker notes**: while presenting, a Notes button and the N key show the slide's `notes` as plain text under the slide. They start closed, so a shared screen shows them only when the presenter asks; a slide with none says so.
- **Presenter view**: `DeckView` takes `presenter` (the notes always open at half the height, with what comes next and the time since it began) and `step` with `onStep`, so a host can hold two views of a deck on the same step. In the document page a Presenter view button turns it on, and every window presenting the same deck stays on the same slide and step: through the host's records (`present/main`) in a Claude artifact, where a page cannot open a window, and between a browser's own windows otherwise. The room's window shows the slide alone.
- **Escape**: `DeckView` calls `onExit`. In the document page (`surfaces-document.js`) Escape leaves Present, or Read for a report, and returns to the editor whether or not the whole screen was on, with focus back on the button that began it.

*In `components`, `page`, `runtime`.*

A page's reader no longer sees a developer's notice or a database's error in place of a table, chart or number.

- **Changed: a component that depends on a choice nobody has made waits quietly.** A table, chart or number whose `filters` read a path nothing has written yet draws one plain line, its own `emptyMessage` or "Make a choice above to see this.", instead of "The filter on supplier_name has no value yet." The agent gets an `advice.filter` note saying which filter waits; filters that cannot be read are a plain line too, with the reason in `data-error`.
- **Changed: a query that fails reads plainly.** Pages drawn by `SurfaceView` show the author's `errorMessage`, else "This could not be shown right now.", where the database's text used to be. The text goes to the agent as an `advice.query` note and stays in `data-error`. A test or host that read the database's text from the page must read `data-error`.
- **Changed: one failure state for every data component** (`QueryFailure`, exported). A failed table, chart, number or pivot shows a plain sentence, a "Try again" button, and the engine's text under "What went wrong" (closed when the page gave an `errorMessage`, open when it did not), in the page's own type instead of red monospace. The other data components show the same without the button. A test that read the alert's whole text must read `.sf-failure-line` or `data-error`.
- **New: `onError(message)` on the data components** (`DataMessages`), told the engine's text once for each failure.
- **New: `turnText` lists `advice.*` notes apart from what the person did**, under "Notes on what you drew".
- **New: a calculation written with aggregate calls works.** A chart measure `expression: "SUM(delay_days) / SUM(movements)"` with no `terms` was refused. It is now read as the same calculation with its terms named (`liftAggregateCalls` in `@surfaces-ui/data`).

*In `agent`, `components`, `data`, `spec`.*

A refused component says what would have been accepted.

- **Changed: validation messages name what is allowed.** `validateComponent` and `validateMessage` used to pass on the validator's own words ("Invalid input", "Invalid option: expected one of …"). A wrong value now lists the allowed ones (`variant must be one of "h1", "h2", …`), a number out of range says its range (`pageSize must be an integer from 1 to 100.`), a missing prop says what to give, and an unknown key lists the keys the component takes and the closest match (`"varient" is probably "variant"`). Messages written by hand on a schema are unchanged. Code that matched the old wording must match the new.

*In `document`, `spec`.*

A page with no agent can say so when it is checked: `validatePage(page, catalog, { events: [] })` reports every control that only sends an event, since pressing it would do nothing, and says to run `setValue` in its place. Pass the names your host handles to allow those. `unheardEvents(components, heard)` is the same check for a host that reads A2UI messages itself. Without `events`, nothing changes.

*In `document`, `spec`.*

A report or a dashboard becomes a deck in one call. `deckFromReport(report)` and `deckFromPage(page)` set what is already written out as slides: the title on an opening slide, a row of `Stat` numbers as a slide of tiles, each chart or table as a figure slide with the words before it beside it, and a part that is only words as a slide of points. The deck is a `DeckDocument` like any other, so it opens in the deck editor and its charts are charts in the PowerPoint file. In a document page, a report has two new buttons: "Slides" saves that PowerPoint file and "Deck" saves the deck to go on working on.

*In `page`, `spec`.*

A select filter for a page, and an editor a keyboard can scroll. `FilterSelect` is a labelled choice of one column's values (a select, a bar of up to six with `display: "segmented"`, or chips with `multiple`) that writes an `eq` or `in` filter into a page's shared filter list, beside `FilterSearch` and `DateRangePicker`; the choices are `options` or the column's distinct values read by the database, and `words` shows codes as words. A catalog component can check props together with `refine`. An SQL or code editor whose text is taller or wider than its box is now a keyboard stop, so what is out of view can be reached without a mouse.

*In `components`, `document`, `spec`.*

A shorter prompt for agents that build pages, and a search box. The generated page prompt (`docs/catalog/agent-prompt.md`) is now less than half its size: it writes the components a page, report or dashboard is made of in full (`pageAnalyticsComponents`), lists the rest by one line for the `component_docs` tool, and says a prop line once when three or more components share it (`sharedProps`, on by default in `catalogPrompt`). Every component in full is in `agent-prompt-full.md`. `FilterSearch` is a labelled search box over one text column that writes a `contains` filter into a page's shared filter list (`withTextFilter` and `textOfFilters` in `@surfaces-ui/data`). A `Row` child that is not drawn no longer keeps its share of the width.

*In `components`, `data`, `document`, `spec`.*

A smaller page prompt for an agent that can look a component up.

- **`corePageAnalyticsComponents`**: `pageAnalyticsComponents` without nine specialist components (`specialistPageComponents`: MetricTree, CohortGrid, SmallMultiples, TreeTable, GeoMap, DecisionCard, StepFlow, Masthead, SideNav). Pass it as `catalogPrompt(catalog, { components })` when the agent has the `component_docs` tool (`componentDocsTool` in `@surfaces-ui/agent`): the nine are then listed by one line each and read when a page needs one. The prompt is about a fifth shorter (`docs/catalog/agent-prompt-core.md`).
- An agent with no such tool keeps `pageAnalyticsComponents`, which is unchanged.

*In `spec`.*

A table's headings read as words.

- **Changed: `DataGrid` shows a column name as words by default.** `customer_name` is headed "Customer name", `orderedAt` "Ordered at", `customer_id` "Customer ID". Only the heading changes: sorting, filtering, exports and the heading's tooltip keep the column's own name, and a heading given in `columns.labels` is shown as given.
- **New: `rawNames` on `DataGrid`** keeps the names as they are, for a tool whose reader writes SQL. `QueryResult` and `ObjectDetail` use it, so the SQL workspace and the schema explorer are unchanged.
- A test or script that found a heading by its column name must use the words, or pass `rawNames`.
- **Changed: `columnWords` reads `id` as "ID"** however the name is written (`customer_id` is "Customer ID", where it was "Customer id").

*In `components`.*

A document's tables can be saved as CSV files. `rowsToCsv(rows, columns?)` writes rows already held whole as CSV, with text a spreadsheet would run as a formula defused. In a document page, a deck and a report both have a "CSV" button: one file for one table, a zip of them for more.

A document page's files moved out of the editor's panel into the bar at the top: one button (PowerPoint for a deck, Word for a report) and a "Save and export" menu with every other file, the data, and the document itself as "Save as JSON" and "Open a JSON file". A report's outline is set from the left; its lines were centred.

*In `components`, `page`.*

Every data component's failure has "Try again".

- **New: "Try again" on the rest of the data components.** A failed sparkline, bullet graph, small multiples, map, box plot, correlation, table comparison, cohort grid, metric tree or row list asks its query once more, as tables, charts, numbers and pivots already did. `useQueryState` and `useMeasure` return `retry()`.
- **Changed: a failed table's footer no longer says "Query failed".** The failure in the table's body says it once. The `grid.failed` label is gone.
- **New: a switch that keeps a failure's reason from readers.** A database's error can name tables, columns or SQL. Wrap a page in `<FailureReasons>` (or pass `hideReason` to one `QueryFailure`, or `hideFailureReasons: true` to `mountPage`, `mountApp` and `mountDeck`) and a failed query shows its sentence and "Try again" with no "What went wrong" and no `data-error` in the page. `onError` is still told the text, so a host or an agent can act on it.

*In `components`, `page`.*

A `Table` that holds its own rows is written as a real table in the PowerPoint, Word, HTML and Markdown files. Before, a deck's PowerPoint file showed "Table (not exported)" in its place unless the host could take a picture.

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

*In `components`, `document`, `page`, `runtime`, `spec`.*

### Fixed and improved

Charts and tabs fit a phone-width page. Found by drawing model-written pages 390 px wide.

- **Funnel**: stage names take the room the longest needs and wrap; they were cut off at the chart's edge.
- **Legend**: one that does not fit a line wraps onto up to three lines before it pages; a paged legend cut its last name mid-word.
- **Axis numbers**: an axis that reaches ten thousand writes every tick short ("3K 6K 9K 12K"), and numbers under bars on their side no longer run into one another.
- **Tabs**: more tabs than the width holds scroll inside the strip; a fourth tab made the whole page scroll sideways.
- **Series order**: a split chart's series come in the same order, and the same colours, on every load; they followed whatever order the database returned rows in.

*In `components`, `page`.*

`nodeTestConformance` takes `node:test`'s own `before`, `describe` and `it` in TypeScript. Under strict TypeScript they were refused (TS2322: a test's body was typed as returning `unknown`, and `node:test` wants `void | Promise<void>`), so the call had to be handed a wrapped `it`. `NodeTestLike` and `VitestLike` now type the body as `TestBodyLike`, with a context of `TestContextLike` (`skip`) in place of `any`; both are exported from `@surfaces-ui/data/conformance`. A hand-written runner object whose `it` body returned a value other than nothing needs it to return nothing.

*In `data`.*

The `DeckEditor` component page now says that `ask` may answer with `{ text, model }`, so the chat names the model under a reply.

*In `spec`.*

A code editor whose text is taller or wider than its box is a keyboard stop of its own, so the text out of view can be reached by keys.

*In `components`.*

Small clean-ups found by a linter, with no change to what anything does or looks like: imports nothing used are gone, and the stylesheet rule for a pill (`.sf-pill`) no longer sets its least height twice (the second, which already won, is kept).

*In `chat`, `components`, `dev-server`, `devtools`, `document`, `runtime`, `seeds`, `spec`.*

Two fixes to themes.

- **The Broadsheet and Atlas looks get the muted chart colours they ask for.** Their charts were drawn in the full tested colours and opened with an orange, because too few quiet hues stood apart from a quiet accent (a brass, a salmon). A quiet hue may now be a little deeper or paler beside such an accent, still 3:1 on the theme's surfaces and still passing every series check, so both looks lead with their own accent, and so do `muted` and `ink` on every built-in theme with a coloured accent. Themes whose tone already applied keep the colours they had. A theme whose accent is a grey (Mono, High contrast) has no colour to lead with: a `chartTone` in a request is now reported in `problems` and the theme keeps its charts, where before it was given another theme's colours with nothing said. `chartColorsLedBy` answers with nothing where `chartColorsFrom` falls back.
- **An accent too faint for a background is still moved until it can be seen, and now says so.** `applyThemeRequest` adds to `problems` that the accent was too faint against the light or dark background and names the colour used in its place (white on Ink: `#8F8F8F` in light, white kept in dark), and lists the entry in a new `adjusted`, which sets what was changed apart from what was refused. It is shown wherever theme problems are: above a surface, page, deck or report, beside a `ThemeSwitch`, in an office file's `officeLook().problems`, in a document page's `status/main`, and under the accent box of a document's Look section. A theme edit with such an accent is kept, not refused (`checkedTheme` gives `adjusted`).

*In `document`, `page`, `spec`, `tokens`.*

The page scripts are smaller, and draw and check what they did.

- **`surfaces-page.js` is 449 KB gzipped (was 478) and `surfaces-connected.js` 486 KB (was 515).** Their builds leave out the catalog's descriptions: prose for an agent's prompt, the docs and an editor's list of components, none of which these two scripts hold. What a page may contain, and every word of a refusal, is the same.
- **All three scripts leave out the code that writes a schema as JSON Schema**, which nothing in them calls: 5.5 KB each, so `surfaces-document.js` is 557 KB (was 563). It keeps the descriptions, since its editors and its chat read them. A contract or a component of the page's own given as JSON Schema is still read.

*In `page`.*

A chart whose x is a month keeps the months in calendar order. Before, a bar chart sorted its bars largest first even when the categories were "01" to "12" (read as "03, 02, 05, 04, 01, 06"), and "2025-03" codes were shuffled by size too.

- **Fixed:** a category that is a place in the calendar is drawn in calendar order, split or not, unless `sort: "value"` is given: a month's name ("Mar", "March"), a "YYYY-MM" or "YYYY-Qn" code, and a month of the year (1 to 12 as a number or "01" text) in a column whose name says month.
- **Fixed:** a category with no value is drawn under "null" when bars are sorted by x, as it is when sorted by size, rather than as a bar with no name.

*In `components`.*

`NavBar` folds its sections into the menu whenever they do not fit beside the brand and the actions, not only under 48rem, so a site with many sections never has them overlap. Before it folds it marks itself `data-compact`, so a host can shrink what it put in `actions` to icons first.

*In `components`.*

A deck's PowerPoint file keeps its facts, its links and its tables' columns.

- **Facts and links are text.** A `KeyValue` and a `Link` on a slide, alone or in a `Column` with other words, are written as text. Where no picture of them could be taken, as in a Claude artifact, the whole column was a dashed box reading "Column (not exported)".
- **A table has the grid's own columns.** `columns.order`, `hidden`, `labels` and `widths` are followed: the file had every column in the query's order, equally wide, under its raw name ("Ms" for a column labelled "Median milliseconds").
- A column with no number in it is set to the left. An empty one was set to the right as if it held numbers.

*In `page`, `spec`.*

Text that code scanning flagged as slow to read or not fully escaped is now read in one pass and escaped whole.

- **Long input no longer slows a parser.** Trimming a statement (`trimStatement`), an address's or a location's trailing slashes, a Teradata type's brackets, a dictionary-encoded Arrow type, a DataFusion error's code, a table name made from a file name and a pill id are read once from one end, where a pattern went back over a long run of one character. What each returns is unchanged.
- **A backslash is escaped wherever a bar or a dollar sign was.** A Markdown table cell in a context pack and in a component's reference page, and a dataset name matched in a pipeline's query.
- **`toElements` writes a component's name into HTML only when it is letters and digits**, and an id inside a comment cannot end the comment. A component with any other name is left out with a comment saying so.

*In `agent-loom`, `agent-openai`, `components`, `data`, `datasource-duckdb-wasm`, `discovery`, `document`, `engine-datafusion`, `engine-duckdb`, `engine-teradata`, `pipelines`, `seeds`, `sql`.*

`surfaces-mcp --help` (or `-h`) prints the commands and their options and exits; it used to start the server and wait. `--version` (or `-v`) prints the version. A first argument that is not `install`, `setup` or `--config` now prints the help to stderr and exits with code 2 and starts nothing. With no arguments the server runs, as before.

*In `mcp`.*

A table no longer hides its last row or two under its bottom edge. When a numeric `height` would cut off no more than three rows, the table grows to show them; with more cut off it keeps to `height` and scrolls as before.

*In `components`.*

A table in a chat reply, or any Markdown in a narrow place, now keeps its words whole and scrolls sideways when it is wider than the room. Before, the cells broke words between any two letters, so a five-column table in a chat panel shrank to a column of single letters.

*In `components`.*

Shorter catalog entries for Chart, Row, DateRangePicker and FilterSelect, and a shorter padding note: the same rules in fewer words, about 1,900 characters off the page prompt.

*In `spec`.*

## 0.13.0 (2026-12-25)

### New

The deck editor has a toolbar above the slide (Previous, Next, Undo, Redo and the host's controls), and its slides are listed down the left as thumbnails: each slide drawn whole and scaled to the list. What every slide carries is a panel of its own. `DeckView` takes `bar` (`"bottom"`, `"top"` or `"none"`) to say where its controls go. The canvas grid is fainter.

*In `components`, `runtime`, `spec`.*

A document's data is easier to change. The Data panel has a grid of a table's own rows to type in (cells, column names, rows and columns added and removed), cells copied from a spreadsheet paste in from the cell in hand, pasted into a column's name they bring their headings, and "New table" starts an empty one (`cellFromText`, `setRowCell`, `addRow`, `removeRow`, `addColumn`, `removeColumn`, `renameColumn`, `pasteCells`). The deck's chat is shown the tables and may add, replace or remove one (`DeckChat` takes `data` and `onData`; `deckEditPrompt` takes `data`, `deckEditRequest` the tables, and `parseDeckEdits` answers with `data` too). `mountDocument` takes `sources`, so a table can be read, and read again, from a database through the viewer's connector (`connectorQuery`). A page lists the connectors it was granted and offers each without being named them, and where none is granted the Data panel says how to have one connected (`noSource` on `DataPanel`, `DeckEditor` and `ReportEditor`). `connectorQuery` reads any connector that answers with data: one with no tool that takes SQL has the host's model choose a granted tool for the request, and an answer in an unknown form is read from the longest list of records in it or from where the model says the rows are (`findRecords`, `rowsAt`), the values always the connector's own.

*In `components`, `document`, `page`, `spec`.*

Add `surfaces-document.js` to `@surfaces-ui/page`: `surfaces.mountDocument(element, file, { host })` draws a deck or a report to work on, with its editor, a presenting view and its files. With a host that keeps records (a Claude artifact) the document is kept a record for each slide or block, so a person's change and an agent's are each one small write. `DeckEditor` takes `print={false}` for a host whose pages cannot print.

The new `surfaces-documents` plugin publishes a document this way from Claude.

*In `page`, `spec`.*

`Workspace` can show a column's panels one at a time. A layout's `oneAtATime` puts the open panel of each column alone at full height, and the rail brings another forward in its place. It is the host's choice: the rail has no switch for it, and `showOneAtATime` turns it on or off in a layout a host holds. The deck and report editors now show their panels one at a time.

*In `components`, `spec`.*

## 0.12.0 (2026-12-24, not published to npm)

No package was published to npm at 0.12.0; these changes first reached npm in 0.13.0.

### New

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

A report is a fourth kind of document, for what is written to be read: `ReportDocument` in `@surfaces-ui/document` is a title and blocks in reading order (headings, Markdown text, figures and page breaks), a figure being any component of the catalog. It is read with `parseReport`, checked with `validateReport` and changed with `editReport`, as a deck is, and `reportPromptLines` tells an agent how to write one. `ReportView` draws it as one column that flows, and printed it is set on A4 or Letter sheets with the report's header, footer and page numbers in the margins, headings kept with what follows and figures kept whole: a PDF with no server. `ReportEditor` (in `@surfaces-ui/spec/react`) is the report with an outline, settings and the component library beside it; text is typed where it stands, blocks are dragged to reorder, and components are dragged in. `reportToDocx` (in `@surfaces-ui/spec/docx`) writes a Word file with real headings, lists, tables of the host's data and pictures, and `snapshotReportFigure` takes the picture of a chart for it. `reportToHtml` (in `@surfaces-ui/spec/html`) writes the same report as one HTML file with its styles and pictures inside, headings that can be linked to and a contents list of links, with no script and nothing fetched: a page of documentation to keep in a folder or put on any web server. Its Markdown also takes fenced code, tables and quotes. `reportToMarkdown` (in `@surfaces-ui/spec/markdown`) writes the report as a Markdown file for a repository or a wiki: the text as it is, tables as Markdown tables, and each picture as a file to save beside it.

A document can keep the rows its charts and tables read. `DocumentData` in `@surfaces-ui/document` is tables by name, each with its rows as they were read, when, where from (a query on one of the host's sources, or a file a person gave) and the steps that shape them: keep or drop columns, rename, filter, read a column as numbers or dates, work out a column, total by columns, sort and limit. `applyTableSteps` and `documentTables` give what is read; `readTableFile` reads a CSV, TSV or JSON file; `editDocumentData` changes it with `DataEdit`s; `refreshDocumentData` reads tables again and keeps the rows of one that fails. A deck's package file holds the same tables, steps included. `DataPanel` (in `@surfaces-ui/spec/react`) is all of that for a person, and `DeckEditor`, `ReportEditor` and `CanvasEditor` show it when given `data` and `onData`, with `sources` and `runQuery` for a host that has live sources.

*In `document`, `spec`.*

Documents: joins, undo for data, a report file, and charts that can be edited in PowerPoint and Word.

- **Joins.** A table kept with a document takes a `join` step: it adds the columns of another of the document's tables where the `on` columns are equal ("inner", or "left" to keep rows with no match). The other table is read after its own steps. `shapeDocumentTable(data, name)` shapes one table with its joins, `applyTableSteps` takes a third argument that answers with another table's rows, and the Data panel has "Join another table". A table that another joins cannot be removed, and a rename is followed.
- **More rows.** A table kept with a document holds 250,000 rows (it was 50,000), which is what an engine answers with at most. A join stops at the same number.
- **Undo for data.** In the deck, canvas and report editors a change made in the Data panel (a table added, a step set, rows read again) is a step in the same history as a change to the document: Undo and Redo take them in the order they were made. `useHistory` takes the second value as `also`.
- **A report's package file.** `ReportPackage` (`parseReportPackage`, `validateReportPackage`, `reportImageNames`, `reportPackageAddress`, `reportPackageTables`, `reportPackageAsOf`, `refreshReportPackage`) is one JSON file with a report, the pictures its figures name and the rows it reads, as `DeckPackage` is for a deck.
- **Charts to edit in PowerPoint and Word.** Where the host gives `rows`, `deckToPptx` and `reportToDocx` write a bar, line, area or pie chart on one scale as a chart of the program's own, with its numbers in a workbook inside the file, so it can be restyled and its numbers changed there. The result lists them as `charted`. Such a chart is drawn by the program and does not look exactly as it does on the page; pass `charts: "pictures"` for pictures as before. A chart with no such form (a scatter, a heatmap, two scales, a calculation, dates in buckets) is still a picture. `@surfaces-ui/spec/office-chart` exports `officeChartData`, `officeChartXml` and `officeChartWorkbook`.

*In `document`, `spec`.*

Catalog components as HTML elements, as a trial: `surfaces.defineElements({ theme })` draws `<sf-chart>`, `<sf-metric>`, `<sf-data-grid>` and the other components that do not lay others out wherever a page's own HTML places them. The elements share one data model, so a filter bar, a chart's bar or the page's own script (`setData`) filters every view, and each element is checked against the catalog before it is drawn. A page can add components of its own (`components: { RouteMap: { props, draw } }` is `<sf-route-map>`), with props as JSON Schema and a `draw` in plain DOM; they are checked and share the data model like the catalog's.

*In `page`.*

A theme's charts can lead with its own accent (`chartColorsFrom` in tokens; the page script uses it for a theme given with no `charts`), and the catalog's `Chart` takes `splitSlots`, so a value of `splitBy` keeps one of the theme's series colours in every chart.

A figure without its card, and chart colours that follow a theme's accent. `Metric` and the catalog's `Stat` take `plain`, which draws the label and the number alone for a page that lays its own figures out; `--sf-figure-size` sizes the number. `chartColorsNear(accent)` gives the tested series order that leads with an accent's hue, and the page script uses it for a theme passed with no `charts`.

A table without its box, and a figure in a page's own face. `DataGrid` takes `plain` (a catalog prop too): rules alone, with no outer edge, no filled header or footer, no striped rows and no query time, for a page that sets its own tables out. `--sf-figure-font` and `--sf-figure-weight` set the face and weight of a `Metric`'s or `Stat`'s number, beside `--sf-figure-size`.

A look in the theme. A theme takes `display`, a named face for headings and headline figures (`didone`, `grotesque`, `condensed`, `old-style`, `mono`, or `body` for the theme's own font), and `chrome`: `panes` gives each figure, card and table its box, `rules` draws them with lines alone. Both are in a theme request, so a page's `theme`, a surface's `surfaces_theme` and `ThemeSwitch` take them, and `ThemePicker` offers them.

Quieter charts, a data face and outlined chrome. `chartColorsFrom(theme, tone)` takes a tone for the colours beside the accent: `muted` (the tested hues at six tenths of their strength) or `ink` (greys of the text first); each set is checked as the full one is and holds about four colours. A theme request takes it as `chartTone`, and the page script on a theme with no `charts`. A theme takes `dataFace: "display"`, which sets a figure's label, a table's headings and cells and a chart's axis and legend text in the display face (`--sf-font-data`), and `chrome: "outlines"`, a hairline box with square corners and no fill round each figure, card and table.

Five looks as built-in themes: `Broadsheet`, `Swiss`, `Zine`, `Atlas` and `Logbook` (`lookPresets`; `builtInThemes` is the presets and the looks). Each is chosen by name wherever a preset is: `presetByName`, a theme request's `preset`, `ThemeSwitch`, the page script's `theme`, and `ThemePicker`, which also gains controls for the data face and the chart tone. `docs/looks.md` explains what a look is and how to write one.

`Masthead` and `SectionHead`: a page's furniture as components, in the layout of a look (`plain`, `broadsheet`, `swiss`, `zine`, `atlas`, `logbook`), following the theme's look when no `layout` is given. Both are in the basics catalog, so an agent's surface, a page document and a plain page (`<sf-masthead>`, `<sf-section-head>`) can have them.

`toElements` (`@surfaces-ui/document`) writes components as the tags `defineElements` draws; each component's generated docs page ends with its tag, and `docs/html-elements.md` is the guide to custom pages in plain HTML.

*In `components`, `page`, `spec`, `tokens`.*

## 0.11.2 (2026-12-16)

### Fixed and improved

A component picked in the dev tools is now always scrolled clear of the drawer, also when it sits in a scrolling area inside the page, such as a chat's message list. Before, it could be left partly under the drawer, depending on where that area happened to be scrolled.

*In `devtools`.*

## 0.11.1 (2026-12-15)

### Fixed and improved

The help chat (`MiniChat`) can be seen and tried in the Components area, not only on the Chat page.

- **A help chat part on `Chat` and `AnalyticsChat`.** Their component pages switch the help chat (`replyActions.help`) on and off apart from the rest of the reply toolbar. Turned on, each finished reply has a help button that opens `MiniChat`; the JSX shown includes `replyActions={{ help }}` only then. The help agent on these pages is a script, not a model.
- **`MiniChat` has a page of its own.** A host can place it from a help button of its own, about one reply (`about`, a `ReplyContext`) or about nothing in particular. Its props and callbacks are described in `docs/components/MiniChat.md`, and `miniChatDoc` is exported with the chat's other app components.
- **App component parts can name one entry of a prop.** `describeAppComponent` accepts a part such as `replyActions.help`, and `appComponentCode` writes it into that prop. A component with no attributes is written `<Name />`, without a stray space.

*In `chat`, `components`.*

## 0.11.0 (2026-12-14)

### New

An agent can ask a person for something without stopping its run, and trees, files and tree tables can show which rows can be picked.

- **`AskCard` and `AskPointer`.** One card for every way an agent or a step of a run asks a person for something: a written answer, a choice, a file, a connector, an approval of held SQL or a review of a result. Each kind answers through one `onAnswer({ kind, action, ... })`, and in the catalog through one `answer` event. While the answer is sent, only the button pressed shows progress and the others wait; once sent, the card shows what was answered. SQL too long for the card is cut short with "Review the full SQL", and approving happens in that view. A file is handed to the host and never uploaded by the card. `asker` is optional, so the card names no agent when there is none. `AskPointer` is a line in a thread that points back to a question still waiting and takes the person to it.
- **Pick rows by check mark.** `ObjectBrowser`, `FileBrowser` and `TreeTable` take `checkboxes`, off by default: a check mark on each row that can be picked, pressed to add or remove it (Ctrl or ⌘ click, Shift click and Space still work). `TreeTable` gains `selected`, `defaultSelected` and `onSelectedChange`. All three take `checkboxes` in the catalog too, and a `TreeTable`'s picks come back as its `selected` control.
- **Query artifacts show their rows.** In a chat's Artifacts panel, an opened query shows its first rows under its SQL, read-only and paged in SQL. `ArtifactList` takes `sourceId`, and `AnalyticsChat` passes its source.
- **`DataProfile` tooltips.** A histogram bar shows its range, rows and share on hover. The quartile band and the filled meter have tooltips too. The histogram takes focus, and the arrow keys step through its bars, which are read aloud.
- **Tab and segment tracks match their card.** A new token, `--sf-color-track`, is drawn from the card's colour rather than the page's. A tab bar on a card in a theme whose page and cards differ in hue no longer sits in a grey strip.
- **Smaller fixes.** `Button` honours an `aria-disabled` it is given: it is drawn disabled, a press does nothing, and it keeps focus. `Dialog` and `ConfirmDialog` stay centred under a host's CSS reset that takes away the browser's `margin: auto`.

*In `chat`, `components`, `spec`, `tokens`.*

## 0.10.0 (2026-12-14, not published to npm)

No package was published to npm at 0.10.0; these changes first reached npm in 0.11.0.

### New

Alerts on a number. A rule is one summarised number from a read-only query held against a limit: above it, below it, or outside a range. `alerts.proto` is the contract (`AlertService`), `Alerts` the interface a team implements, `checkAlert(rule, dataSource)` the plain function a backend calls from its own scheduler, and `memoryAlerts` the reference for tests and demos. `AlertList` shows each alert's state, last value, since when and how its last checks went, with check now, mute, "Tell me" and delete; `AlertEditor` writes or changes one and can try it before saving. Both are catalog components, so an agent can propose an alert for a person to save. The library schedules nothing and sends nothing: your backend runs the checks and tells the subscribers.

*In `components`, `data`, `proto`, `spec`.*

New components: `Breadcrumbs` (with a menu to switch to a sibling level), `Accordion`, `Avatar` and `AvatarGroup`; `DataProfile` (every column's fill, distinct values, range and distribution), `BoxPlot`, `CorrelationMatrix`, `TableCompare` (what changed between two sets of rows) and `DataFreshness`; `QueryHistory` and `QueryParameters` (`findParameters`, `bindParameters`).

`DataGrid` pins columns (`columns.pinned`, and "Pin column" in the header menu), marks cells or rows by rule (`rules`) and draws bars behind numbers (`bars`), and opens a cell's whole value or a row to read (double click, Space, or the cell menu; `detail={false}` turns it off). `Chart` draws reference lines (`references`) and `Metric` compares its number with another set of rows (`compare`). The catalog's `DataGrid`, `QueryResult`, `Chart` and `Metric` take the same props.

*In `components`, `spec`.*

Catalog search and table detail work inside the MCP app page. `DataSearch`, `ObjectDetail`, `RelationshipGraph`, `AskData` and `ContextBuilder`, drawn through `render_surface` or `show_dashboard`, are now answered by the server's `discovery` backend through a new hidden tool, `surfaces_discovery_rpc` (`mcpDiscovery` on the page side). The tool is read-only and for the app only: the model cannot call it, and nothing can be saved through it, so editing a description, certifying data and saving a context pack are refused in the page with a plain sentence. The `surfaces-mcp` server needs no new setting. A host that calls `registerSurfacesApps` itself passes a full `Discovery` as `discovery` to get this; one with `search` alone keeps `search_data` for the model as before.

*In `mcp`.*

What a conversation made, where its data belongs, and a bar along its top:

- **Artifacts.** `threadArtifacts(thread)` lists what a conversation has made, each a pointer into the thread: every component an agent drew and every query a step ran, with the question that led to it and who answered. `ArtifactList` shows them newest first, filtered by kind and searched; a row opens in place on the component itself (drawn from the thread's own surface) or the SQL, and "Show in conversation" brings its reply into view. `AnalyticsChat` takes `artifacts` (true, or `{ actions }` for what the host offers for one, such as saving it) and puts an Artifacts panel on the rail. An action may answer with what it did (words, or a link), said under the row; one that throws shows its message as a problem. `artifactPage(artifact, surface)` turns a drawn component into a page a library can keep.
- **A header.** `ChatHeader` is a bar along the top of a conversation: its name (and Rename, once it is saved), how many artifacts it has, a History menu of the recent few ending in "View all…", and New. `AnalyticsChat` shows it when there are `sessions` or `artifacts`; `header={false}` leaves it out.
- **Domains in Data.** `DataPanel` (and `AnalyticsChat`'s `browse`) takes `domains` (`DataDomain`: a named subject area over tables, with a sentence about it) and shows a Domains tab first: attach a whole domain, or open it and attach one table. `domainsFromKeys(sourceId, tables)` reads domains from a schema's foreign keys for a source nobody has described yet; `domainRefs` turns one into the references a message carries.

Each message in a `MessageList` now carries `data-message-id`, and a reply can take focus, so a host can bring one into view.

*In `chat`, `components`.*

Editing code:

- `CodeEditor`: one editor for SQL, Python, Go, JavaScript, TypeScript, JSX, TSX, HTML, CSS, JSON, Markdown and YAML, each loaded only when used, with completion, folding, bracket matching, search and replace (Cmd/Ctrl+F), run on Cmd/Ctrl+Enter, format on Shift+Alt+F, and `problems` marked where they are. JSON is checked as it is typed. `codeLanguageOf` tells the language from a file's name.
- `SqlEditor` is the same editor: it gains search and replace, folding, format on Shift+Alt+F (`formatSql`, through sql-formatter; Teradata is laid out as standard SQL), `problems` beside `error`, and Teradata's and DuckDB's own words for highlighting and completion (`QUALIFY`, `ZEROIFNULL`, `READ_PARQUET`, `SUMMARIZE` and the rest). A schema's columns may carry a `type` and a `description`, shown in the completion list; `useSqlSchema(sourceId, { details: true })` reads them from the source.
- `formatSql(code, dialect)` and `formatJson(code)` for formatting outside an editor.

A label or link drawn as a button (`.sf-button` on anything but a `button`) now centres its words, as a button does; a file picker's label had them at the top.

*In `components`.*

Add `CohortGrid`, how groups that began at different times hold up over the periods after (retention by signup month), and `MetricTree`, a headline number broken into the numbers that drive it, each saying how far it moved. `Chart` takes `band`, the range its first measure was expected to stay in, read from two columns of its query: a strip behind the measure, a ring round each point outside it, and those points named beneath the chart. All three are in the analytics catalog, so an agent can draw them.

`DataFreshness`'s card now has the theme's rounded corners; it named a radius that does not exist and was drawn square.

*In `components`, `spec`.*

Column-level lineage. `lineage.proto` is the contract (`LineageService.GetColumnLineage`): tables and the edges between their columns, each saying how one is made from the other (copied, computed, summarised, or only choosing the rows) and the expression where the backend has it. `Lineage` is the interface a team implements; `traceColumns` and `sliceColumnLineage` are the walk as plain functions, and `memoryLineage` the reference for tests and demos. `ColumnLineage` draws tables as cards of their columns with a line from each column to every column made from it; choosing a column lights what it is made from and what it feeds, says so in a sentence and lists the links in a table. `ColumnLineageView` reads the same from the backend. Both are catalog components. The library works no lineage out and parses no SQL: your backend answers from what it already knows.

A diagram that cannot shrink enough to fit its box (`usePanZoom` with a `min`) now starts at its start, where it was centred with both ends cut off.

*In `components`, `data`, `proto`, `spec`.*

Add `QualityScorecard`, data quality over time: every check of every dataset with how it stands now, how long it has stood that way and how it went in each of the last runs, failing checks first, with what began failing and what recovered in the latest run. `PipelineQuality` reads the same from a `Pipelines` backend's own runs (`getPipeline` and `listRuns`; no new call for a backend to implement), and `qualityOf(pipeline, runs)` gives the scorecard's data from them. Both are in the analytics catalog.

*In `components`, `spec`.*

Dates and times in forms are chosen on the library's own controls, and every code view is highlighted.

- **Dates and times.** `Form`, `RecordForm` and `DateTimeInput` no longer draw the browser's date box. A date is a `DateField`; a date and time is a `DateField`, the new `TimeField` and the zone the two are read in (yours, UTC or any other), kept as one moment in UTC and written beneath in UTC. Changing the zone shows the same moment on another clock and never changes the value. `TimeField` reads a time typed on either clock (`14:30`, `2:30 pm`) and offers the hours and minutes as buttons on a 12-hour or 24-hour clock. `Calendar` has a list for the month and one for the year. `DateField` takes `id`, `labelledBy`, `name`, `required` and `disabled`. New helpers: `parseTime`, `formatTime`, `hourCycleOf`, `zonedMoment`, `zonedParts`, `zoneOffset`, `zoneText`, `localZone`, `zoneList`.
- **Buttons beside a box.** The calendar's button is a bordered button the same height as its box, and an icon-only `Popover` button centres its icon.
- **`ContextBuilder`** draws what the agent receives: Markdown as headings and tables, JSON highlighted. Copy still gives the text as written.
- **`Markdown`** no longer reads an underscore inside a word as emphasis, so `orders.customer_id` keeps its underscores.
- **Code views.** `AlertEditor`'s query, a lineage link's expression and a chat tool step's JSON or SQL are highlighted, and an approval's JSON details are edited in the JSON code editor. `guessLanguage` says whether text nobody named a language for is JSON or SQL.

*In `chat`, `components`.*

Agent help in `CodeEditor` and `SqlEditor`: pass `assist` (an `EditorAssist`) for suggestions shown greyed after a pause in typing (Tab takes one), a Fix on each marked problem as one undoable change, and Explain, each saying who answered. `agentEditorAssist(backend)` in `@surfaces-ui/chat` makes one from any `AgentBackend`.

*In `chat`, `components`.*

An agent that only answers in words can be made with `draws: false`: the model is not offered `render_surface`, so a question to it is sent alone. Give the editors' help one of these. A reply that reached the model's limit on length now ends in a `CUT_OFF` error that says so, also when it was plain text or when the model used all of its room before its first word; before, it ended as if complete. When an agent says that a query cannot be written or fixed, `CodeEditor` and `SqlEditor` show its words as its answer, with who gave it, instead of as a failure: `write` and `fix` of an `EditorAssist` may leave out `code` (`AssistChange`).

*In `agent`, `agent-anthropic`, `agent-openai`, `chat`, `components`.*

`CodeEditor` and `SqlEditor` can be dragged taller or shorter by a handle on the bottom edge (arrow keys too; Enter gives the height back to the text). `resizable={false}` turns it off.

*In `components`.*

`SqlEditor` completes each dialect's everyday functions with their arguments. An `EditorAssist` may `write`: a box under the editor takes a description and the answer replaces the text as one undoable change (`agentEditorAssist` asks the agent with the tables it may use). The editors' resize grip is always shown. `QueryResult` says how long the table's answer took and reports it with the row count through `onLoaded`.

*In `chat`, `components`.*

A JSON editor that knows a catalog: `CodeEditor` takes `schema` for JSON, offers the keys and values that fit with their descriptions, shows a key's description on hover, and marks what does not fit with the name probably meant. `catalogEditorSchema(catalog, "page" | "components" | "component")` gives the schema for a catalog's components and pages; `jsonSchemaProblems` checks a text outside an editor. A host's `problems` are no longer cleared when JSON's own checks run.

*In `components`, `document`, `spec`.*

A toolbar under each finished chat reply, and a help chat about that reply. `replyActions` on `Chat`, `AnalyticsChat` and `MessageList` draws thumbs up and down, read aloud with stop, copy, a feedback form and a help button, each only when the host supports it. Help opens `MiniChat`: a small single-thread chat answered by a separate agent that only explains, told about the reply it was opened from. It never changes the main conversation; a new `handoff` agent event lets the help agent suggest a message for the main chat, which "Continue in chat" puts in the composer unsent. Ratings and help chats are kept in the thread (`ChatMessage.rating`, `ChatThread.asides`). New icons `dislike` and `read-aloud`; `placePanel` is exported from components; `ComposerHandle` gains `draft(text)`.

*In `agent`, `chat`, `components`, `icons`, `proto`.*

`SideNav` collapses to a strip of icons instead of a menu button. A mouse over the strip, or the keyboard in it, opens it over the page, which does not move; it folds again when the pointer leaves, on Escape, or on a press elsewhere. "Keep open" and "Collapse" at its foot replace the pin at its top, and under 40rem that button opens and closes it. Items take `count` and `countOf`, one with no `icon` shows its first letter, and `footerItems` and `mark` are new; the catalog's `SideNav` takes `icon`, `count`, `countOf` and `footerItems` too. Existing props work as before.

What changes for an app that already uses it: not pinned, it takes 3.5rem beside the page where it took a button's width; it no longer opens as a modal dialog with a dimmed page, a close button and held focus; `header` and `footer` are hidden while it is folded, and a `header` gets a mark before it. `drawerBox`, `stageBox`, `SIDENAV_LEAST` and `NavBox` are removed, since nothing is placed over the window any more, and the buttons named "Show … navigation", "Close … navigation" and "Fold away" are gone.

*In `components`, `spec`.*

Add `SmallMultiples` (one measure as a small chart for each value of a column, on a shared scale), `GeoMap` (a measure by place over GeoJSON shapes the host brings, with a table of the same values), `DateRangePicker` with `dateRangeFilters` (relative presets that stay relative, or fixed days), `ExportButton` (a query's whole result as CSV, streamed from the backend) and `TreeTable` (rows that hold other rows as a tree grid, with children fetched on open).

*In `components`.*

Add `Calendar` and `DateField`, a month of days drawn with the theme, and use them in place of the browser's date box: `DateRangePicker` now offers fixed days as "Custom", pressed on the calendar or typed, and `FilterBar`'s date value is a `DateField`. `TreeTable` scrolls past `height` and draws only the rows in view (`height`, `rowHeight`). `GeoMap` takes shapes that are already drawn flat (`projected`) and a `map` a host offers by name through `MapShapesProvider`. `SmallMultiples` draws `scatter` as well as `line`, `bar` and `area`. All five send `onContext` notes, and `SmallMultiples`, `GeoMap`, `DateRangePicker`, `ExportButton` and `TreeTable` are in the analytics catalog, so an agent can draw them.

A `DateRangePicker` no longer has the two date boxes it had: code that looked for them by their type finds text fields labelled From and To under "Custom".

*In `components`, `spec`.*

### Fixed and improved

A date and time field in a `Form` (and the catalog's `DateTimeInput` with `mode: "datetime"`) keeps the time a person chose on screen. Away from UTC it jumped by the reader's offset as soon as it was chosen (2:30 in the afternoon in Los Angeles read back as 10:30 at night) and moved again with each further change, because the stored UTC moment was shown as if it were local time. The value stored is unchanged: the same moment, in UTC.

*In `components`.*

Undoing a format, or any text a host sets in `CodeEditor` or `SqlEditor`, no longer takes back what was typed just before it. The editors' resize handle says its height to assistive technology before anyone has changed it.

*In `components`.*

The plain page script no longer carries `AlertList`, `AlertEditor` and `ColumnLineageView`. They read from a backend of their own, which `mountPage` and `mountApp` cannot be given, so in a plain page they only said one was missing. A page that names one now gets a notice saying the script does not carry it and where it is drawn. `surfaces-page.js` is 6 KB smaller gzipped (448 KB to 441 KB), and `surfaces-connected.js` the same (484 KB to 478 KB). `ColumnLineage`, which is handed its tables and links, is still drawn, and all four work as before in a React app.

In `@surfaces-ui/components` the lineage components that read from a backend are in a file of their own; every export is where it was.

*In `components`, `page`.*

`DataSearch` given a `height` scrolls its results when there are more than fit, each at its full height: before, every hit was squeezed to share the height and its name and details were cut through.

*In `components`.*

## 0.9.0 (2026-12-10)

### New

Three things for a host that draws a prototype or a product as an app (`AppView`):

- A `SideNav` item's `href` may be a route of the app (`/orders`), as a `Link`'s `url` may. Inside an app it opens in place; `validateApp` reports one that goes to no route. A catalog says where its own components hold an address with `links` on a component's definition. `SideNav`'s `onSelect` is now also given the click.
- `navigate` may carry values the app keeps in the address: a name in `values` that is not in the route's brackets and is declared in `state` with `keep: "url"` is set as the app goes there (`{ "to": "/orders", "values": { "region": { "@path": "/@event/value" } } }` opens `/orders?region=South`). This is how a chart's bar opens another page filtered to it. `validateApp` refuses any other extra name, and says why.
- `AppView` takes `pageClassName({ route, page })`: a class for the page on show, put on its surface's box inside the page's theme.

*In `components`, `document`, `runtime`, `spec`.*

Everyday controls for apps that are not only data screens: `Button`, `Dialog`, `TextField`, `Select`, `Checkbox`, `Switch`, `MenuButton` (with `MenuOption` and `MenuGroup`), `Notice`, `Tooltip`, `ChoiceCards`, `ChipGroup`, `PermissionPrompt`, `ToastProvider` with `useToast`, and `DiffView` (with `diffLines` and `parseUnifiedDiff`). `Popover` takes `icon`, `iconOnly` and `quiet`; a `SideNav` item takes an `icon`. A `Chart` given `chosen` outlines its chosen bars and names them beneath, and a catalog `Chart` with `select` does so by itself.

*In `components`, `spec`.*

A page that carries its own rows now draws under a Content Security Policy without `'unsafe-eval'` (a locked-down web view, an embed on a strict site). `memoryDataSource` and `pageDataSource` built their Arrow columns with Arrow's own builders, which run text as code; they now use `vectorOf` and `tableOf`, new in `@surfaces-ui/data`, which build the same columns without it.

*In `data`, `page`.*

### Fixed and improved

A confirmation first drawn open stays open in React's StrictMode. In development `ConfirmDialog` and every `useConfirm` question closed as soon as they opened, answered as Cancel.

*In `components`.*

`styles.css` and `styles.layer.css` are published minified: about 193 KB in place of 259 KB, and about 28 KB gzipped in place of 45 KB. The rules are the same; pages that load the stylesheet without a bundler get the saving. Safari also gets the `-webkit-` prefixes it needs for `user-select` and `mask-image`.

*In `components`.*

A segmented control's thumb slides to the chosen option without overshooting it. On the spring curve it ran past the label on the way (a fifth of a segment when moving two along, further for longer moves, and past the end of the bar for the last option); the wobble is now only the squish where it lands.

*In `components`.*

A chart over time marks its axis no finer than its buckets: monthly points no longer have day ticks between them, and a single bucket no longer reads as hours.

*In `components`.*

## 0.8.0 (2026-12-06)

### New

Generate whole apps. `appAgentPrompt` tells a model how to write an `AppDocument`, and `appTool` (`write_app`) returns `validateApp`'s problems to the model in the same turn. App documents take slot pages the host draws (`slots`), and `AppView` takes `navFooter` and `onPage`. `useHashLocation` routes an app with no router. `create-surfaces` now writes the app as one document, `src/app.json`, with a single shell, `src/main.tsx`.

*In `agent`, `page`, `spec`, `create-surfaces`.*

A smaller agent prompt. `catalogPrompt` and `surfaceAgentPrompt` take `components`: those are written in full and the rest of the catalog is listed with one sentence each. `componentDocs(catalog, names)` writes the rest on demand, and `componentDocsTool` in `@surfaces-ui/agent` gives it to a model as the read-only `component_docs` tool. `commonAnalyticsComponents` is a default set (19 of the analytics catalog's 70); with it the repo's agent prompt is about 42% of its full size. The app `create-surfaces` writes uses both.

*In `agent`, `spec`, `create-surfaces`.*

Check a generated app against the real data. `validateAppData(app, catalog, dataSource)` reports a `sourceId` that is not a source, SQL that fails (with the backend's message and position) and a column a component names that its query does not have: a filter's, a sort's, a grid's `rowKey`, a chart's fields, a `RowList` row's relative paths. Each distinct statement runs once for its column names and no row is read. A component definition takes `query` to say where its source, SQL and column names are; the analytics catalog's data components declare it. `appTool`'s `check` may return a promise, so `write_app` gives a model the wrong column in the same turn. The `create-surfaces` shell runs the check while developing.

*In `agent`, `document`, `spec`, `create-surfaces`.*

A button in an app document can change data. `run` is a new action function: it names an operation the server defines and gives it arguments, with `matching` (every row a data component's query matches) and `then` (a `navigate` or `setValue` once it is done). An app lists the operations it runs in `operations`, and `validateApp(app, catalog, options)` checks every `run`, against the server's definitions when given them (`appOperationChecks` in `@surfaces-ui/spec`). `AppView` takes `operations` (any `Operations`: `memoryOperations`, a client over `fetch` to your own route, the Connect client) and does the rest: one press is one request, the button says it is working, a value the server refuses is said beside its field, an operation that needs approval asks in a dialog after the digest of what it shows has been recomputed (with a word to type when it cannot be undone), a partial run shows what was left alone, data components on the sources the operation `refreshes` read again, and how it went is at `/@run/<component id>`. `operationRunner` does the same for a surface outside an app, and `mountApp` takes `operations` and `operationDefinitions`. `appAgentPrompt(catalog, { operations })` lists the operations an agent may use. `ConfirmDialog` takes `typedWord` and `reason`, and `useConfirm` gives `ask`. `SurfaceView`'s `onAction` is given a second argument for an action with something to run later. `CONFIRM_WORD` and `needsTypedConfirmation` moved to `@surfaces-ui/data`; `@surfaces-ui/agent` still exports them.

*In `agent`, `components`, `data`, `document`, `page`, `runtime`, `spec`.*

Operations: how an app will save, change and delete records, with the server owning every write. `OperationService` (`operations.proto`) lists operations and runs one by id with arguments; a client never sends SQL, a table or an address. `Operations`, `memoryOperations`, `checkOperationArgs`, `OperationSpec` and `operationDefinitions` in `@surfaces-ui/data`: arguments are checked as form fields, `allow` decides the caller on the server, a `high` or `irreversible` operation answers `NEEDS_APPROVAL` and runs only with an answer whose digest matches exactly the arguments (and matching rows) it would run with, an expired, reused or changed approval is refused, an idempotency key runs once, and a run over "everyone who matches" is read again by the server and refused whole past its limit. Production needs no Surfaces server: the rules are one function, `createOperationHandler({ operations, store })` from the new entry `@surfaces-ui/data/server`, which imports no Connect, engine or dev server and runs in any Node or edge route handler over a small `OperationStore`; `memoryOperations` and the dev server both wrap it. For development, the dev server serves it from `operations` in `surfaces.config.ts` and logs every call to `<storeDir>/operations/runs.jsonl` without argument values; `connectOperations` reaches it from a browser. `approvalDigest` and `checkApproval` moved to `@surfaces-ui/data`; `@surfaces-ui/agent` exports the same names. The `run` action in a page and the approval dialog are not in this release.

*In `agent`, `client-connect`, `data`, `dev-server`, `proto`.*

The adapter conformance suite: prove an adapter over your own backend with one call. The new entry `@surfaces-ui/data/conformance` has `checkDataSource`, `checkOperations`, `checkForms`, `checkStateStorage`, `checkSurfaceLibrary` and `checkAgentBackend`. Each runs the library's expectations against any adapter and returns a report of passed, failed and skipped checks, each with a plain reason that says what was sent, what was expected and what came back. `checkDataSource` covers every filter operator, sorts with null order, the columns asked for, grouping and aggregates, paging, values bound and not pasted, the stream's order, counts, abort and cancel, the shape of an error, read-only and the catalog, over a standard fixture table that ships as rows, CSV and SQL for DuckDB, Postgres and Teradata (`conformanceFixtureSql`, `conformanceFixtureCsv`); what a backend cannot do is listed under `unsupported` and must then be refused in words. It imports no test runner, engine or server; `vitestConformance` and `nodeTestConformance` make one test per check, and `formatReport` and `assertConformance` serve a script. See docs/adapters.md.

Fixed, each found by the suite: `memoryDataSource` compared a date filter as text and matched nothing, returned unsorted rows for a sort on a column the rows lack (it now refuses), and answered `count` after its signal was aborted; the dev server's `fileForms` listed submissions made within the same millisecond oldest first; `loomAgent` ran a turn whose signal was already aborted.

*In `agent-loom`, `data`, `dev-server`.*

An agent writing an app is now told what each operation argument takes: the choices of a choice, a whole number, bounds and lengths, so it offers a status as a pick list rather than a text box. After a bulk run, the receipt lists the rows left alone by reason with at most ten keys each, says "Nothing changed" when no row changed (a new `none` outcome on `ActionReceipt`), and goes away without running `then` when the person moves to another page.

Two fixes found by drawing apps with shadcn/ui: an operation argument bound to a value the page does not hold is left out of the request, so the server says it is required instead of the page saying the operation could not be reached; and a `number` value in app state takes what a person types into a text box ("1042"), where every keystroke used to be dropped.

*In `components`, `document`, `runtime`, `spec`.*

`PromptReveal` now plays once by default and stops on the answer, with a Replay button in place of Pause. Pass `loop` (or `loop: true` in the site catalog) to keep the old behaviour: it starts again after a pause and has a Pause button.

*In `components`, `spec`.*

A page about one record, and a form that saves it. A `PageDocument` takes `record` (`{ sourceId, sql, key: { column, value } }`): one read-only query, read once for every component on the page and laid at `/@record/page`. The row is never in the page's data, so `onDataChange` and an agent's turn never hold it. `RecordForm` (`@surfaces-ui/components`, and a catalog component) shows one record and saves it by running an operation the server defines: its fields are that operation's arguments, the draft holds only what changed, a value the server refuses is said beside its field and several are listed above the fields, a save over someone else's change is refused with what was typed kept, and with no `recordKey` it creates a record and can move to its page. `AppView` asks before leaving changes that are not saved (`leave` for a dialog of your own), reads a page's record through `readRecord` (`recordReader(dataSource)`), and takes `operationDefinitions` so a server render has the form's fields.

`appCatalog` and `appRenderers` (`@surfaces-ui/spec`) are the basics and the record components with no charts, for apps about records; `analyticsCatalog` lists the record components too, and `siteComponents` is the site's own set for `extendCatalog(appCatalog, …)`. `validatePage` checks a `record`'s shape and every binding to `/@record`; `validateApp` holds a form's `save` to what a `run` is (a catalog names such props with `runs`); `validateAppData` checks a record's key and the columns a page binds to. For a host with its own components, `@surfaces-ui/runtime` has `useRecord`, `useRecordSlot`, `useUnsavedChanges`, `useOperationDefinition`, `records` on `SurfaceView` and `getData` for a renderer.

`surfaces-page.js` is 9 KB larger gzipped (408 KB), and its budget is now 410 KB.

*In `components`, `document`, `page`, `runtime`, `spec`.*

Apps as documents. `AppDocument` holds a whole app: pages on routes ("/orders/[id]"), values every page shares at `/app` (kept in the address or the tab's storage when declared so), and navigation. `parseApp` and `validateApp` check it, including every `navigate`, link and binding against the routes and declared values. `AppView` (`@surfaces-ui/spec/react`) runs one under any router, and `mountApp` (`@surfaces-ui/page`) runs one from a plain HTML page with hash routing. A `DataGrid` with `rowKey` and an `action` opens a row (its key at `/@event/key`), a filter value may be a binding such as `/@route/id`, `navigate` fills a route's brackets from its values, and a `Link` to a path opens in place inside an app. Route parsing moved from `@surfaces-ui/next` to `@surfaces-ui/spec`; `next` exports the same names.

*In `components`, `next`, `page`, `spec`.*

`npx @surfaces-ui/mcp` now installs one bundled server and the few packages that load their own files (DuckDB, the SQL parser, Apache Arrow): 13 packages and about 150 MB, down from 75 packages and 267 MB (0.6.0, installed the same way), so the first start downloads about half as much. Starting once installed takes as long as before. Using `registerSurfacesApps` or `mcpDataSource` from code now needs `@surfaces-ui/agent`, `@surfaces-ui/data`, `@surfaces-ui/proto`, `@surfaces-ui/spec`, the MCP SDK, `@bufbuild/protobuf` and `zod` installed beside it; they are optional peers. The dev server's `seeds` option also takes `{ dataDir }`, to read the sample datasets' files from another folder.

*In `dev-server`, `mcp`.*

Two new packages for teams with their own component library. `@surfaces-ui/document` is the documents with no React and no components: `defineCatalog`, the A2UI surface model, page and app documents with their validation, and the agent prompts. `@surfaces-ui/runtime` draws them in React with your renderers (`SurfaceView`, `AppView`, `useHashLocation`), and takes the theme, images and navigation as slots (`themeScope`, `imageScope`, `nav`). `@surfaces-ui/spec` is built on both and re-exports them, so every import from `@surfaces-ui/spec` and `@surfaces-ui/spec/react` works as before. `catalogPrompt` and `appAgentPrompt` leave out rules about components a catalog does not have, and `appAgentPrompt` takes an `example`.

*In `document`, `runtime`, `spec`.*

`pageMessages` sends a whole page as one `createSurface` carrying its components and data, as A2UI v1.0 allows, where it sent `createSurface`, `updateComponents` and `updateDataModel`. Any A2UI v1.0 renderer draws the same surface. The agent prompt (`catalogPrompt`) and the `render_surface` tool now ask for a new surface in one `createSurface` and, after that, only what changed, never the whole surface again. Over the 30 sample starter pages a whole page is about 6% fewer tokens; a change to a dashboard is about a thirteenth of resending it.

*In `mcp`, `spec`.*

An input the app emptied (a run's `then` clearing a note box) no longer says "is required" as if the person had left it empty. `useInputCheck` gives `restart` for your own renderers. Status colours (success, warning, danger, info) now read at 4.5:1 on the raised surface too, so an error inside a dialog meets WCAG AA in every preset; before, the danger red in a dark dialog was 3.7:1.

*In `runtime`, `spec`, `tokens`.*

Two catalog functions a control runs with no host code: `setValue` (`{ path, value }`, `value` may be a binding) writes into the surface's data model, so a multi-step form or a wizard moves between its steps by itself, and `navigate` (`{ to, values? }`) asks the host for a path of this app with a `navigate` event, refusing any other address. When the control that ran `setValue` is hidden by the change, focus moves to the first control the change showed.

*In `spec`.*

### Fixed and improved

`formatString` reads a template in one pass. A template with many `${` and no closing `}` took seconds before (2.5 seconds for 150,000 characters); it now takes as long as the text is long. Every other template gives the same text as before.

*In `document`.*

The app's live region is emptied as each operation starts, so after a refusal it no longer still says an earlier run's "done". The own-components recipe shows how a team's own button and text box draw what the server refused.

*In `runtime`.*

Fixes from the first live run of models writing whole apps. `appAgentPrompt` now says that only a string, number or boolean can be kept in the address (a filter list takes `session`), that a data component's `height` is in pixels and 160 at the least, and that an app only reads data. Every number in a catalog prompt states its range (`height`: "integer, 160 to 1200"), and the refusals for a height out of range and for a list kept in the address say how to correct them.

*In `spec`.*

## 0.7.0 (2026-12-01)

### New

Icons: a new package, `@surfaces-ui/icons`, with one `Icon` component and one typed list of names over 180 Lucide icons and 12 drawn for data work (joins, lineage, pivot, schema drift and more), each importable on its own, and `searchIcons` to find one by what it means. The line weight of every icon is a new variable, `--sf-icon-stroke` (1.6). `ControlIcon` gains `undo` and `redo`. Chat icons are drawn at 1.6 instead of 1.7, so every icon has one weight. Every catalog has an `Icon` component (`name`, `size`, `label`): an invented name is refused with the closest that exist, the agent prompt gives a short sample rather than every name, and the drawings load only when the first icon is drawn. The guide is docs/icons.md. A wrong icon name costs only that icon: tool-calling agents with `checkSurface`, MCP's `render_surface` and `show_dashboard`, and `PageStudio` draw the rest, show its label as words and tell the agent (`withInstead` in `@surfaces-ui/agent`, `editPage`'s `leaveOut` and `leftOut`). Everything else is refused as before.

`CodeBlock`'s Copy says when the browser did not allow it, and leaves the code selected; `QueryResult`'s Copy SQL says so where there is no clipboard at all.

*In `agent`, `chat`, `components`, `icons`, `mcp`, `spec`, `tokens`.*

Chat: while a reply is on its way the conversation says in words what the agent is doing (the step under way, writing, drawing) instead of "Working…", and keeps saying it once the reply has begun. A host says it itself with `ChatMessage.progress`; `workingWords` is what is said otherwise. `UsageGauge` takes `empty`, the words shown while the context is not known. Its spacing lines up with the composer.

*In `chat`, `components`.*

Loading: `Loading` (what is being waited for, with a chart or a sketching card), `ChartLoader` (fifteen small charts that draw themselves), `DraftCard` and `WorkingLine`. Feedback: `ErrorPage`. Brand: `MovingMark` and `SurfacesMark`, in an entry of their own, `@surfaces-ui/components/brand`, so a product shows the mark only when it asks to. The chat shows a `WorkingLine` while a reply is on its way. An app component's description can name the `group` it is listed under.

*In `chat`, `components`.*

**Behaviour change: Arrange's drop targets are steady, and a column is made only where it is dropped.** Dragging a component with `useArrange` used to guess from how long the pointer rested: resting at the edge of a stacked element put two side by side, and resting at the page's edge turned the whole page side by side, with a thin line that vanished in gaps. Now where a drag lands is worked out from where things are drawn (`dropTarget`, `besideAt`, `halfOf` in `@surfaces-ui/spec`: pure, on `DropBox`es), so every spot has an answer, the same spot gives the same answer whatever path the pointer took (with a small hold near a boundary so it does not flicker), and nothing changes by resting. A column beside something comes only from the bars at its sides, marked while dragging, and only where it will be drawn side by side: the stylesheet decides, read from a hidden `.sf-a2-grid` of two put where the element is (`measurePair`, `measureDrop`, `aimDrop`), and the half the new column takes is drawn before the drop, at the width it will have. In a Row or Grid cell the sides put the row in order when the dragged element comes from that row, and otherwise leave room for a column in the cell. The marks (`ArrangeMarks`, drawn by `useArrange`) are a line about a gap's smallest step thick the width of what is there, the receiving container outlined, side bars, the half, and words by the pointer naming the place, with forced-colours and reduced-motion rules; they are a fixed layer, so starting a drag never moves the page. A page that lays out across (a Row or Grid root) gets bands above and below everything (`pageEndMessages`, `arrange.toPageEnd(id, "above" | "below")`), and a drag carried by a host (a component dragged in from a panel) uses `arrange.drag.start / move / end` and `dropMessages`. A Grid that `besideMessages` makes carries the `surfaces_beside` extension (`isMadeBeside`), and any move that leaves it with one child, where it had two or more, takes it off again and puts that child in its place (never one marked `surfaces_locked` or one a person made; grids made before this are not tidied). A right-to-left page counts its places from the right.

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

*In `components`, `spec`.*

`Chart` draws four more types beside the basic ones (bar, line, area, scatter, pie), each from one measure and the same query: `heatmap` (x across, `splitBy` down, the measure as colour on the theme's sequential ramp), `funnel` (x as stages), `treemap` (x as parts, grouped by `splitBy`) and `sankey` (flows from x to `splitBy`). The catalog lists them after the basic types and tells an agent to prefer a basic chart, `chartAdvice` says when one is the wrong choice, and `BASIC_CHART_TYPES` and `OTHER_CHART_TYPES` name them. The catalog's `Chart` also takes `horizontal`, which turns bars on their side. The MCP server's `show_chart` takes the same types and uses the catalog's description.

*In `components`, `mcp`, `spec`.*

### Fixed and improved

`SchemaExplorer` keeps tables of the same name in different databases apart. Rows that shared a name were drawn on top of one another once one was opened, and opening one opened them all with the first one's columns. Each table is now known by its catalog, schema and name; the schema is shown before the name when the list holds more than one, and `SchemaRef` carries `catalog` and `schema` when the source gives them.

*In `components`, `mcp`.*

`SegmentedControl`: a label wider than its segment (a long one in a narrow panel) now wraps at its spaces inside the segment, and the bar and its sliding thumb grow taller with it, instead of the text running past the thumb's edge. With room, nothing changes.

*In `components`.*

A source set up from settings no longer needs its database type: it is told from the command that starts the database's MCP server, or from the scheme of the connection string, and asked for only when neither names a database. A typed one is read loosely ("PostgreSQL", "Teradata Vantage").

*In `dev-server`, `mcp`.*

Inline views paint their own background, with a border, so cards and metric tiles keep their edges on a host whose dark mode is a slightly different dark (seen in the Claude desktop app).

*In `mcp`.*

The page bundle builds again with the new chart types: its ECharts stand-in names the funnel, heatmap, sankey and treemap charts and the visual map, which the page's full ECharts build already has.

*In `page`.*

## 0.6.0 (2026-11-29)

### New

The MCP server starts when its settings cannot be used, on the sample data, where before it stopped; a new `check_setup` tool says where its data comes from, whether it works and what to do if not. The program that starts a database's MCP server is found even where a desktop app does not pass on a shell's PATH, and a missing one is an error that names the install command.

`@surfaces-ui/dev-server` no longer installs `@surfaces-ui/embedder-local` by default, which made every first start of the MCP server download about 735 MB it did not use. To search by meaning (`discovery: { embedder: "local" }`), install `@surfaces-ui/embedder-local` yourself; without it the server says so and searches by keyword.

*In `dev-server`, `mcp`.*

`timing_report`: the Surfaces MCP server now says how long its views took to get their data, split into the wait on the database's own MCP server and what Surfaces adds on top. Sort and page a view, then ask for "the surfaces timing report". It holds method names and numbers only, never a statement or a value. `registerSurfacesApps` takes `around` to time the view's requests, and `@surfaces-ui/engine-mcp` exports `DATABASE_CALL`, the key a host leaves a function under to be told each database call's time.

*In `engine-mcp`, `mcp`.*

`surfaces-mcp setup` sets the Claude desktop app up to draw inline views from your database. It lists the database servers the app already has, asks which one to show data from, and writes the Surfaces entry into the app's config for you: the same command, with its program's full path, and the same sign-in, copied inside that file and never shown. A database that is not there is asked for, the connection string typed unseen. `setup --sample` sets up the sample data only.

*In `mcp`.*

### Fixed and improved

`Chart`: a category label a little wider than its bar no longer goes missing. Labels on a category x axis now wrap onto a second line at their spaces, to the width of their band, so "3 products" shows between "2 products" and "4 products" in a narrow card. A word is never cut in the middle; where a single word is wider than the band the axis hides the label, as before.

*In `components`.*

`Workspace`: a rail button's icon is centred in its button whichever way the rail runs; in a narrow workspace, where the rail runs across the top, it sat against the left edge. The dev tools' chips and its Live button take the theme's corner radius, like the buttons beside them, where they were full pills that ignored it.

*In `components`, `devtools`.*

`surfaces-connected.js`: a page no longer sends every view's query to the connector at once. The first goes alone, which is when a connector starts and the person is asked to allow it; the rest follow two at a time, and a connector that answers that it is not ready is asked once more. Before, on a connector that was slow to start, some views drew and others failed.

*In `page`.*

## 0.5.0 (2026-11-28)

### New

Pictures in the chat, and a way to draw them that a model cannot steer:

- The catalog has an `Image` (`src`, required `alt`, `caption`, `width`, `height`, `fit`, `maxHeight`). Its address is drawn only through a host-supplied resolver: `resolveImage` on `SurfaceView`, `MessageList`, `Chat` and `AnalyticsChat`, or an `ImageResolverProvider` (`@surfaces-ui/components`) above them. Without one, or when it returns nothing, the `alt` text is shown. `Markdown` uses the same resolver when it has no `resolveImage` of its own, so a host no longer replaces the catalog's Markdown renderer to draw images. A resolver may return http(s), a `blob:`, a raster `data:image/` or a same-origin path (`safeImageAddress`); the `Image` component is exported too.
- An `AttachResult` can say `attachment` (attached as something other than data, with a thumbnail chip and given to `onSend` as its third argument) or `taken` (handled elsewhere: no chip, no error). A result with neither, and no `ref`, still reads as failed. `ChatAttachment` is a new `attachments` part of a person's message, shown by `MessageList`; `useChat`'s `send` takes it as a third argument. The agent is not sent it.
- `ChatComposer` takes `accept` for the file picker, `uploadDetail` for the menu text, `dropTarget` (an element or a ref) to accept drops on a surrounding panel, `attachments` and `onAttachmentsChange`, and `handleRef` for `attach(files)` and `focus()` (`ComposerHandle`). `Chat` and `AnalyticsChat` pass them on, `Chat` also takes `attachFiles`.
- `@surfaces-ui/datasource-duckdb-wasm`: `registerDuckDbFile(bindings, name, fileOrBytes)` and `dropDuckDbFile` register a `File` (read from disk a piece at a time) or bytes under a name; the engine's `registerFile` and `registerParquet` take a `File`, and `dropFile` removes a table with its file.

*In `chat`, `components`, `datasource-duckdb-wasm`, `spec`.*

Add `Conversation` to the analytics catalog: a whole chat in one component, with the thread, suggested replies and a box to write in. A sent turn shows at once and is sent as `send`; the agent keeps the thread in `messages` (a list or a data path). `replies` answer in order for a prototype with no agent.

*In `components`, `spec`.*

A database can be reached through its own MCP server. A source with `engine: "mcp"` names the server (a command to start, or an address) and the database behind it (`dialect`: `postgres`, `mysql`, `duckdb` or `teradata`); every sort, filter, page and total is then SQL sent through that server's query tool, so the components and the MCP app work over data another MCP server holds, and its rows never pass through a model. MySQL and MariaDB are a new SQL dialect (`SqlDialect.MYSQL`): names in backticks, no `NULLS LAST`, months without `DATE_TRUNC`, and no median or percentile. SQL Server, Snowflake, BigQuery, Databricks and Oracle are dialects too, checked to parse and not yet run on a real system or reached by an engine. Run live against Postgres 16 (the reference Postgres MCP server), MariaDB 10.11 (a MySQL MCP server) and DuckDB (the MotherDuck server); the Teradata MCP server's tool list was read from the real server, and its answers are tested against a stand-in.

The MCP server can take its one data source from the environment when there is no config file (`SURFACES_SOURCE_DIALECT`, `SURFACES_SOURCE_SERVER`, `SURFACES_SOURCE_SECRET`), for a plugin whose settings fill them in, and looks for a config in `.surfaces` in the home directory after the working directory, and every read-only tool now says that it is not destructive as well as that it only reads.

*In `components`, `dev-server`, `engine-mcp`, `mcp`, `proto`, `sql`.*

Live data in a Claude artifact, with no server. `@surfaces-ui/page` ships a second script, `surfaces-connected.js`, whose `surfaces.mountConnectedPage(el, page, { sources })` reads a real database through a connector the viewer already has (Postgres, MySQL, DuckDB or Teradata). Sorting, filtering, paging and totals still run in the database. `@surfaces-ui/engine-mcp/hosted` runs the MCP engine over a connection something else holds (`createMcpEngineOver`, `sqlOver`, `ToolCaller`). `@surfaces-ui/sql` can be built with its parser left out: base queries are then checked as text and wrapped as written.

*In `engine-mcp`, `page`, `sql`.*

### Fixed and improved

`SideNav`: a folded navigation drawn inside a `.sf-container` opens its drawer over that region again. Where the region, or something around it, is the containing block of the fixed drawer (layout containment, a transform, a filter; in some browsers a container query alone), the region's place in the window was being added twice: the drawer sat below and to the right of a region that did not start at the window's top left. The drawer is now placed from whatever its stage is really placed against (`stageBox`), the window or its holder, and still takes the whole window when too little of the region shows.

`ChatComposer`: `data-rich` is set when `attachFiles` is given. It was handed the callback itself, which React refused with a warning on every render, leaving the attribute off.

*In `chat`, `components`.*

## 0.4.0 (2026-11-26)

### New

New package `@surfaces-ui/next`: serve site-catalog pages as the routes of a Next.js app (15 or later, App Router), with Next.js as a peer dependency. `siteParams` for `generateStaticParams`, `siteMetadata` for `generateMetadata`, and `SitePage`, a server component that matches the address (a 404 otherwise), fills the page from the app's data and the route's values, resolves image names on the server and draws it with `SiteSurface`, which renders to HTML on the server and moves between the site's pages through Next.js's router. `SurfaceSection` draws one page document as a part of a Next.js page the app writes itself, themed in its own region. Static export works.

`ThemeProvider`'s `setTheme` and `setMode` are the same functions on every render, and setting what is already set changes nothing, so a host that keeps the mode in step with its own toggle from an effect no longer renders without end. `ThemeProvider` hydrates without a mismatch when the system asks for dark: the server and the first browser render both use light, then the system's choice is read (the CSS already followed it). In the site catalog a `Link` may be a path on the site, opened in place; `siteLink` is now exported from `@surfaces-ui/spec` as well as `@surfaces-ui/spec/react`.

*In `components`, `next`, `spec`.*

### Fixed and improved

Arranging by hand, as people found it in an editor:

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

*In `components`, `spec`.*

Workspace panels stacked in a narrow space (a phone) are as tall as their content, so the page alone scrolls; a panel no longer scrolls inside the page and catches the swipe. A panel that fills (`fill`, a conversation) keeps its screenful. Grid and Row column-width handles are hidden once the children stack, where they stood past the right edge and made the page scroll sideways.

*In `components`.*

## 0.3.0 (2026-11-24)

### New

`chartAdvice` flags three more shapes, so a Chart says so with no model: bars over more than 24 time points or numbers in order (`bars-over-time`: a line reads the trend; a histogram's bins are left alone), a pie over ordered values (`pie-in-order`), and a legend asked for one series (`one-series-legend`). `ChartShape` gains `binned` and `legend`, and `drawnShape` takes `legend` and `histogram`.

*In `components`.*

A host can add its own named themes beside the built-in presets: `ThemeProvider` takes `themes`, and a page's `theme`, an agent surface's `surfaces_theme` and `ThemePicker` choose them by name. `applyThemeRequest`, `editPage` and `presetByName` take the same list as an option. A built-in name always means the built-in preset.

*In `components`, `spec`, `tokens`.*

### Fixed and improved

Every SQL statement is highlighted, read-only or not. `QueryResult`'s SQL sent, `ModelDiagram`'s SQL for the model and `AskData`'s proposed SQL are `CodeBlock`s (with Copy) instead of plain text, and the two places a person edits SQL use `SqlEditor`: the query a semantic model is written as (`SemanticModelEditor`) and the SQL in an editable approval (`ApprovalCard`).

*In `chat`, `components`.*

Conversations on a phone. A `Workspace` panel can be marked `fill` for content that scrolls inside itself; stacked in a narrow container it is given about a screenful instead of its content's height, and `AnalyticsChat` marks its conversation so. The analytics conversation no longer draws its suggestions and composer over the thread when space is short, suggestions are one row that scrolls sideways in a narrow place, and the composer's Send is a touch target rather than 1.34 of one, so its tools stay on one row on a phone.

*In `chat`, `components`.*

A view filtered on a column its own rows lack now draws without that filter and says so, instead of failing. A page-wide `FilterBar` by region over a total with no region column used to stop the total drawing ("could not be loaded"). When the engine reports an unknown column, the engine service reads the base query's columns (`columnsQuery`, no rows), drops the filters on missing columns (`withoutMissingFilters`, names compared without regard to case), runs the view again, and adds a `FILTER_COLUMN_MISSING` notice: "Not filtered by region: its rows have no region column." Any other unknown column still fails as before. `memoryDataSource` does the same. `Chart`, `Sparkline`, `BulletGraph`, `Metric`, `PivotTable`, `RowList` and `DataGrid` show the notice under the view in words (`DataNotes`, `role="note"`); `QueryResult` already lists notices with its SQL.

*In `components`, `data`, `engine-service`, `spec`, `sql`.*

Every package's README links to the guides on surfaces-ui.com and says to install all Surfaces UI packages at the same version.

*In `components`.*

A plain mouse wheel or two-finger scroll over a `Chart` with a zoom bar, or over a `NodeGraph`, now scrolls the page instead of zooming. Ctrl/⌘ + wheel or a pinch zooms, as it does on pan-zoom diagrams.

*In `components`.*

`openBrowserDuckDb` fails when its worker stops (it cannot be loaded, or the browser ends it) instead of waiting for ever, so a host can fall back.

*In `datasource-duckdb-wasm`.*

## 0.2.0 (2026-11-24)

### New

Fixes and catalog additions from the Surfaces Studio pressure tests.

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

*In `agent`, `components`, `seeds`, `spec`, `tokens`.*

A host can offer buttons under a reply and choices in the composer. A new `actions` part (`ChatActions`, drawn by `ActionsCard`) holds a row of buttons, or several alternatives one row each with buttons for the whole set after them; a press reaches `MessageList`'s new `onPartAction(partId, actionId, choiceId?)`, a disabled button stays reachable by keyboard with its reason read, and `outcome` replaces the buttons once handled. `ChatComposer` takes `context` (`ComposerContext`: chips for what a message is about that is not data, removable through `onClear`) and `toggles` (`ComposerToggle`: checkboxes for the next message). Nothing changes without them.

*In `chat`, `components`.*

Layout props for the basic containers, so a page can be laid out like frames with auto layout while staying on the theme's spacing:

- `gap` on Row, Column and Grid, and `padding` on Row, Column and Card: a step of the spacing scale, `"none" | 1 | 2 | 3 | 4 | 6 | 8` (`--sf-space-<step>`). Gap defaults to 4; padding to "none", and to 4 on a Card.
- `wrap` on Row (default true): false keeps the children on one line, even in a narrow container.
- `sizes` on Row: one per child, `"hug"`, `"fill"` or `{ fixed: px }` (24 to 1600). It wins over `widths` when both have one entry per child; with neither, the children share the width as before. Resizing a Row's children by hand gives them `widths` and takes `sizes` off.
- A page that uses none of them is drawn exactly as before: the props add `data-gap`, `data-padding`, `data-wrap` and `data-sizes` only when they are set.
- `spaceStep`, `spaceVar`, `spaceName`, `nextSpaceStep`, `rowSizes`, `spaceMessages`, `spaceProps` and `spaceDefault` read and set them.

Arrange (`useArrange`): a drag shows a line in the gap where the component will land and outlines the container that takes it, in place of a shadow on the neighbour. Clicking a frame, or reaching its bar by keyboard, selects it (`selected`, `select`, and the `selected` and `onSelect` options for a host with its own selection); a selected Row, Column or Grid shows a handle in its gap and at its padding (a Card at its padding) that drags, or steps by arrow key, from one token to the next, labelled "16 px · space-4", and sends the change through `apply` like any other arrangement. The root is wrapped in `.sf-arrange-root` while arranging so it can be selected and outlined.

Icons: `bell` and `person` for a workspace's rail (and the Workspace panel `icon` enum, which now also lists `people`); `more` and `bell` for ChatIcon, so `<MenuButton iconOnly icon="more" label="More for …">` is an overflow menu.

*In `chat`, `components`, `spec`.*

A model in `ChatProvider.models` can carry a `level` (`{ value, of, label }`). The Model menu draws it beside the model's name as bars rising left to right, filled up to `value` in the accent colour, with the level's word ("Everyday"). The word is what a screen reader reads; the bars are hidden from it. `ModelLevelBars` draws the same anywhere.

A chat menu's popover now floats fixed to the window, placed beside its button and kept inside the window, so a panel that scrolls or clips does not cut it off; a menu of models is as wide as its longest line, so each model's name and level share one line.

*In `chat`, `components`.*

One resize handle, for Arrange and for apps.

- `ResizeHandle` (`@surfaces-ui/components`): a handle on the right or bottom edge of a positioned parent that sizes a width or a height. A focusable `separator` with `aria-valuenow`, `aria-valuemin` and `aria-valuemax`; dragged with pointer events, so a mouse, a pen and a finger all work; arrows (Shift for five steps), Home and End move it, Enter or a double click resets it, Escape gives up a drag, and so does the handle going away mid-drag. Props: `edge`, `value`, `min`, `max`, `snap`, `step`, `unitPixels`, `startFrom`, `onChange`, `onChangeEnd`, `onReset`, `label`, `valueText`, `always`. Its maths are plain functions: `clampResize`, `dragResize`, `keyResize`, `defaultResizeStep`. Described as an app component, with a demo in the playground.
- Arrange draws its height and width handles with `ResizeHandle`. Each press target is now at least `--sf-target-min` across, and Enter or a double click puts a size back (the widths and height the page shipped with when `useArrange` is given `shipped`; equal widths and the height the component chooses otherwise).
- `useArrange({ resizeWhileViewing: true })` keeps the width handles between a `Grid`'s or `Row`'s columns, and the height handle under a component with a height of its own (a chart or a table, say) or one whose height is set, while nobody is arranging. A drag sends the same messages Arrange sends, as one step. Pass the new `arrange.surfaceFrame` to `SurfaceView` as `frame`; `arrange.shown(surface)` is the surface itself when nothing is being sized, so it can be drawn always.
- `PageStudio` takes `resizeWhileViewing` beside `arrange`.

*In `chat`, `components`, `spec`.*

Analytics components say what their numbers are:

- `PivotTable` heads its totals "Total" only when every measure adds up (sum, count, count distinct); otherwise "All" (`pivot.all`), since a maximum or an average over everything is not a total.
- `formatMetric` writes money one way: cents under a thousand, whole units to a hundred thousand, then compact. A `Sparkline` beside a `Metric` reads "$1,904" and "$498.2K", not "$1,904.00".
- `DataGrid` takes `columns.labels`, headers to show in place of column names ("Starts" for `starts_at`); sorting, filters and the layout keep the names. The catalog's `DataGrid` takes it too.
- `exploreChart` keeps the split when several measures are shown: each measure for each of the split's values, as `Chart` draws it ("North · Revenue"). A second attribute on the rows still splits one measure only. A chart on a page with a split and several measures now opens in Explore and goes back unchanged.

*In `components`, `spec`.*

Components for the rows an app holds, so an admin or settings page needs no table of its own:

- `DataTable`: a table of the host's rows with sortable headings (it asks; the host sorts), check boxes for rows and the page, each row's `ItemControls` and a right-click menu, and columns that give way as the table narrows. It sorts, filters and pages nothing itself.
- `SelectionBar`: the count, the actions for the chosen rows (one that takes away last), Clear, and "Select all N that match" past the page.
- `Pagination`: "51–100 of 126" with Previous and Next.
- `ConfirmDialog` and `useConfirm()`: a modal dialog that asks before an action that is hard to undo; `await confirm({ ... })` is true or false.
- `StatusBadge`: a short status in words with a tone's colour and shape.
- `Combobox`: a text box with suggestions the host searches for (the ARIA 1.2 combobox).

`ItemControls` has three more icons for a row's own actions: `power`, `sign-out` and `more`. New labels (`table.*`, `selection.*`, `pages.*`, `confirm.*`, `combobox.*`) can be replaced with `setLabels`.

*In `components`.*

Arranging, Tab stops once on each component: at its controls, which select it. Its size handles join the order only while it is selected, as its gap and padding handles already did. `ResizeHandle` takes `tabbable` (default true) for this; viewing, with no controls, keeps every handle in order.

*In `components`, `spec`.*

`Popover`: a button that opens a small panel of controls beneath it, such as a view's width, zoom and data state behind one View button. A non-modal dialog opened by a disclosure button (`aria-expanded`, `aria-controls`): focus moves into the panel, Escape closes it and gives focus back to the button, a press or focus outside closes it. Placed below the button at its start or end edge and kept inside the window; controlled (`open`, `onOpenChange`) or not.

*In `components`.*

The rest of three issues from the Surfaces Studio pressure tests.

- Series colours can be told apart with red-green colour blindness: any two of an order's first five now differ for those readers too, because the series hues no longer share one lightness (on light surfaces red is a crimson and green a forest green, pink and magenta are deeper; on dark surfaces green and teal are brighter). `HUES` holds the new steps and `RETIRED_HUES` the old; a saved theme using a named order is moved to them when read (`currentSeries`, `currentHue`). `checkSeries` warns about two of the first five that only colour blindness brings together.
- A `Button` waits for loose inputs it names in `requires`: while one is missing or wrong it is marked unavailable, and a press sends nothing, says what is wrong beside each and moves to the first (`useInputCheck`, `useRequiredInputs` for your own renderers).
- A `Form` field takes `visibleWhen: { field, equals }` (or `in`): it is asked for only while another field holds that value, and is not required and stored as null otherwise. `FormField.visible_when` in the contract, `fieldAsked` in `@surfaces-ui/data`, checked the same way by `checkSubmission`.
- A folded `SideNav` keeps a slim strip for its menu button instead of floating over the page, so nothing needs to step aside for it (`--sf-sidenav-inset` is gone). Its drawer opens over the surface it is drawn in, not the window, when it is inside one, and it folds for a narrow surface as it does for a narrow window.

*In `components`, `data`, `proto`, `spec`, `tokens`.*

`SegmentedControl`: a few equal choices as one bar with a sliding thumb (a radio group: one tab stop, arrow keys move the choice). `ReportBuilder` switches between Build and View with it; its Build and View are now radios named "Build" and "View", no longer buttons. A `.sf-segment` that is a `<button>` no longer shows the browser's own border and fill.

*In `components`.*

Add the site catalog: `siteCatalog` (the basic components plus Hero, Section, FeatureGrid, DeviceFrame, PromptReveal, Showcase, NavBar, Footer, Media, Quote, Callout, PostCard and PostList), `siteRenderers`, `siteMarkup`, `siteLink` and `MediaPolicyProvider`, with the components themselves in `@surfaces-ui/components` and their `sf-site-*` styles. A Media loads only an address the page gives or an origin it allows. `catalogDocs` takes a `markup` name.

*In `components`, `spec`.*

`useArrange` takes `kindName(kind)`, so a host can name a kind of component in its own words on the arrange bar and in the controls' labels ("Stack across" for a Row, say). Without it, the catalog's names are used as before.

*In `spec`.*

`basicsCatalog`: the components every catalog shares (layout, text, links, buttons, inputs and forms, navigation and the theme switch) as a catalog of their own, with `basicComponents` and `basicsRenderers`. The analytics catalog is built on the same definitions and is unchanged. A catalog that needs no data components can now be built with `extendCatalog(basicsCatalog, …)`.

*In `spec`.*

### Fixed and improved

Surfaces UI's own elements size with `box-sizing: border-box` (at no specificity), as the playground draws them, so a full-width part with padding (NavBar's menu items, filter chips, SideNav buttons) no longer runs past its row in an app without its own border-box reset.

*In `components`.*

DataTable: a ticked row is a faint neutral fill with an accent edge at its start (a highlight border under forced colours), and a neutral StatusBadge in it keeps its outline.

*In `components`.*

`DeviceFrame`'s phone keeps its screen inside the bezel in Safari: the screen is placed by inset rather than `height: 100%`, which Safari resolved against the whole frame, padding included, so the screen ran over the rounded bottom corners. On the phone, content that scrolls up now fades out toward the island instead of being cut along a line.

*In `components`.*

A Form stretched taller than its fields keeps them together at the top, instead of spreading the fields, and each field's label and control, down its height. Grid takes `align` (`start`, `center`, `end`, `stretch`; default `stretch`) so each child can keep its own height in a row of mixed content.

*In `components`, `spec`.*

NavBar marks the page shown with its name in the text colour and a straight accent line under it (the full-screen menu fills the row, as it does the section), not an accent-tinted pill whose underline curved with the pill. SelectionBar takes a light accent tint, not the full one.

*In `components`.*

`SurfaceView` no longer records two trace events with one id. A component drawn under an id that another kind of component held before (or drawn again after a frame was put around it) reused the first one's span, so the dev tools Timeline held rows with the same key and React warned about it. A scope now belongs to a component's place, id and kind, is recorded once, and is let go when the component is gone.

*In `spec`.*

## 0.1.0 (2026-11-21, not published to npm)

No package was published to npm at 0.1.0; these changes first reached npm in 0.2.0.

### New

The components an app places itself (`AnalyticsChat`, `Chat`, `PageStudio`, `ThemePicker`, `ConnectionBuilder`, `ModelLineage`, `ChecksPanel`, `ObjectInfo`, `CertificationBadge`, `ItemControls`) are described once as data in `@surfaces-ui/components/app-components` and `@surfaces-ui/chat/app-components`: their plain-data props as JSON Schema, the parts a host supplies in code, their callbacks and an example, each prop checked against the component's props type by `describeAppComponent`. `pnpm docs:gen` writes a page for each to `docs/components`.

`Chat` tells `onThreadChange` about a change of thread only, so a host that passes a new function on every render and sets state in it no longer renders in a loop.

*In `chat`, `components`.*

Arranging a surface by hand is part of the library, not only the playground. `useArrange` (with `ArrangeToggle`, `ArrangeHelp` and `ArrangeGhost`) in `@surfaces-ui/spec/react` lets a person move components by dragging or by keyboard, put two side by side, and set heights and column widths, on any surface; the pure helpers behind it (`moveComponentMessages`, `stepComponentMessages`, `besideMessages`, `heightMessages`, `gridWidthsMessages` and others) are in `@surfaces-ui/spec`. What it sends is the same JSON an agent sends to arrange a page. `PageStudio` takes `arrange` (off by default): each arrangement is one undo step, logged by the person who made it, and told to the agent with the next instruction as a `layout.changed` note. The styles are in `@surfaces-ui/components/styles.css` as `sf-arrange-*`.

`editsFromMessages` no longer removes a component that a message moves from one container to another.

*In `chat`, `components`, `spec`.*

Developer tools for agent-generated UI. `<SurfacesDevTools>` from the new `@surfaces-ui/devtools`, placed once around an app, records what the library does inside it and shows it in a drawer (a button, or Ctrl+Shift+D): every message in (as it arrived, as it was read, and what the catalog said), each component drawn, problems, state, events sent back, agent turns and service calls with their SQL and timings, with a scrubber that redraws any surface as it stood at an earlier step. It is on in a development build and absent in production unless `enabled` says otherwise, and its panel is loaded only when opened.

The new `@surfaces-ui/trace` holds the recorder (`createRecorder`), wrappers for backends used outside the providers (`traceDataSource`, `traceAgent`, `traceService`), pure replay and diff (`replay`, `diffJson`, `stepDiff`) and `TraceProvider`. `DataSourceProvider`, `DiscoveryProvider`, `PipelinesProvider`, `SemanticsProvider`, `SurfaceView`, `useSurfaces` and `useChat` record themselves when a recorder is above them, and do nothing differently when none is. A trace never holds row values or credentials.

`SurfaceView` now catches a component that throws while it is drawn: the usual notice is shown in its place, the rest of the surface stays, and `onProblem` is told `RENDER_FAILED`. An app made with `create-surfaces` starts with the dev tools in place.

Picking a component, in the Components pane or by pressing it on the page, outlines it, narrows the lists to what it did, and lists likely causes for it by fixed rules (`componentFindings`).

*In `chat`, `components`, `devtools`, `spec`, `trace`, `create-surfaces`.*

Gummy motion. New tokens `--sf-ease-gummy` (a damped spring) and `--sf-duration-springy`, zero under reduced motion. A press springs back when let go, the segmented thumb slides with the spring and squishes where it lands, and a control that switches on or off squishes once after a pointer or a finger changed it. The NavBar's highlight slides from page to page; tree carets turn and the rows beneath glide as a branch opens; sections open to their height; a folded workspace panel drops in when unfolded; and the chat's setup menu slides between its sections.

*In `chat`, `components`, `tokens`.*

`Explorer` and `ReportBuilder`: each shelf says which axis it is; the chart is drawn as bars, a line or an area; bars can be swapped onto their side; each measure can take its own kind and a right-hand scale, marked "left" or "right" on its pill (`ExploreState.chart`, also the `chart` prop in the catalog and kept on report tiles); pills move along a shelf by drag, touch included, or Alt+arrows; a field in use can be taken off from the field list, and a person's own field removed with Shift+Delete. `Chart` takes `horizontal`.

*In `components`, `spec`.*

First release of Surfaces UI: components for data and analytics, agent-drawn UI (A2UI), chat with approvals, model adapters for Claude and OpenAI-compatible servers, a data server over DuckDB, DataFusion and Teradata, six sample datasets, and `create-surfaces` to start an app.

*In `components`.*

`Markdown` takes `resolveImage` (an image is drawn only where the host gives its address; its description otherwise) and `openLink` (a link the host follows in place instead of a new tab). A numbered list split by a code block keeps its own numbers, and a wide table is a focusable region that a keyboard can scroll.

*In `components`.*

Three things an app built on the catalog needs.

- `NodeGraph`: things and the links between them as a graph (ECharts' graph series), with the same things listed beside it so it works without a pointer. A group takes a colour; a level is how full a node is drawn. In the catalog as `NodeGraph`.
- `extendCatalog(base, { id, title, description, components })`: one catalog that draws everything the base does plus an app's own components.
- A person's own layout of a shipped page, kept as edits and replayed over it (`layoutEdits`, `personalisePage`, `parsePersonalLayout`). A component marked with the `surfaces_locked` extension stays on the page: Arrange can move and size it but not remove it.

*In `components`, `spec`.*

State is held one way across the library.

- The plain filter form (`FilterSpec`, `filtersFromSpec`, `toggleValueFilter` and the rest) lives in `@surfaces-ui/data`; `@surfaces-ui/components` still exports it. New: `parseFilterSpecs`, `parseSortSpecs`, `chosenValues`, `selectValues`.
- `createViewState` holds `{ filters: FilterSpec[], sorts: SortSpec[] }`, the form page filters and agents use, and gains `setFilters`. `parseViewState` still reads the older `{ selections, ranges }`.
- A second click on a bar adds its value to the filter (`in`) and a click on a chosen bar takes it out, in hand-built dashboards, reports and agent-drawn pages alike.
- One storage interface: `StateStorage`, `memoryStorage` and `browserStorage` are in `@surfaces-ui/data` (and still in `@surfaces-ui/state`); `LibraryStorage` is gone. `ThemeProvider` takes `storage` and `storageKey` in place of `store`, and `SurfacesDevTools` takes `storage`.
- `persist` puts a part saved with `select` back without losing the rest (or through `restore`), and a change made while the saved value loads is no longer overwritten. The same holds for the theme.
- `ReadableStore` names what `derive` returns and `useStore` reads.

*In `components`, `data`, `devtools`, `spec`, `state`.*

Five presets replace the ten: Ink (the new default), Aurora (the demo theme), Sand, Berry and Mono. A theme that names an old preset is refused by `applyThemeRequest` with the list of new names; a saved theme document still loads through `parseTheme`.

Twelve new hues built in OKLCH replace the eight, with series orders Classic, Aurora, Sand, Ink and Berry, each tested for red-green colour blindness and for 3:1 on every preset's panes.

Colours now come in ranges generated by the contrast each level must reach (`stepByContrast`, `mixOklab`): `--sf-color-bg-1..4`, `--sf-color-label-1..4`, `--sf-color-fill-1..4`, `--sf-color-gray-1..6`, `--sf-color-divider` and `--sf-color-accent-hover` / `-pressed`. Glass for floating controls (`--sf-glass-regular`, `-thick`, `-clear`, `-filter`, `-edge`, `-highlight`, `-shadow`, `--sf-glass-muted`) is tested against the worst thing behind it, and turns solid under reduced transparency, increased contrast and forced colours. A type scale adds `--sf-font-size-xs` and title sizes, weights and line heights.

Motion is timed by tokens (`--sf-duration-fast`, `--sf-duration`, `--sf-duration-slow`, `--sf-ease`, `--sf-ease-out`, `--sf-ease-spring`, `--sf-press-scale`), all stopped under reduced motion. Components follow the new look: buttons are fills that answer a press, menus, popovers, tooltips and the side navigation's drawer are glass, cards and panels lose their outlines, and a box inside a box gives up its fill. `NavBar` is new in `@surfaces-ui/components`: sections across the top on glass, the current section's pages beneath, and a full-screen menu on a narrow screen.

*In `components`, `page`, `spec`, `tokens`.*

Density now changes the controls: a new token, `--sf-control-size` (32px comfortable, 24px compact), sizes every button, field, segment and icon button, never under the target minimum (44px on a touch screen). Icon buttons draw their icon with `ControlIcon` (a new `close` icon) instead of ×, ✎, ↑ and ↓ characters, centred at any size. On a touch screen a tile's controls sit in one row with no box left behind after a tap.

`SideNav` folded away no longer keeps a strip beside the page: a menu button floats at the top left, and the navigation slides in from the left as a modal dialog: a drawer over a dimmed page on a wide screen, the whole screen under 40rem (focus inside, closed by Escape, its close button, a press outside or choosing a page). It no longer opens on hover. Under 40rem it is always folded and offers no pin (`SIDENAV_NARROW`).

*In `components`, `tokens`.*

A High contrast preset, and `Theme.contrast: "more"` for any theme. With it, edges reach 3:1, tertiary labels 7:1 and quaternary 4.5:1, dividers are stronger, glass is solid, and every pane and control draws its edge through the new `--sf-color-edge` token (transparent otherwise, and turned on by `prefers-contrast: more` too). Sand's accent is now a burnt orange with some brown in it, and its charts follow a new orange-led order.

*In `components`, `tokens`.*

The MCP app page follows the host's colours as well as its light or dark mode. It reads `hostContext.styles.variables` and takes the nearest preset with the host's own accent and corner radius (`themeFromHostStyles`); a host that shares no colours leaves it on the default theme. `hostStyleVariables(theme, mode)` writes a theme as those variables for a host that embeds the page.

*In `mcp`, `tokens`.*

Every sample model now has a written conversation about its own data. Healthcare, fraud, transportation and manufacturing get "What is in the … data?", written from each model's dashboard spec by `overviewConversation`.

*In `seeds`.*

Surfaces now speaks A2UI v1.0, the current version of the protocol, and still reads v0.9.

What changes in what the library writes and accepts:

- A binding is `{ "@path": "/a" }` and a function call `{ "@call": "name", "args": {} }`.
- A component's `accessibility` is `@accessibility`, and a component may name its catalog with `@catalogId`.
- `createSurface` is sent once for a surface, may carry its first `components` and `dataModel`, and no longer takes `theme`. A surface's theme and its reply contracts are the `surfaces_theme` and `surfaces_expects` extensions in `createSurface.metadata`.
- `updateDataModel` needs a `value`; `null` removes what is at the path.
- Metadata that is never drawn travels in A2UI's `extensions`: `@metadata` on a component, `metadata` on a surface and an action, and `metadata` on a json-render element and spec.

Nothing saved breaks: a v0.9 message, page, surface or conversation is turned into v1.0 when it is read (`upgradeMessage`, `upgradePage`, `upgradeSurface`). Code that builds components by hand needs `{ "@path": … }` where it wrote `{ path: … }`; `binding("/a")` writes one.

Not taken up from v1.0 yet: functions called across the wire, several catalogs in one surface, `allowedParents`, `@checks` and `@index`.

*In `spec`.*

Write a surface three ways. `analyticsMarkup` (from `@surfaces-ui/spec/react`) draws catalog components written as JSX (`<Ui.Metric … />`), `toMarkup` and `toJsonRender` write components back as JSX or a json-render spec, and `markupComponents` reads JSX into components. `fromJsonRender` now takes any type that names a catalog component as that component (an explicit `typeMap` still wins, and a `Table` with `sql` is still a `DataGrid`). `defineCatalog` adds `names`, the catalog's component names, typed. The generated component pages show each example as JSX, A2UI and json-render.

*In `spec`.*

Berry is now a deep pink-purple on plum-tinted greys, which turn warm, toward wine, in dark mode. Its charts open with a new magenta hue (`HUES.magenta`, between pink and purple) and follow a new order found the same way as the others. A theme saved from the old Berry keeps its colours. A new preset, Harbor, has cool slate greys, a clear blue accent and the Classic chart order.

*In `tokens`.*

A sixth preset, Moss: greys with a trace of green and a green accent, warmer in dark mode, with its own series order (`SERIES_ORDERS.Moss`) that keeps teal, blue and indigo away from the green it starts on.

*In `tokens`.*

### Fixed and improved

Accessibility fixes found by axe in a real browser. Status colours and accent text now reach 4.5:1 on every surface they are drawn on, including the soft accent fill. Explorer pills and pipeline graph nodes say their visible name first, then the rest as hidden text, so "Channel (attribute, in use)" rather than a label that differs from what is shown. Tables that scroll on their own take focus and are named regions. The chat's conversation log holds articles rather than list items without a list, and stream metric sparklines sit inside their definition. A new `.sf-visually-hidden` class is pinned so hidden text never widens a page from inside a scroll box.

*In `chat`, `components`, `tokens`.*

A link drawn as a button (`<a class="sf-button">`) is laid out like one. `.sf-button` set a height, which an inline `a` ignores, so its words sat at the top of the box; an `a.sf-button` is now an inline flex box with its words centred and no underline. Buttons are unchanged.

*In `components`.*

Chart tooltips write each value in full and rounded, in the measure's own format (6.1% rather than 0.0612345, $1,234.50 rather than 1234.5).

*In `components`.*

A `Chart` with `xBins` over a DECIMAL column now sizes its bins from the real range. The lowest and highest values were read as plain numbers, so a DECIMAL's unscaled digits widened the range a hundredfold or more and every value fell in one bin. They are now read with `numericValue` (`rangeBinWidth`).

*In `components`.*

The search index is built one source at a time. A table detail, its related tables or a search scoped to one source now waits only for that source, not for every source the server has. Before this, a large catalog (a Teradata system can take minutes) held up every discovery request after a server start, and those waiting requests used up the browser's connections to the server, so other queries on the page waited too. A search across every source still waits for all of them.

*In `discovery`.*

`analyticsMarkup` draws with the renderers loaded on first use, so a page written with a few `Ui.*` elements no longer loads every chart, editor and grid up front. Use `createMarkup(analyticsCatalog, analyticsRenderers)` for the renderers loaded at once.

*In `spec`.*

Aurora's chart colours now run teal, orange, pink, amber, purple, red, indigo, green. The sky blue that sat third read as one cool family with the teal. A theme saved with the old order is moved to the new one when it is read (`RETIRED_ORDERS`, `currentSeries`); colours a person chose are kept.

*In `tokens`.*

Ink's background and surfaces carry only a trace of blue (dark `#0C0C0F` and `#17181B`, light `#FBFBFC` and `#F0F0F2`), at the same lightness, so the indigo accent and the data are the colour on the page.

Sand's greys move from sage toward a warm yellow, like paper and sand, with more colour (dark `#14120A` and `#201D10`, light `#FAF9F1` and `#F2EEDC`), at the same lightness.

*In `tokens`.*

Sand and Berry have quieter backgrounds and cards again: half the tint they had, with the same lightness and hue, so their greys sit near Ink's. A theme saved with either set of earlier greys moves to the new ones, keeping its accent.

*In `tokens`.*

Aurora, Sand, Berry, Harbor and Moss have quieter backgrounds and cards: half the tint in their card colour and 40% less in their page colour, with the same lightness and hue. A theme saved with the earlier greys moves to the new ones, keeping its accent.

*In `tokens`.*
