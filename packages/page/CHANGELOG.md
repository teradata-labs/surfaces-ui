# @surfaces-ui/page

## 0.16.0

### Patch Changes

- e9c845c: A document page no longer says "Following the window that is already presenting this deck." when a second window joins a presentation: it opens on the presenter's slide and says nothing. The Present and Read buttons now have a tooltip that says what presenting does and which keys it takes, and the full screen button has one while presenting, like the buttons beside it.

## 0.15.0

### Patch Changes

- f67bed1: A document page no longer goes blank when its host gives it a model: the document script keeps the code its chat writes its prompt with. Its bar at the top is a ribbon while a document is worked on, with every button the same height, and is shown and hidden from the editor's rail; while presenting it is a short row with its own hide button. `Workspace` takes `railToggles`, for something of the host's own to show and hide beside its panels, and `DeckEditor` and `ReportEditor` pass it on.
- ef84592: Five first-view defects found in a blind design round are fixed. A field whose label already says "(required)" or ends in "*" no longer gets a second mark (`Form` fields, `TextField`, `Select`). A `NavBar` with one section draws a single bar with that section's pages in it. A button or badge placed straight in a site `Section` keeps its own width. A `PivotTable` row heading reads as words ("Engine program" for `engine_program`) unless it has a label. `<sf-badge>` in a page's own HTML stays on one line inside a flex row.
  
  Three defaults change. Red is no longer among the first four chart colours of any named order (Classic, Ink, Berry, Aurora, Moss), so a second series beside a target does not read as a warning; a saved theme holding an older order moves to the new one when read. The catalog's `DataGrid` no longer shows the query time or "Run again" (`queryInfo={false}` on the component, which keeps them by default). A loose field (`TextField`, `Select` and the rest) is at most as wide as a form, 40em.
  
  Two more fixes: a `FilterSelect` bar that is wider than its box becomes a select, and a grid column is wide enough for the heading it shows.
  
  A grid column with no width of its own now fits the values in its first rows and its heading, so short codes no longer take the room long names were cut short for. `FeatureGrid` fills its last row, and five, six or nine cards go three across so none is left alone. A loose field drawn in a surface keeps to 40em too.
  
  `catalogPrompt(catalog, { events })` writes the prompt for where the UI is drawn, as `validatePage`'s `events` already told the validator: with `[]` (a page drawn once, nobody listening) it says a control must run a function. `docs/catalog/page-prompt.md` and `docs/catalog/site/page-prompt.md` are that prompt for the two catalogs.
- 3098b66: Two windows presenting the same deck follow each other in a Claude artifact.
  
  - A move is now told between a browser's own windows as well as through the host's records, so a second window of the same browser follows at once. Through the records alone a move could arrive as late as the host's next refresh, about half a minute.
  - A window that begins presenting while another already is goes to that window's slide and leaves it there. Before, it told its own first slide and pulled the presenter back to it.
  - A window that stops presenting says so, so the next one to begin starts where it is.

## 0.14.0

### Minor Changes

- f247a7d: Four chart props, each in the catalog, and one CSS variable.
  
  - **`flag` on a reference line** (`references: [{ value: 900, label: "Target", flag: "above" }]`, or `"below"` for a floor): the bars or points past the line take the theme's danger colour, the legend names that colour, and a note under the chart lists them in words. With several series only the last one's marks are coloured.
  - **`orderBy`**: a column that gives the categories their order (a process's stages, sizes small to large). The engine sorts on it.
  - **`table`**: offers the chart's numbers as a table folded under it ("Show as table"), up to 200 rows.
  - **`valueLabels: "none"`**: leaves off the amounts a few bars otherwise carry.
  - **`--sf-chart-font-size`** (px or rem), set on or above a chart, sizes its axis labels, legend and amounts.
- 4b83917: Charts give their numbers by default, with no new props.
  
  - **Bars carry their amounts**: up to 24 unstacked bars, and the parts of up to 6 stacked bars. An axis writes a number in full under ten thousand ("1,200", not "1.2K"), so it agrees with the bars.
  - **A category with no value is "No value"**, drawn last, where it was "null". A click on it reports `null`. Set the words with the label `chart.noValue`.
  - **A split line no longer slopes across points a group has no rows for**: the amount there is 0 for a sum or a count, and the line breaks for anything else.
  - **A funnel is drawn as centred bars**, each named with its amount and its share of the largest stage.
  - **A heat map writes its cells' numbers** where they fit, names its months briefly, marks an empty cell with a dash and puts figures at the ends of its legend.
  - **A flow chart is one colour with quiet nodes**, each named with its amount, ordered so the fewest ribbons cross.
  - **A line named at its end has room for its whole name**, and a stack with more parts than the theme has colours gives each its own tint. The note that colours repeat now shows only past three times the palette.
  - **Changed: a chart's advice goes to the console in a production build**, and stays on the page in development. `advice` now also takes `"console"`; `advice: true` always shows it on the page.
- 5ed07cf: The deck's chat says what answered. A `DeckAsk` may resolve with `{ text, model }` in place of the text alone, and `DeckChat` then writes "Answered by …" under that answer. A document in a Claude artifact shows what the host reports: the kind of model ("Claude, default model") when the host chose, since it gives no name then, and the model's own name when the page named one with the new `model` option of `mountDocument` and it answered.
  
  Saving a file while presenting works in a Claude artifact: the page leaves the whole screen first, so the host's confirmation can be seen, and stays in the presenting view.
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
- a84eab4: A report or a dashboard becomes a deck in one call. `deckFromReport(report)` and `deckFromPage(page)` set what is already written out as slides: the title on an opening slide, a row of `Stat` numbers as a slide of tiles, each chart or table as a figure slide with the words before it beside it, and a part that is only words as a slide of points. The deck is a `DeckDocument` like any other, so it opens in the deck editor and its charts are charts in the PowerPoint file. In a document page, a report has two new buttons: "Slides" saves that PowerPoint file and "Deck" saves the deck to go on working on.
- f9730d9: A document's tables can be saved as CSV files. `rowsToCsv(rows, columns?)` writes rows already held whole as CSV, with text a spreadsheet would run as a formula defused. In a document page, a deck and a report both have a "CSV" button: one file for one table, a zip of them for more.
  
  A document page's files moved out of the editor's panel into the bar at the top: one button (PowerPoint for a deck, Word for a report) and a "Save and export" menu with every other file, the data, and the document itself as "Save as JSON" and "Open a JSON file". A report's outline is set from the left; its lines were centred.
- 2c115d9: Every data component's failure has "Try again".
  
  - **New: "Try again" on the rest of the data components.** A failed sparkline, bullet graph, small multiples, map, box plot, correlation, table comparison, cohort grid, metric tree or row list asks its query once more, as tables, charts, numbers and pivots already did. `useQueryState` and `useMeasure` return `retry()`.
  - **Changed: a failed table's footer no longer says "Query failed".** The failure in the table's body says it once. The `grid.failed` label is gone.
  - **New: a switch that keeps a failure's reason from readers.** A database's error can name tables, columns or SQL. Wrap a page in `<FailureReasons>` (or pass `hideReason` to one `QueryFailure`, or `hideFailureReasons: true` to `mountPage`, `mountApp` and `mountDeck`) and a failed query shows its sentence and "Try again" with no "What went wrong" and no `data-error` in the page. `onError` is still told the text, so a host or an agent can act on it.

### Patch Changes

- 9f462e1: Charts and tabs fit a phone-width page. Found by drawing model-written pages 390 px wide.
  
  - **Funnel**: stage names take the room the longest needs and wrap; they were cut off at the chart's edge.
  - **Legend**: one that does not fit a line wraps onto up to three lines before it pages; a paged legend cut its last name mid-word.
  - **Axis numbers**: an axis that reaches ten thousand writes every tick short ("3K 6K 9K 12K"), and numbers under bars on their side no longer run into one another.
  - **Tabs**: more tabs than the width holds scroll inside the strip; a fourth tab made the whole page scroll sideways.
  - **Series order**: a split chart's series come in the same order, and the same colours, on every load; they followed whatever order the database returned rows in.
- 4e972bc: Two fixes to themes.
  
  - **The Broadsheet and Atlas looks get the muted chart colours they ask for.** Their charts were drawn in the full tested colours and opened with an orange, because too few quiet hues stood apart from a quiet accent (a brass, a salmon). A quiet hue may now be a little deeper or paler beside such an accent, still 3:1 on the theme's surfaces and still passing every series check, so both looks lead with their own accent, and so do `muted` and `ink` on every built-in theme with a coloured accent. Themes whose tone already applied keep the colours they had. A theme whose accent is a grey (Mono, High contrast) has no colour to lead with: a `chartTone` in a request is now reported in `problems` and the theme keeps its charts, where before it was given another theme's colours with nothing said. `chartColorsLedBy` answers with nothing where `chartColorsFrom` falls back.
  - **An accent too faint for a background is still moved until it can be seen, and now says so.** `applyThemeRequest` adds to `problems` that the accent was too faint against the light or dark background and names the colour used in its place (white on Ink: `#8F8F8F` in light, white kept in dark), and lists the entry in a new `adjusted`, which sets what was changed apart from what was refused. It is shown wherever theme problems are: above a surface, page, deck or report, beside a `ThemeSwitch`, in an office file's `officeLook().problems`, in a document page's `status/main`, and under the accent box of a document's Look section. A theme edit with such an accent is kept, not refused (`checkedTheme` gives `adjusted`).
- 4fdbe03: The page scripts are smaller, and draw and check what they did.
  
  - **`surfaces-page.js` is 449 KB gzipped (was 478) and `surfaces-connected.js` 486 KB (was 515).** Their builds leave out the catalog's descriptions: prose for an agent's prompt, the docs and an editor's list of components, none of which these two scripts hold. What a page may contain, and every word of a refusal, is the same.
  - **All three scripts leave out the code that writes a schema as JSON Schema**, which nothing in them calls: 5.5 KB each, so `surfaces-document.js` is 557 KB (was 563). It keeps the descriptions, since its editors and its chat read them. A contract or a component of the page's own given as JSON Schema is still read.
- 6f69860: A deck's PowerPoint file keeps its facts, its links and its tables' columns.
  
  - **Facts and links are text.** A `KeyValue` and a `Link` on a slide, alone or in a `Column` with other words, are written as text. Where no picture of them could be taken, as in a Claude artifact, the whole column was a dashed box reading "Column (not exported)".
  - **A table has the grid's own columns.** `columns.order`, `hidden`, `labels` and `widths` are followed: the file had every column in the query's order, equally wide, under its raw name ("Ms" for a column labelled "Median milliseconds").
  - A column with no number in it is set to the left. An empty one was set to the right as if it held numbers.
- 983bc95: Present a deck from the keyboard, and see its speaker notes.
  
  - **`DeckView` takes `presenting`**: the deck takes focus when drawn and its keys work wherever focus is, with no click first. Right, Down, Space and Page Down go forward (a slide's build first), Left, Up, Shift+Space and Page Up go back, Home and End as before. Keys are still left alone while a person types, and Space is left to a button it would press.
  - **Speaker notes**: while presenting, a Notes button and the N key show the slide's `notes` as plain text under the slide. They start closed, so a shared screen shows them only when the presenter asks; a slide with none says so.
  - **Presenter view**: `DeckView` takes `presenter` (the notes always open at half the height, with what comes next and the time since it began) and `step` with `onStep`, so a host can hold two views of a deck on the same step. In the document page a Presenter view button turns it on, and every window presenting the same deck stays on the same slide and step: through the host's records (`present/main`) in a Claude artifact, where a page cannot open a window, and between a browser's own windows otherwise. The room's window shows the slide alone.
  - **Escape**: `DeckView` calls `onExit`. In the document page (`surfaces-document.js`) Escape leaves Present, or Read for a report, and returns to the editor whether or not the whole screen was on, with focus back on the button that began it.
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

## 0.13.0

### Minor Changes

- 810216a: A document's data is easier to change. The Data panel has a grid of a table's own rows to type in (cells, column names, rows and columns added and removed), cells copied from a spreadsheet paste in from the cell in hand, pasted into a column's name they bring their headings, and "New table" starts an empty one (`cellFromText`, `setRowCell`, `addRow`, `removeRow`, `addColumn`, `removeColumn`, `renameColumn`, `pasteCells`). The deck's chat is shown the tables and may add, replace or remove one (`DeckChat` takes `data` and `onData`; `deckEditPrompt` takes `data`, `deckEditRequest` the tables, and `parseDeckEdits` answers with `data` too). `mountDocument` takes `sources`, so a table can be read, and read again, from a database through the viewer's connector (`connectorQuery`). A page lists the connectors it was granted and offers each without being named them, and where none is granted the Data panel says how to have one connected (`noSource` on `DataPanel`, `DeckEditor` and `ReportEditor`). `connectorQuery` reads any connector that answers with data: one with no tool that takes SQL has the host's model choose a granted tool for the request, and an answer in an unknown form is read from the longest list of records in it or from where the model says the rows are (`findRecords`, `rowsAt`), the values always the connector's own.
- d092b8f: Add `surfaces-document.js` to `@surfaces-ui/page`: `surfaces.mountDocument(element, file, { host })` draws a deck or a report to work on, with its editor, a presenting view and its files. With a host that keeps records (a Claude artifact) the document is kept a record for each slide or block, so a person's change and an agent's are each one small write. `DeckEditor` takes `print={false}` for a host whose pages cannot print.
  
  The new `surfaces-documents` plugin publishes a document this way from Claude.

## 0.12.0

### Minor Changes

- 721a273: Catalog components as HTML elements, as a trial: `surfaces.defineElements({ theme })` draws `<sf-chart>`, `<sf-metric>`, `<sf-data-grid>` and the other components that do not lay others out wherever a page's own HTML places them. The elements share one data model, so a filter bar, a chart's bar or the page's own script (`setData`) filters every view, and each element is checked against the catalog before it is drawn. A page can add components of its own (`components: { RouteMap: { props, draw } }` is `<sf-route-map>`), with props as JSON Schema and a `draw` in plain DOM; they are checked and share the data model like the catalog's.
- 721a273: A theme's charts can lead with its own accent (`chartColorsFrom` in tokens; the page script uses it for a theme given with no `charts`), and the catalog's `Chart` takes `splitSlots`, so a value of `splitBy` keeps one of the theme's series colours in every chart.
  
  A figure without its card, and chart colours that follow a theme's accent. `Metric` and the catalog's `Stat` take `plain`, which draws the label and the number alone for a page that lays its own figures out; `--sf-figure-size` sizes the number. `chartColorsNear(accent)` gives the tested series order that leads with an accent's hue, and the page script uses it for a theme passed with no `charts`.
  
  A table without its box, and a figure in a page's own face. `DataGrid` takes `plain` (a catalog prop too): rules alone, with no outer edge, no filled header or footer, no striped rows and no query time, for a page that sets its own tables out. `--sf-figure-font` and `--sf-figure-weight` set the face and weight of a `Metric`'s or `Stat`'s number, beside `--sf-figure-size`.
  
  A look in the theme. A theme takes `display`, a named face for headings and headline figures (`didone`, `grotesque`, `condensed`, `old-style`, `mono`, or `body` for the theme's own font), and `chrome`: `panes` gives each figure, card and table its box, `rules` draws them with lines alone. Both are in a theme request, so a page's `theme`, a surface's `surfaces_theme` and `ThemeSwitch` take them, and `ThemePicker` offers them.
  
  Quieter charts, a data face and outlined chrome. `chartColorsFrom(theme, tone)` takes a tone for the colours beside the accent: `muted` (the tested hues at six tenths of their strength) or `ink` (greys of the text first); each set is checked as the full one is and holds about four colours. A theme request takes it as `chartTone`, and the page script on a theme with no `charts`. A theme takes `dataFace: "display"`, which sets a figure's label, a table's headings and cells and a chart's axis and legend text in the display face (`--sf-font-data`), and `chrome: "outlines"`, a hairline box with square corners and no fill round each figure, card and table.
  
  Five looks as built-in themes: `Broadsheet`, `Swiss`, `Zine`, `Atlas` and `Logbook` (`lookPresets`; `builtInThemes` is the presets and the looks). Each is chosen by name wherever a preset is: `presetByName`, a theme request's `preset`, `ThemeSwitch`, the page script's `theme`, and `ThemePicker`, which also gains controls for the data face and the chart tone. `docs/looks.md` explains what a look is and how to write one.
  
  `Masthead` and `SectionHead`: a page's furniture as components, in the layout of a look (`plain`, `broadsheet`, `swiss`, `zine`, `atlas`, `logbook`), following the theme's look when no `layout` is given. Both are in the basics catalog, so an agent's surface, a page document and a plain page (`<sf-masthead>`, `<sf-section-head>`) can have them.
  
  `toElements` (`@surfaces-ui/document`) writes components as the tags `defineElements` draws; each component's generated docs page ends with its tag, and `docs/html-elements.md` is the guide to custom pages in plain HTML.

## 0.11.2

No changes in this release.

## 0.11.1

No changes in this release.

## 0.11.0

No changes in this release.

## 0.10.0

### Patch Changes

- 757b31b: The plain page script no longer carries `AlertList`, `AlertEditor` and `ColumnLineageView`. They read from a backend of their own, which `mountPage` and `mountApp` cannot be given, so in a plain page they only said one was missing. A page that names one now gets a notice saying the script does not carry it and where it is drawn. `surfaces-page.js` is 6 KB smaller gzipped (448 KB to 441 KB), and `surfaces-connected.js` the same (484 KB to 478 KB). `ColumnLineage`, which is handed its tables and links, is still drawn, and all four work as before in a React app.
  
  In `@surfaces-ui/components` the lineage components that read from a backend are in a file of their own; every export is where it was.

## 0.9.0

### Patch Changes

- cb4b02e: A page that carries its own rows now draws under a Content Security Policy without `'unsafe-eval'` (a locked-down web view, an embed on a strict site). `memoryDataSource` and `pageDataSource` built their Arrow columns with Arrow's own builders, which run text as code; they now use `vectorOf` and `tableOf`, new in `@surfaces-ui/data`, which build the same columns without it.

## 0.8.0

### Minor Changes

- 78729a3: Apps as documents. `AppDocument` holds a whole app: pages on routes ("/orders/[id]"), values every page shares at `/app` (kept in the address or the tab's storage when declared so), and navigation. `parseApp` and `validateApp` check it, including every `navigate`, link and binding against the routes and declared values. `AppView` (`@surfaces-ui/spec/react`) runs one under any router, and `mountApp` (`@surfaces-ui/page`) runs one from a plain HTML page with hash routing. A `DataGrid` with `rowKey` and an `action` opens a row (its key at `/@event/key`), a filter value may be a binding such as `/@route/id`, `navigate` fills a route's brackets from its values, and a `Link` to a path opens in place inside an app. Route parsing moved from `@surfaces-ui/next` to `@surfaces-ui/spec`; `next` exports the same names.
- 4dbc4fa: A button in an app document can change data. `run` is a new action function: it names an operation the server defines and gives it arguments, with `matching` (every row a data component's query matches) and `then` (a `navigate` or `setValue` once it is done). An app lists the operations it runs in `operations`, and `validateApp(app, catalog, options)` checks every `run`, against the server's definitions when given them (`appOperationChecks` in `@surfaces-ui/spec`). `AppView` takes `operations` (any `Operations`: `memoryOperations`, a client over `fetch` to your own route, the Connect client) and does the rest: one press is one request, the button says it is working, a value the server refuses is said beside its field, an operation that needs approval asks in a dialog after the digest of what it shows has been recomputed (with a word to type when it cannot be undone), a partial run shows what was left alone, data components on the sources the operation `refreshes` read again, and how it went is at `/@run/<component id>`. `operationRunner` does the same for a surface outside an app, and `mountApp` takes `operations` and `operationDefinitions`. `appAgentPrompt(catalog, { operations })` lists the operations an agent may use. `ConfirmDialog` takes `typedWord` and `reason`, and `useConfirm` gives `ask`. `SurfaceView`'s `onAction` is given a second argument for an action with something to run later. `CONFIRM_WORD` and `needsTypedConfirmation` moved to `@surfaces-ui/data`; `@surfaces-ui/agent` still exports them.

### Patch Changes

- 3a576da: Generate whole apps. `appAgentPrompt` tells a model how to write an `AppDocument`, and `appTool` (`write_app`) returns `validateApp`'s problems to the model in the same turn. App documents take slot pages the host draws (`slots`), and `AppView` takes `navFooter` and `onPage`. `useHashLocation` routes an app with no router. `create-surfaces` now writes the app as one document, `src/app.json`, with a single shell, `src/main.tsx`.
- 1343077: A page about one record, and a form that saves it. A `PageDocument` takes `record` (`{ sourceId, sql, key: { column, value } }`): one read-only query, read once for every component on the page and laid at `/@record/page`. The row is never in the page's data, so `onDataChange` and an agent's turn never hold it. `RecordForm` (`@surfaces-ui/components`, and a catalog component) shows one record and saves it by running an operation the server defines: its fields are that operation's arguments, the draft holds only what changed, a value the server refuses is said beside its field and several are listed above the fields, a save over someone else's change is refused with what was typed kept, and with no `recordKey` it creates a record and can move to its page. `AppView` asks before leaving changes that are not saved (`leave` for a dialog of your own), reads a page's record through `readRecord` (`recordReader(dataSource)`), and takes `operationDefinitions` so a server render has the form's fields.
  
  `appCatalog` and `appRenderers` (`@surfaces-ui/spec`) are the basics and the record components with no charts, for apps about records; `analyticsCatalog` lists the record components too, and `siteComponents` is the site's own set for `extendCatalog(appCatalog, …)`. `validatePage` checks a `record`'s shape and every binding to `/@record`; `validateApp` holds a form's `save` to what a `run` is (a catalog names such props with `runs`); `validateAppData` checks a record's key and the columns a page binds to. For a host with its own components, `@surfaces-ui/runtime` has `useRecord`, `useRecordSlot`, `useUnsavedChanges`, `useOperationDefinition`, `records` on `SurfaceView` and `getData` for a renderer.
  
  `surfaces-page.js` is 9 KB larger gzipped (408 KB), and its budget is now 410 KB.

## 0.7.0

### Patch Changes

- 4c21063: The page bundle builds again with the new chart types: its ECharts stand-in names the funnel, heatmap, sankey and treemap charts and the visual map, which the page's full ECharts build already has.

## 0.6.0

### Patch Changes

- ec8f7a8: `surfaces-connected.js`: a page no longer sends every view's query to the connector at once. The first goes alone, which is when a connector starts and the person is asked to allow it; the rest follow two at a time, and a connector that answers that it is not ready is asked once more. Before, on a connector that was slow to start, some views drew and others failed.

## 0.5.0

### Minor Changes

- dff523d: Live data in a Claude artifact, with no server. `@surfaces-ui/page` ships a second script, `surfaces-connected.js`, whose `surfaces.mountConnectedPage(el, page, { sources })` reads a real database through a connector the viewer already has (Postgres, MySQL, DuckDB or Teradata). Sorting, filtering, paging and totals still run in the database. `@surfaces-ui/engine-mcp/hosted` runs the MCP engine over a connection something else holds (`createMcpEngineOver`, `sqlOver`, `ToolCaller`). `@surfaces-ui/sql` can be built with its parser left out: base queries are then checked as text and wrapped as written.

## 0.4.0

No changes in this release.

## 0.3.0

No changes in this release.

## 0.2.0

No changes in this release.

## 0.1.0

### Patch Changes

- 582569d: Five presets replace the ten: Ink (the new default), Aurora (the demo theme), Sand, Berry and Mono. A theme that names an old preset is refused by `applyThemeRequest` with the list of new names; a saved theme document still loads through `parseTheme`.
  
  Twelve new hues built in OKLCH replace the eight, with series orders Classic, Aurora, Sand, Ink and Berry, each tested for red-green colour blindness and for 3:1 on every preset's panes.
  
  Colours now come in ranges generated by the contrast each level must reach (`stepByContrast`, `mixOklab`): `--sf-color-bg-1..4`, `--sf-color-label-1..4`, `--sf-color-fill-1..4`, `--sf-color-gray-1..6`, `--sf-color-divider` and `--sf-color-accent-hover` / `-pressed`. Glass for floating controls (`--sf-glass-regular`, `-thick`, `-clear`, `-filter`, `-edge`, `-highlight`, `-shadow`, `--sf-glass-muted`) is tested against the worst thing behind it, and turns solid under reduced transparency, increased contrast and forced colours. A type scale adds `--sf-font-size-xs` and title sizes, weights and line heights.
  
  Motion is timed by tokens (`--sf-duration-fast`, `--sf-duration`, `--sf-duration-slow`, `--sf-ease`, `--sf-ease-out`, `--sf-ease-spring`, `--sf-press-scale`), all stopped under reduced motion. Components follow the new look: buttons are fills that answer a press, menus, popovers, tooltips and the side navigation's drawer are glass, cards and panels lose their outlines, and a box inside a box gives up its fill. `NavBar` is new in `@surfaces-ui/components`: sections across the top on glass, the current section's pages beneath, and a full-screen menu on a narrow screen.
