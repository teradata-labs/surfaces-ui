# @surfaces-ui/components

## 0.16.0

### Patch Changes

- @surfaces-ui/data@0.16.0
  - @surfaces-ui/icons@0.16.0
  - @surfaces-ui/proto@0.16.0
  - @surfaces-ui/tokens@0.16.0
  - @surfaces-ui/trace@0.16.0

## 0.15.0

### Minor Changes

- f67bed1: A document page no longer goes blank when its host gives it a model: the document script keeps the code its chat writes its prompt with. Its bar at the top is a ribbon while a document is worked on, with every button the same height, and is shown and hidden from the editor's rail; while presenting it is a short row with its own hide button. `Workspace` takes `railToggles`, for something of the host's own to show and hide beside its panels, and `DeckEditor` and `ReportEditor` pass it on.
- bfd695c: One name means one thing across the stable packages. Nine names that two packages declared were renamed or are no longer exported; the old names are gone, so change the import. The table is also in `docs/api-stability.md` ("Renamed in 0.15.0").
  
  - **`@surfaces-ui/chat`**: `MenuButton` is now `ChatMenuButton`; change the import. `MenuButtonProps` is now `ChatMenuButtonProps`; change the import. `MenuItem` is now `ChatMenuItem`; change the import. `MenuGroup` is now `ChatMenuGroup`; change the import. They are the chat's popover (a dialog that holds checkboxes and links), not the menu of `@surfaces-ui/components`, which keeps `MenuButton`, `MenuItem` and `MenuGroup`.
  - **`@surfaces-ui/chat`**: `DataPanel` is now `AttachDataPanel`; change the import. `DataPanelProps` is now `AttachDataPanelProps`; change the import. It attaches domains, tables and files to a message; `DataPanel` of `@surfaces-ui/spec/react`, which edits a document's data, keeps its name. The `browse` prop of `AnalyticsChat` and `ChatComposer` takes the same object as before.
  - **`@surfaces-ui/components`**: `emptyReport` is now `emptyReportState`; change the import. It is the empty `ReportState` of `ReportBuilder`; `emptyReport` of `@surfaces-ui/document`, which makes a report document, keeps its name.
  - **`@surfaces-ui/components`**: `useImageResolver` is now `useProvidedImageResolver`; change the import. It reads the resolver given to `ImageResolverProvider`; `useImageResolver` of `@surfaces-ui/runtime` (and `@surfaces-ui/spec/react`), which reads a surface's `resolveImage`, keeps its name.
  - **`@surfaces-ui/data/conformance`**: `messageOf` is no longer exported. It was the suite's own helper and read an error differently from `messageOf` of `@surfaces-ui/components`; write `error instanceof Error ? error.message : String(error)` in a check of your own.
  
  No CSS class, no catalog component and nothing an agent writes changed.
  
  `pnpm check:api` now ends with the names that more than one stable package declares and marks a new one; the twenty that remain, each with its reason, are in `docs/api-stability.md` and `api/duplicate-names.md`.

### Patch Changes

- ef84592: Five first-view defects found in a blind design round are fixed. A field whose label already says "(required)" or ends in "*" no longer gets a second mark (`Form` fields, `TextField`, `Select`). A `NavBar` with one section draws a single bar with that section's pages in it. A button or badge placed straight in a site `Section` keeps its own width. A `PivotTable` row heading reads as words ("Engine program" for `engine_program`) unless it has a label. `<sf-badge>` in a page's own HTML stays on one line inside a flex row.
  
  Three defaults change. Red is no longer among the first four chart colours of any named order (Classic, Ink, Berry, Aurora, Moss), so a second series beside a target does not read as a warning; a saved theme holding an older order moves to the new one when read. The catalog's `DataGrid` no longer shows the query time or "Run again" (`queryInfo={false}` on the component, which keeps them by default). A loose field (`TextField`, `Select` and the rest) is at most as wide as a form, 40em.
  
  Two more fixes: a `FilterSelect` bar that is wider than its box becomes a select, and a grid column is wide enough for the heading it shows.
  
  A grid column with no width of its own now fits the values in its first rows and its heading, so short codes no longer take the room long names were cut short for. `FeatureGrid` fills its last row, and five, six or nine cards go three across so none is left alone. A loose field drawn in a surface keeps to 40em too.
  
  `catalogPrompt(catalog, { events })` writes the prompt for where the UI is drawn, as `validatePage`'s `events` already told the validator: with `[]` (a page drawn once, nobody listening) it says a control must run a function. `docs/catalog/page-prompt.md` and `docs/catalog/site/page-prompt.md` are that prompt for the two catalogs.
- 83de160: `Card` takes `tone` (`accent` or `quiet`), which fills the card to set it apart from the cards beside it: a stack of bands, a row where one option is the one to read first. Ordinary and quiet text are tested on both fills in every built-in theme, and a deck's PowerPoint file carries the fill.
  
  A deck's PowerPoint file now writes a row of words (on its own or inside a card) as each child's words side by side in the row's shares of the width, and a `Divider` as a line. Both were left as a dashed "not exported" outline before. In the page, a vertical `Divider` given room of its own is as tall as that room.
  
  The documents plugin gains a second skill, `document-brand-example`: a worked brand for an invented company, with a script that counts the colours and typefaces in an exported PowerPoint file.
- Updated dependencies [1f7e793]
- Updated dependencies [dd94f11]
- Updated dependencies [2193aba]
- Updated dependencies [ef84592]
- Updated dependencies [bfd695c]
  - @surfaces-ui/data@0.15.0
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
- 4b83917: Charts give their numbers by default, with no new props.
  
  - **Bars carry their amounts**: up to 24 unstacked bars, and the parts of up to 6 stacked bars. An axis writes a number in full under ten thousand ("1,200", not "1.2K"), so it agrees with the bars.
  - **A category with no value is "No value"**, drawn last, where it was "null". A click on it reports `null`. Set the words with the label `chart.noValue`.
  - **A split line no longer slopes across points a group has no rows for**: the amount there is 0 for a sum or a count, and the line breaks for anything else.
  - **A funnel is drawn as centred bars**, each named with its amount and its share of the largest stage.
  - **A heat map writes its cells' numbers** where they fit, names its months briefly, marks an empty cell with a dash and puts figures at the ends of its legend.
  - **A flow chart is one colour with quiet nodes**, each named with its amount, ordered so the fewest ribbons cross.
  - **A line named at its end has room for its whole name**, and a stack with more parts than the theme has colours gives each its own tint. The note that colours repeat now shows only past three times the palette.
  - **Changed: a chart's advice goes to the console in a production build**, and stays on the page in development. `advice` now also takes `"console"`; `advice: true` always shows it on the page.
- 67989cb: A page's reader no longer sees a developer's notice or a database's error in place of a table, chart or number.
  
  - **Changed: a component that depends on a choice nobody has made waits quietly.** A table, chart or number whose `filters` read a path nothing has written yet draws one plain line, its own `emptyMessage` or "Make a choice above to see this.", instead of "The filter on supplier_name has no value yet." The agent gets an `advice.filter` note saying which filter waits; filters that cannot be read are a plain line too, with the reason in `data-error`.
  - **Changed: a query that fails reads plainly.** Pages drawn by `SurfaceView` show the author's `errorMessage`, else "This could not be shown right now.", where the database's text used to be. The text goes to the agent as an `advice.query` note and stays in `data-error`. A test or host that read the database's text from the page must read `data-error`.
  - **Changed: one failure state for every data component** (`QueryFailure`, exported). A failed table, chart, number or pivot shows a plain sentence, a "Try again" button, and the engine's text under "What went wrong" (closed when the page gave an `errorMessage`, open when it did not), in the page's own type instead of red monospace. The other data components show the same without the button. A test that read the alert's whole text must read `.sf-failure-line` or `data-error`.
  - **New: `onError(message)` on the data components** (`DataMessages`), told the engine's text once for each failure.
  - **New: `turnText` lists `advice.*` notes apart from what the person did**, under "Notes on what you drew".
  - **New: a calculation written with aggregate calls works.** A chart measure `expression: "SUM(delay_days) / SUM(movements)"` with no `terms` was refused. It is now read as the same calculation with its terms named (`liftAggregateCalls` in `@surfaces-ui/data`).
- 779e32b: A select filter for a page, and an editor a keyboard can scroll. `FilterSelect` is a labelled choice of one column's values (a select, a bar of up to six with `display: "segmented"`, or chips with `multiple`) that writes an `eq` or `in` filter into a page's shared filter list, beside `FilterSearch` and `DateRangePicker`; the choices are `options` or the column's distinct values read by the database, and `words` shows codes as words. A catalog component can check props together with `refine`. An SQL or code editor whose text is taller or wider than its box is now a keyboard stop, so what is out of view can be reached without a mouse.
- 8830018: A shorter prompt for agents that build pages, and a search box. The generated page prompt (`docs/catalog/agent-prompt.md`) is now less than half its size: it writes the components a page, report or dashboard is made of in full (`pageAnalyticsComponents`), lists the rest by one line for the `component_docs` tool, and says a prop line once when three or more components share it (`sharedProps`, on by default in `catalogPrompt`). Every component in full is in `agent-prompt-full.md`. `FilterSearch` is a labelled search box over one text column that writes a `contains` filter into a page's shared filter list (`withTextFilter` and `textOfFilters` in `@surfaces-ui/data`). A `Row` child that is not drawn no longer keeps its share of the width.
- 7726dae: A table's headings read as words.
  
  - **Changed: `DataGrid` shows a column name as words by default.** `customer_name` is headed "Customer name", `orderedAt` "Ordered at", `customer_id` "Customer ID". Only the heading changes: sorting, filtering, exports and the heading's tooltip keep the column's own name, and a heading given in `columns.labels` is shown as given.
  - **New: `rawNames` on `DataGrid`** keeps the names as they are, for a tool whose reader writes SQL. `QueryResult` and `ObjectDetail` use it, so the SQL workspace and the schema explorer are unchanged.
  - A test or script that found a heading by its column name must use the words, or pass `rawNames`.
  - **Changed: `columnWords` reads `id` as "ID"** however the name is written (`customer_id` is "Customer ID", where it was "Customer id").
- f9730d9: A document's tables can be saved as CSV files. `rowsToCsv(rows, columns?)` writes rows already held whole as CSV, with text a spreadsheet would run as a formula defused. In a document page, a deck and a report both have a "CSV" button: one file for one table, a zip of them for more.
  
  A document page's files moved out of the editor's panel into the bar at the top: one button (PowerPoint for a deck, Word for a report) and a "Save and export" menu with every other file, the data, and the document itself as "Save as JSON" and "Open a JSON file". A report's outline is set from the left; its lines were centred.
- 2c115d9: Every data component's failure has "Try again".
  
  - **New: "Try again" on the rest of the data components.** A failed sparkline, bullet graph, small multiples, map, box plot, correlation, table comparison, cohort grid, metric tree or row list asks its query once more, as tables, charts, numbers and pivots already did. `useQueryState` and `useMeasure` return `retry()`.
  - **Changed: a failed table's footer no longer says "Query failed".** The failure in the table's body says it once. The `grid.failed` label is gone.
  - **New: a switch that keeps a failure's reason from readers.** A database's error can name tables, columns or SQL. Wrap a page in `<FailureReasons>` (or pass `hideReason` to one `QueryFailure`, or `hideFailureReasons: true` to `mountPage`, `mountApp` and `mountDeck`) and a failed query shows its sentence and "Try again" with no "What went wrong" and no `data-error` in the page. `onError` is still told the text, so a host or an agent can act on it.

### Patch Changes

- c3d287a: A new spacing token, `--sf-space-half`, for the smallest gap or padding: half of `--sf-space-1`, rounded to a whole pixel, so 2px in a comfortable theme and in a compact one. The components use it where their stylesheet had a fixed 2px (the padding of a segmented control and the inset of its thumb, the gap between a label and its field, and the like), and `--sf-space-1` for three fixed 4px gaps in the draft card. Nothing moves in a comfortable theme; in a compact one (the Mono and Logbook themes among them) the 2px gaps stay 2px and the draft card's three gaps go from 4px to 3px, in step with the rest of the spacing.
- 9f462e1: Charts and tabs fit a phone-width page. Found by drawing model-written pages 390 px wide.
  
  - **Funnel**: stage names take the room the longest needs and wrap; they were cut off at the chart's edge.
  - **Legend**: one that does not fit a line wraps onto up to three lines before it pages; a paged legend cut its last name mid-word.
  - **Axis numbers**: an axis that reaches ten thousand writes every tick short ("3K 6K 9K 12K"), and numbers under bars on their side no longer run into one another.
  - **Tabs**: more tabs than the width holds scroll inside the strip; a fourth tab made the whole page scroll sideways.
  - **Series order**: a split chart's series come in the same order, and the same colours, on every load; they followed whatever order the database returned rows in.
- 779e32b: A code editor whose text is taller or wider than its box is a keyboard stop of its own, so the text out of view can be reached by keys.
- cda555e: Small clean-ups found by a linter, with no change to what anything does or looks like: imports nothing used are gone, and the stylesheet rule for a pill (`.sf-pill`) no longer sets its least height twice (the second, which already won, is kept).
- 864fc2c: A chart whose x is a month keeps the months in calendar order. Before, a bar chart sorted its bars largest first even when the categories were "01" to "12" (read as "03, 02, 05, 04, 01, 06"), and "2025-03" codes were shuffled by size too.
  
  - **Fixed:** a category that is a place in the calendar is drawn in calendar order, split or not, unless `sort: "value"` is given: a month's name ("Mar", "March"), a "YYYY-MM" or "YYYY-Qn" code, and a month of the year (1 to 12 as a number or "01" text) in a column whose name says month.
  - **Fixed:** a category with no value is drawn under "null" when bars are sorted by x, as it is when sorted by size, rather than as a bar with no name.
- a4b806f: `NavBar` folds its sections into the menu whenever they do not fit beside the brand and the actions, not only under 48rem, so a site with many sections never has them overlap. Before it folds it marks itself `data-compact`, so a host can shrink what it put in `actions` to icons first.
- 983bc95: Present a deck from the keyboard, and see its speaker notes.
  
  - **`DeckView` takes `presenting`**: the deck takes focus when drawn and its keys work wherever focus is, with no click first. Right, Down, Space and Page Down go forward (a slide's build first), Left, Up, Shift+Space and Page Up go back, Home and End as before. Keys are still left alone while a person types, and Space is left to a button it would press.
  - **Speaker notes**: while presenting, a Notes button and the N key show the slide's `notes` as plain text under the slide. They start closed, so a shared screen shows them only when the presenter asks; a slide with none says so.
  - **Presenter view**: `DeckView` takes `presenter` (the notes always open at half the height, with what comes next and the time since it began) and `step` with `onStep`, so a host can hold two views of a deck on the same step. In the document page a Presenter view button turns it on, and every window presenting the same deck stays on the same slide and step: through the host's records (`present/main`) in a Claude artifact, where a page cannot open a window, and between a browser's own windows otherwise. The room's window shows the slide alone.
  - **Escape**: `DeckView` calls `onExit`. In the document page (`surfaces-document.js`) Escape leaves Present, or Read for a report, and returns to the editor whether or not the whole screen was on, with focus back on the button that began it.
- 8031be5: Text that code scanning flagged as slow to read or not fully escaped is now read in one pass and escaped whole.
  
  - **Long input no longer slows a parser.** Trimming a statement (`trimStatement`), an address's or a location's trailing slashes, a Teradata type's brackets, a dictionary-encoded Arrow type, a DataFusion error's code, a table name made from a file name and a pill id are read once from one end, where a pattern went back over a long run of one character. What each returns is unchanged.
  - **A backslash is escaped wherever a bar or a dollar sign was.** A Markdown table cell in a context pack and in a component's reference page, and a dataset name matched in a pipeline's query.
  - **`toElements` writes a component's name into HTML only when it is letters and digits**, and an id inside a comment cannot end the comment. A component with any other name is left out with a comment saying so.
- abc529e: A table no longer hides its last row or two under its bottom edge. When a numeric `height` would cut off no more than three rows, the table grows to show them; with more cut off it keeps to `height` and scrolls as before.
- a6b24ee: A table in a chat reply, or any Markdown in a narrow place, now keeps its words whole and scrolls sideways when it is wider than the room. Before, the cells broke words between any two letters, so a five-column table in a chat panel shrank to a column of single letters.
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
- Updated dependencies [1c4d792]
- Updated dependencies [4e972bc]
- Updated dependencies [67989cb]
- Updated dependencies [8830018]
- Updated dependencies [8031be5]
  - @surfaces-ui/tokens@0.14.0
  - @surfaces-ui/data@0.14.0
  - @surfaces-ui/icons@0.14.0
  - @surfaces-ui/trace@0.14.0
  - @surfaces-ui/proto@0.14.0

## 0.13.0

### Minor Changes

- c1b5e7d: `Workspace` can show a column's panels one at a time. A layout's `oneAtATime` puts the open panel of each column alone at full height, and the rail brings another forward in its place. It is the host's choice: the rail has no switch for it, and `showOneAtATime` turns it on or off in a layout a host holds. The deck and report editors now show their panels one at a time.

### Patch Changes

- d89808b: The deck editor has a toolbar above the slide (Previous, Next, Undo, Redo and the host's controls), and its slides are listed down the left as thumbnails: each slide drawn whole and scaled to the list. What every slide carries is a panel of its own. `DeckView` takes `bar` (`"bottom"`, `"top"` or `"none"`) to say where its controls go. The canvas grid is fainter.
- 810216a: A document's data is easier to change. The Data panel has a grid of a table's own rows to type in (cells, column names, rows and columns added and removed), cells copied from a spreadsheet paste in from the cell in hand, pasted into a column's name they bring their headings, and "New table" starts an empty one (`cellFromText`, `setRowCell`, `addRow`, `removeRow`, `addColumn`, `removeColumn`, `renameColumn`, `pasteCells`). The deck's chat is shown the tables and may add, replace or remove one (`DeckChat` takes `data` and `onData`; `deckEditPrompt` takes `data`, `deckEditRequest` the tables, and `parseDeckEdits` answers with `data` too). `mountDocument` takes `sources`, so a table can be read, and read again, from a database through the viewer's connector (`connectorQuery`). A page lists the connectors it was granted and offers each without being named them, and where none is granted the Data panel says how to have one connected (`noSource` on `DataPanel`, `DeckEditor` and `ReportEditor`). `connectorQuery` reads any connector that answers with data: one with no tool that takes SQL has the host's model choose a granted tool for the request, and an answer in an unknown form is read from the longest list of records in it or from where the model says the rows are (`findRecords`, `rowsAt`), the values always the connector's own.
- @surfaces-ui/data@0.13.0
  - @surfaces-ui/icons@0.13.0
  - @surfaces-ui/proto@0.13.0
  - @surfaces-ui/tokens@0.13.0
  - @surfaces-ui/trace@0.13.0

## 0.12.0

### Minor Changes

- 721a273: A theme's charts can lead with its own accent (`chartColorsFrom` in tokens; the page script uses it for a theme given with no `charts`), and the catalog's `Chart` takes `splitSlots`, so a value of `splitBy` keeps one of the theme's series colours in every chart.
  
  A figure without its card, and chart colours that follow a theme's accent. `Metric` and the catalog's `Stat` take `plain`, which draws the label and the number alone for a page that lays its own figures out; `--sf-figure-size` sizes the number. `chartColorsNear(accent)` gives the tested series order that leads with an accent's hue, and the page script uses it for a theme passed with no `charts`.
  
  A table without its box, and a figure in a page's own face. `DataGrid` takes `plain` (a catalog prop too): rules alone, with no outer edge, no filled header or footer, no striped rows and no query time, for a page that sets its own tables out. `--sf-figure-font` and `--sf-figure-weight` set the face and weight of a `Metric`'s or `Stat`'s number, beside `--sf-figure-size`.
  
  A look in the theme. A theme takes `display`, a named face for headings and headline figures (`didone`, `grotesque`, `condensed`, `old-style`, `mono`, or `body` for the theme's own font), and `chrome`: `panes` gives each figure, card and table its box, `rules` draws them with lines alone. Both are in a theme request, so a page's `theme`, a surface's `surfaces_theme` and `ThemeSwitch` take them, and `ThemePicker` offers them.
  
  Quieter charts, a data face and outlined chrome. `chartColorsFrom(theme, tone)` takes a tone for the colours beside the accent: `muted` (the tested hues at six tenths of their strength) or `ink` (greys of the text first); each set is checked as the full one is and holds about four colours. A theme request takes it as `chartTone`, and the page script on a theme with no `charts`. A theme takes `dataFace: "display"`, which sets a figure's label, a table's headings and cells and a chart's axis and legend text in the display face (`--sf-font-data`), and `chrome: "outlines"`, a hairline box with square corners and no fill round each figure, card and table.
  
  Five looks as built-in themes: `Broadsheet`, `Swiss`, `Zine`, `Atlas` and `Logbook` (`lookPresets`; `builtInThemes` is the presets and the looks). Each is chosen by name wherever a preset is: `presetByName`, a theme request's `preset`, `ThemeSwitch`, the page script's `theme`, and `ThemePicker`, which also gains controls for the data face and the chart tone. `docs/looks.md` explains what a look is and how to write one.
  
  `Masthead` and `SectionHead`: a page's furniture as components, in the layout of a look (`plain`, `broadsheet`, `swiss`, `zine`, `atlas`, `logbook`), following the theme's look when no `layout` is given. Both are in the basics catalog, so an agent's surface, a page document and a plain page (`<sf-masthead>`, `<sf-section-head>`) can have them.
  
  `toElements` (`@surfaces-ui/document`) writes components as the tags `defineElements` draws; each component's generated docs page ends with its tag, and `docs/html-elements.md` is the guide to custom pages in plain HTML.

### Patch Changes

- Updated dependencies [721a273]
  - @surfaces-ui/tokens@0.12.0
  - @surfaces-ui/icons@0.12.0
  - @surfaces-ui/data@0.12.0
  - @surfaces-ui/proto@0.12.0
  - @surfaces-ui/trace@0.12.0

## 0.11.2

### Patch Changes

- @surfaces-ui/data@0.11.2
  - @surfaces-ui/icons@0.11.2
  - @surfaces-ui/proto@0.11.2
  - @surfaces-ui/tokens@0.11.2
  - @surfaces-ui/trace@0.11.2

## 0.11.1

### Patch Changes

- 040f0d2: The help chat (`MiniChat`) can be seen and tried in the Components area, not only on the Chat page.
  
  - **A help chat part on `Chat` and `AnalyticsChat`.** Their component pages switch the help chat (`replyActions.help`) on and off apart from the rest of the reply toolbar. Turned on, each finished reply has a help button that opens `MiniChat`; the JSX shown includes `replyActions={{ help }}` only then. The help agent on these pages is a script, not a model.
  - **`MiniChat` has a page of its own.** A host can place it from a help button of its own, about one reply (`about`, a `ReplyContext`) or about nothing in particular. Its props and callbacks are described in `docs/components/MiniChat.md`, and `miniChatDoc` is exported with the chat's other app components.
  - **App component parts can name one entry of a prop.** `describeAppComponent` accepts a part such as `replyActions.help`, and `appComponentCode` writes it into that prop. A component with no attributes is written `<Name />`, without a stray space.
- @surfaces-ui/data@0.11.1
  - @surfaces-ui/icons@0.11.1
  - @surfaces-ui/proto@0.11.1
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
  - @surfaces-ui/tokens@0.11.0
  - @surfaces-ui/icons@0.11.0
  - @surfaces-ui/data@0.11.0
  - @surfaces-ui/proto@0.11.0
  - @surfaces-ui/trace@0.11.0

## 0.10.0

### Minor Changes

- 757b31b: Alerts on a number. A rule is one summarised number from a read-only query held against a limit: above it, below it, or outside a range. `alerts.proto` is the contract (`AlertService`), `Alerts` the interface a team implements, `checkAlert(rule, dataSource)` the plain function a backend calls from its own scheduler, and `memoryAlerts` the reference for tests and demos. `AlertList` shows each alert's state, last value, since when and how its last checks went, with check now, mute, "Tell me" and delete; `AlertEditor` writes or changes one and can try it before saving. Both are catalog components, so an agent can propose an alert for a person to save. The library schedules nothing and sends nothing: your backend runs the checks and tells the subscribers.
- 757b31b: New components: `Breadcrumbs` (with a menu to switch to a sibling level), `Accordion`, `Avatar` and `AvatarGroup`; `DataProfile` (every column's fill, distinct values, range and distribution), `BoxPlot`, `CorrelationMatrix`, `TableCompare` (what changed between two sets of rows) and `DataFreshness`; `QueryHistory` and `QueryParameters` (`findParameters`, `bindParameters`).
  
  `DataGrid` pins columns (`columns.pinned`, and "Pin column" in the header menu), marks cells or rows by rule (`rules`) and draws bars behind numbers (`bars`), and opens a cell's whole value or a row to read (double click, Space, or the cell menu; `detail={false}` turns it off). `Chart` draws reference lines (`references`) and `Metric` compares its number with another set of rows (`compare`). The catalog's `DataGrid`, `QueryResult`, `Chart` and `Metric` take the same props.
- 757b31b: What a conversation made, where its data belongs, and a bar along its top:
  
  - **Artifacts.** `threadArtifacts(thread)` lists what a conversation has made, each a pointer into the thread: every component an agent drew and every query a step ran, with the question that led to it and who answered. `ArtifactList` shows them newest first, filtered by kind and searched; a row opens in place on the component itself (drawn from the thread's own surface) or the SQL, and "Show in conversation" brings its reply into view. `AnalyticsChat` takes `artifacts` (true, or `{ actions }` for what the host offers for one, such as saving it) and puts an Artifacts panel on the rail. An action may answer with what it did (words, or a link), said under the row; one that throws shows its message as a problem. `artifactPage(artifact, surface)` turns a drawn component into a page a library can keep.
  - **A header.** `ChatHeader` is a bar along the top of a conversation: its name (and Rename, once it is saved), how many artifacts it has, a History menu of the recent few ending in "View all…", and New. `AnalyticsChat` shows it when there are `sessions` or `artifacts`; `header={false}` leaves it out.
  - **Domains in Data.** `DataPanel` (and `AnalyticsChat`'s `browse`) takes `domains` (`DataDomain`: a named subject area over tables, with a sentence about it) and shows a Domains tab first: attach a whole domain, or open it and attach one table. `domainsFromKeys(sourceId, tables)` reads domains from a schema's foreign keys for a source nobody has described yet; `domainRefs` turns one into the references a message carries.
  
  Each message in a `MessageList` now carries `data-message-id`, and a reply can take focus, so a host can bring one into view.
- 757b31b: Editing code:
  
  - `CodeEditor`: one editor for SQL, Python, Go, JavaScript, TypeScript, JSX, TSX, HTML, CSS, JSON, Markdown and YAML, each loaded only when used, with completion, folding, bracket matching, search and replace (Cmd/Ctrl+F), run on Cmd/Ctrl+Enter, format on Shift+Alt+F, and `problems` marked where they are. JSON is checked as it is typed. `codeLanguageOf` tells the language from a file's name.
  - `SqlEditor` is the same editor: it gains search and replace, folding, format on Shift+Alt+F (`formatSql`, through sql-formatter; Teradata is laid out as standard SQL), `problems` beside `error`, and Teradata's and DuckDB's own words for highlighting and completion (`QUALIFY`, `ZEROIFNULL`, `READ_PARQUET`, `SUMMARIZE` and the rest). A schema's columns may carry a `type` and a `description`, shown in the completion list; `useSqlSchema(sourceId, { details: true })` reads them from the source.
  - `formatSql(code, dialect)` and `formatJson(code)` for formatting outside an editor.
  
  A label or link drawn as a button (`.sf-button` on anything but a `button`) now centres its words, as a button does; a file picker's label had them at the top.
- 757b31b: Add `CohortGrid`, how groups that began at different times hold up over the periods after (retention by signup month), and `MetricTree`, a headline number broken into the numbers that drive it, each saying how far it moved. `Chart` takes `band`, the range its first measure was expected to stay in, read from two columns of its query: a strip behind the measure, a ring round each point outside it, and those points named beneath the chart. All three are in the analytics catalog, so an agent can draw them.
  
  `DataFreshness`'s card now has the theme's rounded corners; it named a radius that does not exist and was drawn square.
- 757b31b: Column-level lineage. `lineage.proto` is the contract (`LineageService.GetColumnLineage`): tables and the edges between their columns, each saying how one is made from the other (copied, computed, summarised, or only choosing the rows) and the expression where the backend has it. `Lineage` is the interface a team implements; `traceColumns` and `sliceColumnLineage` are the walk as plain functions, and `memoryLineage` the reference for tests and demos. `ColumnLineage` draws tables as cards of their columns with a line from each column to every column made from it; choosing a column lights what it is made from and what it feeds, says so in a sentence and lists the links in a table. `ColumnLineageView` reads the same from the backend. Both are catalog components. The library works no lineage out and parses no SQL: your backend answers from what it already knows.
  
  A diagram that cannot shrink enough to fit its box (`usePanZoom` with a `min`) now starts at its start, where it was centred with both ends cut off.
- 757b31b: Add `QualityScorecard`, data quality over time: every check of every dataset with how it stands now, how long it has stood that way and how it went in each of the last runs, failing checks first, with what began failing and what recovered in the latest run. `PipelineQuality` reads the same from a `Pipelines` backend's own runs (`getPipeline` and `listRuns`; no new call for a backend to implement), and `qualityOf(pipeline, runs)` gives the scorecard's data from them. Both are in the analytics catalog.
- 10cd223: Dates and times in forms are chosen on the library's own controls, and every code view is highlighted.
  
  - **Dates and times.** `Form`, `RecordForm` and `DateTimeInput` no longer draw the browser's date box. A date is a `DateField`; a date and time is a `DateField`, the new `TimeField` and the zone the two are read in (yours, UTC or any other), kept as one moment in UTC and written beneath in UTC. Changing the zone shows the same moment on another clock and never changes the value. `TimeField` reads a time typed on either clock (`14:30`, `2:30 pm`) and offers the hours and minutes as buttons on a 12-hour or 24-hour clock. `Calendar` has a list for the month and one for the year. `DateField` takes `id`, `labelledBy`, `name`, `required` and `disabled`. New helpers: `parseTime`, `formatTime`, `hourCycleOf`, `zonedMoment`, `zonedParts`, `zoneOffset`, `zoneText`, `localZone`, `zoneList`.
  - **Buttons beside a box.** The calendar's button is a bordered button the same height as its box, and an icon-only `Popover` button centres its icon.
  - **`ContextBuilder`** draws what the agent receives: Markdown as headings and tables, JSON highlighted. Copy still gives the text as written.
  - **`Markdown`** no longer reads an underscore inside a word as emphasis, so `orders.customer_id` keeps its underscores.
  - **Code views.** `AlertEditor`'s query, a lineage link's expression and a chat tool step's JSON or SQL are highlighted, and an approval's JSON details are edited in the JSON code editor. `guessLanguage` says whether text nobody named a language for is JSON or SQL.
- 757b31b: Agent help in `CodeEditor` and `SqlEditor`: pass `assist` (an `EditorAssist`) for suggestions shown greyed after a pause in typing (Tab takes one), a Fix on each marked problem as one undoable change, and Explain, each saying who answered. `agentEditorAssist(backend)` in `@surfaces-ui/chat` makes one from any `AgentBackend`.
- 757b31b: An agent that only answers in words can be made with `draws: false`: the model is not offered `render_surface`, so a question to it is sent alone. Give the editors' help one of these. A reply that reached the model's limit on length now ends in a `CUT_OFF` error that says so, also when it was plain text or when the model used all of its room before its first word; before, it ended as if complete. When an agent says that a query cannot be written or fixed, `CodeEditor` and `SqlEditor` show its words as its answer, with who gave it, instead of as a failure: `write` and `fix` of an `EditorAssist` may leave out `code` (`AssistChange`).
- 757b31b: `CodeEditor` and `SqlEditor` can be dragged taller or shorter by a handle on the bottom edge (arrow keys too; Enter gives the height back to the text). `resizable={false}` turns it off.
- 757b31b: `SqlEditor` completes each dialect's everyday functions with their arguments. An `EditorAssist` may `write`: a box under the editor takes a description and the answer replaces the text as one undoable change (`agentEditorAssist` asks the agent with the tables it may use). The editors' resize grip is always shown. `QueryResult` says how long the table's answer took and reports it with the row count through `onLoaded`.
- 757b31b: A JSON editor that knows a catalog: `CodeEditor` takes `schema` for JSON, offers the keys and values that fit with their descriptions, shows a key's description on hover, and marks what does not fit with the name probably meant. `catalogEditorSchema(catalog, "page" | "components" | "component")` gives the schema for a catalog's components and pages; `jsonSchemaProblems` checks a text outside an editor. A host's `problems` are no longer cleared when JSON's own checks run.
- 757b31b: A toolbar under each finished chat reply, and a help chat about that reply. `replyActions` on `Chat`, `AnalyticsChat` and `MessageList` draws thumbs up and down, read aloud with stop, copy, a feedback form and a help button, each only when the host supports it. Help opens `MiniChat`: a small single-thread chat answered by a separate agent that only explains, told about the reply it was opened from. It never changes the main conversation; a new `handoff` agent event lets the help agent suggest a message for the main chat, which "Continue in chat" puts in the composer unsent. Ratings and help chats are kept in the thread (`ChatMessage.rating`, `ChatThread.asides`). New icons `dislike` and `read-aloud`; `placePanel` is exported from components; `ComposerHandle` gains `draft(text)`.
- 757b31b: `SideNav` collapses to a strip of icons instead of a menu button. A mouse over the strip, or the keyboard in it, opens it over the page, which does not move; it folds again when the pointer leaves, on Escape, or on a press elsewhere. "Keep open" and "Collapse" at its foot replace the pin at its top, and under 40rem that button opens and closes it. Items take `count` and `countOf`, one with no `icon` shows its first letter, and `footerItems` and `mark` are new; the catalog's `SideNav` takes `icon`, `count`, `countOf` and `footerItems` too. Existing props work as before.
  
  What changes for an app that already uses it: not pinned, it takes 3.5rem beside the page where it took a button's width; it no longer opens as a modal dialog with a dimmed page, a close button and held focus; `header` and `footer` are hidden while it is folded, and a `header` gets a mark before it. `drawerBox`, `stageBox`, `SIDENAV_LEAST` and `NavBox` are removed, since nothing is placed over the window any more, and the buttons named "Show … navigation", "Close … navigation" and "Fold away" are gone.
- 757b31b: Add `SmallMultiples` (one measure as a small chart for each value of a column, on a shared scale), `GeoMap` (a measure by place over GeoJSON shapes the host brings, with a table of the same values), `DateRangePicker` with `dateRangeFilters` (relative presets that stay relative, or fixed days), `ExportButton` (a query's whole result as CSV, streamed from the backend) and `TreeTable` (rows that hold other rows as a tree grid, with children fetched on open).
- 757b31b: Add `Calendar` and `DateField`, a month of days drawn with the theme, and use them in place of the browser's date box: `DateRangePicker` now offers fixed days as "Custom", pressed on the calendar or typed, and `FilterBar`'s date value is a `DateField`. `TreeTable` scrolls past `height` and draws only the rows in view (`height`, `rowHeight`). `GeoMap` takes shapes that are already drawn flat (`projected`) and a `map` a host offers by name through `MapShapesProvider`. `SmallMultiples` draws `scatter` as well as `line`, `bar` and `area`. All five send `onContext` notes, and `SmallMultiples`, `GeoMap`, `DateRangePicker`, `ExportButton` and `TreeTable` are in the analytics catalog, so an agent can draw them.
  
  A `DateRangePicker` no longer has the two date boxes it had: code that looked for them by their type finds text fields labelled From and To under "Custom".

### Patch Changes

- 757b31b: A date and time field in a `Form` (and the catalog's `DateTimeInput` with `mode: "datetime"`) keeps the time a person chose on screen. Away from UTC it jumped by the reader's offset as soon as it was chosen (2:30 in the afternoon in Los Angeles read back as 10:30 at night) and moved again with each further change, because the stored UTC moment was shown as if it were local time. The value stored is unchanged: the same moment, in UTC.
- 757b31b: Undoing a format, or any text a host sets in `CodeEditor` or `SqlEditor`, no longer takes back what was typed just before it. The editors' resize handle says its height to assistive technology before anyone has changed it.
- 757b31b: The plain page script no longer carries `AlertList`, `AlertEditor` and `ColumnLineageView`. They read from a backend of their own, which `mountPage` and `mountApp` cannot be given, so in a plain page they only said one was missing. A page that names one now gets a notice saying the script does not carry it and where it is drawn. `surfaces-page.js` is 6 KB smaller gzipped (448 KB to 441 KB), and `surfaces-connected.js` the same (484 KB to 478 KB). `ColumnLineage`, which is handed its tables and links, is still drawn, and all four work as before in a React app.
  
  In `@surfaces-ui/components` the lineage components that read from a backend are in a file of their own; every export is where it was.
- 757b31b: `DataSearch` given a `height` scrolls its results when there are more than fit, each at its full height: before, every hit was squeezed to share the height and its name and details were cut through.
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
  - @surfaces-ui/proto@0.10.0
  - @surfaces-ui/data@0.10.0
  - @surfaces-ui/icons@0.10.0
  - @surfaces-ui/trace@0.10.0
  - @surfaces-ui/tokens@0.10.0

## 0.9.0

### Minor Changes

- d74204c: Three things for a host that draws a prototype or a product as an app (`AppView`):
  
  - A `SideNav` item's `href` may be a route of the app (`/orders`), as a `Link`'s `url` may. Inside an app it opens in place; `validateApp` reports one that goes to no route. A catalog says where its own components hold an address with `links` on a component's definition. `SideNav`'s `onSelect` is now also given the click.
  - `navigate` may carry values the app keeps in the address: a name in `values` that is not in the route's brackets and is declared in `state` with `keep: "url"` is set as the app goes there (`{ "to": "/orders", "values": { "region": { "@path": "/@event/value" } } }` opens `/orders?region=South`). This is how a chart's bar opens another page filtered to it. `validateApp` refuses any other extra name, and says why.
  - `AppView` takes `pageClassName({ route, page })`: a class for the page on show, put on its surface's box inside the page's theme.
- ce3071d: Everyday controls for apps that are not only data screens: `Button`, `Dialog`, `TextField`, `Select`, `Checkbox`, `Switch`, `MenuButton` (with `MenuOption` and `MenuGroup`), `Notice`, `Tooltip`, `ChoiceCards`, `ChipGroup`, `PermissionPrompt`, `ToastProvider` with `useToast`, and `DiffView` (with `diffLines` and `parseUnifiedDiff`). `Popover` takes `icon`, `iconOnly` and `quiet`; a `SideNav` item takes an `icon`. A `Chart` given `chosen` outlines its chosen bars and names them beneath, and a catalog `Chart` with `select` does so by itself.

### Patch Changes

- ec6f194: A confirmation first drawn open stays open in React's StrictMode. In development `ConfirmDialog` and every `useConfirm` question closed as soon as they opened, answered as Cancel.
- 5deca7b: `styles.css` and `styles.layer.css` are published minified: about 193 KB in place of 259 KB, and about 28 KB gzipped in place of 45 KB. The rules are the same; pages that load the stylesheet without a bundler get the saving. Safari also gets the `-webkit-` prefixes it needs for `user-select` and `mask-image`.
- a10d225: A segmented control's thumb slides to the chosen option without overshooting it. On the spring curve it ran past the label on the way (a fifth of a segment when moving two along, further for longer moves, and past the end of the bar for the last option); the wobble is now only the squish where it lands.
- c673757: A chart over time marks its axis no finer than its buckets: monthly points no longer have day ticks between them, and a single bucket no longer reads as hours.
- Updated dependencies [cb4b02e]
  - @surfaces-ui/data@0.9.0
  - @surfaces-ui/trace@0.9.0
  - @surfaces-ui/icons@0.9.0
  - @surfaces-ui/proto@0.9.0
  - @surfaces-ui/tokens@0.9.0

## 0.8.0

### Minor Changes

- 071e6f0: An agent writing an app is now told what each operation argument takes: the choices of a choice, a whole number, bounds and lengths, so it offers a status as a pick list rather than a text box. After a bulk run, the receipt lists the rows left alone by reason with at most ten keys each, says "Nothing changed" when no row changed (a new `none` outcome on `ActionReceipt`), and goes away without running `then` when the person moves to another page.
  
  Two fixes found by drawing apps with shadcn/ui: an operation argument bound to a value the page does not hold is left out of the request, so the server says it is required instead of the page saying the operation could not be reached; and a `number` value in app state takes what a person types into a text box ("1042"), where every keystroke used to be dropped.
- 4dbc4fa: A button in an app document can change data. `run` is a new action function: it names an operation the server defines and gives it arguments, with `matching` (every row a data component's query matches) and `then` (a `navigate` or `setValue` once it is done). An app lists the operations it runs in `operations`, and `validateApp(app, catalog, options)` checks every `run`, against the server's definitions when given them (`appOperationChecks` in `@surfaces-ui/spec`). `AppView` takes `operations` (any `Operations`: `memoryOperations`, a client over `fetch` to your own route, the Connect client) and does the rest: one press is one request, the button says it is working, a value the server refuses is said beside its field, an operation that needs approval asks in a dialog after the digest of what it shows has been recomputed (with a word to type when it cannot be undone), a partial run shows what was left alone, data components on the sources the operation `refreshes` read again, and how it went is at `/@run/<component id>`. `operationRunner` does the same for a surface outside an app, and `mountApp` takes `operations` and `operationDefinitions`. `appAgentPrompt(catalog, { operations })` lists the operations an agent may use. `ConfirmDialog` takes `typedWord` and `reason`, and `useConfirm` gives `ask`. `SurfaceView`'s `onAction` is given a second argument for an action with something to run later. `CONFIRM_WORD` and `needsTypedConfirmation` moved to `@surfaces-ui/data`; `@surfaces-ui/agent` still exports them.
- c238a23: `PromptReveal` now plays once by default and stops on the answer, with a Replay button in place of Pause. Pass `loop` (or `loop: true` in the site catalog) to keep the old behaviour: it starts again after a pause and has a Pause button.
- 1343077: A page about one record, and a form that saves it. A `PageDocument` takes `record` (`{ sourceId, sql, key: { column, value } }`): one read-only query, read once for every component on the page and laid at `/@record/page`. The row is never in the page's data, so `onDataChange` and an agent's turn never hold it. `RecordForm` (`@surfaces-ui/components`, and a catalog component) shows one record and saves it by running an operation the server defines: its fields are that operation's arguments, the draft holds only what changed, a value the server refuses is said beside its field and several are listed above the fields, a save over someone else's change is refused with what was typed kept, and with no `recordKey` it creates a record and can move to its page. `AppView` asks before leaving changes that are not saved (`leave` for a dialog of your own), reads a page's record through `readRecord` (`recordReader(dataSource)`), and takes `operationDefinitions` so a server render has the form's fields.
  
  `appCatalog` and `appRenderers` (`@surfaces-ui/spec`) are the basics and the record components with no charts, for apps about records; `analyticsCatalog` lists the record components too, and `siteComponents` is the site's own set for `extendCatalog(appCatalog, …)`. `validatePage` checks a `record`'s shape and every binding to `/@record`; `validateApp` holds a form's `save` to what a `run` is (a catalog names such props with `runs`); `validateAppData` checks a record's key and the columns a page binds to. For a host with its own components, `@surfaces-ui/runtime` has `useRecord`, `useRecordSlot`, `useUnsavedChanges`, `useOperationDefinition`, `records` on `SurfaceView` and `getData` for a renderer.
  
  `surfaces-page.js` is 9 KB larger gzipped (408 KB), and its budget is now 410 KB.

### Patch Changes

- 78729a3: Apps as documents. `AppDocument` holds a whole app: pages on routes ("/orders/[id]"), values every page shares at `/app` (kept in the address or the tab's storage when declared so), and navigation. `parseApp` and `validateApp` check it, including every `navigate`, link and binding against the routes and declared values. `AppView` (`@surfaces-ui/spec/react`) runs one under any router, and `mountApp` (`@surfaces-ui/page`) runs one from a plain HTML page with hash routing. A `DataGrid` with `rowKey` and an `action` opens a row (its key at `/@event/key`), a filter value may be a binding such as `/@route/id`, `navigate` fills a route's brackets from its values, and a `Link` to a path opens in place inside an app. Route parsing moved from `@surfaces-ui/next` to `@surfaces-ui/spec`; `next` exports the same names.
- Updated dependencies [1caf80d]
- Updated dependencies [7e1d7c6]
- Updated dependencies [4dbc4fa]
- Updated dependencies [f37363d]
  - @surfaces-ui/data@0.8.0
  - @surfaces-ui/tokens@0.8.0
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
- 7945dd4: Loading: `Loading` (what is being waited for, with a chart or a sketching card), `ChartLoader` (fifteen small charts that draw themselves), `DraftCard` and `WorkingLine`. Feedback: `ErrorPage`. Brand: `MovingMark` and `SurfacesMark`, in an entry of their own, `@surfaces-ui/components/brand`, so a product shows the mark only when it asks to. The chat shows a `WorkingLine` while a reply is on its way. An app component's description can name the `group` it is listed under.
- 2b0b12f: `Chart` draws four more types beside the basic ones (bar, line, area, scatter, pie), each from one measure and the same query: `heatmap` (x across, `splitBy` down, the measure as colour on the theme's sequential ramp), `funnel` (x as stages), `treemap` (x as parts, grouped by `splitBy`) and `sankey` (flows from x to `splitBy`). The catalog lists them after the basic types and tells an agent to prefer a basic chart, `chartAdvice` says when one is the wrong choice, and `BASIC_CHART_TYPES` and `OTHER_CHART_TYPES` name them. The catalog's `Chart` also takes `horizontal`, which turns bars on their side. The MCP server's `show_chart` takes the same types and uses the catalog's description.

### Patch Changes

- 7945dd4: Chat: while a reply is on its way the conversation says in words what the agent is doing (the step under way, writing, drawing) instead of "Working…", and keeps saying it once the reply has begun. A host says it itself with `ChatMessage.progress`; `workingWords` is what is said otherwise. `UsageGauge` takes `empty`, the words shown while the context is not known. Its spacing lines up with the composer.
- d3cfb17: `SchemaExplorer` keeps tables of the same name in different databases apart. Rows that shared a name were drawn on top of one another once one was opened, and opening one opened them all with the first one's columns. Each table is now known by its catalog, schema and name; the schema is shown before the name when the list holds more than one, and `SchemaRef` carries `catalog` and `schema` when the source gives them.
- 63577cc: `SegmentedControl`: a label wider than its segment (a long one in a narrow panel) now wraps at its spaces inside the segment, and the bar and its sliding thumb grow taller with it, instead of the text running past the thumb's edge. With room, nothing changes.
- Updated dependencies [6038fdd]
  - @surfaces-ui/icons@0.7.0
  - @surfaces-ui/tokens@0.7.0
  - @surfaces-ui/trace@0.7.0
  - @surfaces-ui/data@0.7.0
  - @surfaces-ui/proto@0.7.0

## 0.6.0

### Patch Changes

- e9b8211: `Chart`: a category label a little wider than its bar no longer goes missing. Labels on a category x axis now wrap onto a second line at their spaces, to the width of their band, so "3 products" shows between "2 products" and "4 products" in a narrow card. A word is never cut in the middle; where a single word is wider than the band the axis hides the label, as before.
- 6a59d3b: `Workspace`: a rail button's icon is centred in its button whichever way the rail runs; in a narrow workspace, where the rail runs across the top, it sat against the left edge. The dev tools' chips and its Live button take the theme's corner radius, like the buttons beside them, where they were full pills that ignored it.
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

- 0f25721: A database can be reached through its own MCP server. A source with `engine: "mcp"` names the server (a command to start, or an address) and the database behind it (`dialect`: `postgres`, `mysql`, `duckdb` or `teradata`); every sort, filter, page and total is then SQL sent through that server's query tool, so the components and the MCP app work over data another MCP server holds, and its rows never pass through a model. MySQL and MariaDB are a new SQL dialect (`SqlDialect.MYSQL`): names in backticks, no `NULLS LAST`, months without `DATE_TRUNC`, and no median or percentile. SQL Server, Snowflake, BigQuery, Databricks and Oracle are dialects too, checked to parse and not yet run on a real system or reached by an engine. Run live against Postgres 16 (the reference Postgres MCP server), MariaDB 10.11 (a MySQL MCP server) and DuckDB (the MotherDuck server); the Teradata MCP server's tool list was read from the real server, and its answers are tested against a stand-in.
  
  The MCP server can take its one data source from the environment when there is no config file (`SURFACES_SOURCE_DIALECT`, `SURFACES_SOURCE_SERVER`, `SURFACES_SOURCE_SECRET`), for a plugin whose settings fill them in, and looks for a config in `.surfaces` in the home directory after the working directory, and every read-only tool now says that it is not destructive as well as that it only reads.
- 8ef3d89: `SideNav`: a folded navigation drawn inside a `.sf-container` opens its drawer over that region again. Where the region, or something around it, is the containing block of the fixed drawer (layout containment, a transform, a filter; in some browsers a container query alone), the region's place in the window was being added twice: the drawer sat below and to the right of a region that did not start at the window's top left. The drawer is now placed from whatever its stage is really placed against (`stageBox`), the window or its holder, and still takes the whole window when too little of the region shows.
  
  `ChatComposer`: `data-rich` is set when `attachFiles` is given. It was handed the callback itself, which React refused with a warning on every render, leaving the attribute off.
- Updated dependencies [0f25721]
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
- 0507c47: Workspace panels stacked in a narrow space (a phone) are as tall as their content, so the page alone scrolls; a panel no longer scrolls inside the page and catches the swipe. A panel that fills (`fill`, a conversation) keeps its screenful. Grid and Row column-width handles are hidden once the children stack, where they stood past the right edge and made the page scroll sideways.
- @surfaces-ui/data@0.4.0
  - @surfaces-ui/proto@0.4.0
  - @surfaces-ui/tokens@0.4.0
  - @surfaces-ui/trace@0.4.0

## 0.3.0

### Minor Changes

- f5a2c37: `chartAdvice` flags three more shapes, so a Chart says so with no model: bars over more than 24 time points or numbers in order (`bars-over-time`: a line reads the trend; a histogram's bins are left alone), a pie over ordered values (`pie-in-order`), and a legend asked for one series (`one-series-legend`). `ChartShape` gains `binned` and `legend`, and `drawnShape` takes `legend` and `histogram`.
- 1999320: A host can add its own named themes beside the built-in presets: `ThemeProvider` takes `themes`, and a page's `theme`, an agent surface's `surfaces_theme` and `ThemePicker` choose them by name. `applyThemeRequest`, `editPage` and `presetByName` take the same list as an option. A built-in name always means the built-in preset.

### Patch Changes

- 5f620c2: A view filtered on a column its own rows lack now draws without that filter and says so, instead of failing. A page-wide `FilterBar` by region over a total with no region column used to stop the total drawing ("could not be loaded"). When the engine reports an unknown column, the engine service reads the base query's columns (`columnsQuery`, no rows), drops the filters on missing columns (`withoutMissingFilters`, names compared without regard to case), runs the view again, and adds a `FILTER_COLUMN_MISSING` notice: "Not filtered by region: its rows have no region column." Any other unknown column still fails as before. `memoryDataSource` does the same. `Chart`, `Sparkline`, `BulletGraph`, `Metric`, `PivotTable`, `RowList` and `DataGrid` show the notice under the view in words (`DataNotes`, `role="note"`); `QueryResult` already lists notices with its SQL.
- 51de362: Every package's README links to the guides on surfaces-ui.com and says to install all Surfaces UI packages at the same version.
- 2d99b9f: Every SQL statement is highlighted, read-only or not. `QueryResult`'s SQL sent, `ModelDiagram`'s SQL for the model and `AskData`'s proposed SQL are `CodeBlock`s (with Copy) instead of plain text, and the two places a person edits SQL use `SqlEditor`: the query a semantic model is written as (`SemanticModelEditor`) and the SQL in an editable approval (`ApprovalCard`).
- 1c60f3a: Conversations on a phone. A `Workspace` panel can be marked `fill` for content that scrolls inside itself; stacked in a narrow container it is given about a screenful instead of its content's height, and `AnalyticsChat` marks its conversation so. The analytics conversation no longer draws its suggestions and composer over the thread when space is short, suggestions are one row that scrolls sideways in a narrow place, and the composer's Send is a touch target rather than 1.34 of one, so its tools stay on one row on a phone.
- e0d5679: A plain mouse wheel or two-finger scroll over a `Chart` with a zoom bar, or over a `NodeGraph`, now scrolls the page instead of zooming. Ctrl/⌘ + wheel or a pinch zooms, as it does on pan-zoom diagrams.
- Updated dependencies [5f620c2]
- Updated dependencies [1999320]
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
- 62a8fce: Components for the rows an app holds, so an admin or settings page needs no table of its own:
  
  - `DataTable`: a table of the host's rows with sortable headings (it asks; the host sorts), check boxes for rows and the page, each row's `ItemControls` and a right-click menu, and columns that give way as the table narrows. It sorts, filters and pages nothing itself.
  - `SelectionBar`: the count, the actions for the chosen rows (one that takes away last), Clear, and "Select all N that match" past the page.
  - `Pagination`: "51–100 of 126" with Previous and Next.
  - `ConfirmDialog` and `useConfirm()`: a modal dialog that asks before an action that is hard to undo; `await confirm({ ... })` is true or false.
  - `StatusBadge`: a short status in words with a tone's colour and shape.
  - `Combobox`: a text box with suggestions the host searches for (the ARIA 1.2 combobox).
  
  `ItemControls` has three more icons for a row's own actions: `power`, `sign-out` and `more`. New labels (`table.*`, `selection.*`, `pages.*`, `confirm.*`, `combobox.*`) can be replaced with `setLabels`.
- cc51d18: Arranging, Tab stops once on each component: at its controls, which select it. Its size handles join the order only while it is selected, as its gap and padding handles already did. `ResizeHandle` takes `tabbable` (default true) for this; viewing, with no controls, keeps every handle in order.
- 9b07da7: Layout props for the basic containers, so a page can be laid out like frames with auto layout while staying on the theme's spacing:
  
  - `gap` on Row, Column and Grid, and `padding` on Row, Column and Card: a step of the spacing scale, `"none" | 1 | 2 | 3 | 4 | 6 | 8` (`--sf-space-<step>`). Gap defaults to 4; padding to "none", and to 4 on a Card.
  - `wrap` on Row (default true): false keeps the children on one line, even in a narrow container.
  - `sizes` on Row: one per child, `"hug"`, `"fill"` or `{ fixed: px }` (24 to 1600). It wins over `widths` when both have one entry per child; with neither, the children share the width as before. Resizing a Row's children by hand gives them `widths` and takes `sizes` off.
  - A page that uses none of them is drawn exactly as before: the props add `data-gap`, `data-padding`, `data-wrap` and `data-sizes` only when they are set.
  - `spaceStep`, `spaceVar`, `spaceName`, `nextSpaceStep`, `rowSizes`, `spaceMessages`, `spaceProps` and `spaceDefault` read and set them.
  
  Arrange (`useArrange`): a drag shows a line in the gap where the component will land and outlines the container that takes it, in place of a shadow on the neighbour. Clicking a frame, or reaching its bar by keyboard, selects it (`selected`, `select`, and the `selected` and `onSelect` options for a host with its own selection); a selected Row, Column or Grid shows a handle in its gap and at its padding (a Card at its padding) that drags, or steps by arrow key, from one token to the next, labelled "16 px · space-4", and sends the change through `apply` like any other arrangement. The root is wrapped in `.sf-arrange-root` while arranging so it can be selected and outlined.
  
  Icons: `bell` and `person` for a workspace's rail (and the Workspace panel `icon` enum, which now also lists `people`); `more` and `bell` for ChatIcon, so `<MenuButton iconOnly icon="more" label="More for …">` is an overflow menu.
- 432f0fc: A model in `ChatProvider.models` can carry a `level` (`{ value, of, label }`). The Model menu draws it beside the model's name as bars rising left to right, filled up to `value` in the accent colour, with the level's word ("Everyday"). The word is what a screen reader reads; the bars are hidden from it. `ModelLevelBars` draws the same anywhere.
  
  A chat menu's popover now floats fixed to the window, placed beside its button and kept inside the window, so a panel that scrolls or clips does not cut it off; a menu of models is as wide as its longest line, so each model's name and level share one line.
- d118da4: `Popover`: a button that opens a small panel of controls beneath it, such as a view's width, zoom and data state behind one View button. A non-modal dialog opened by a disclosure button (`aria-expanded`, `aria-controls`): focus moves into the panel, Escape closes it and gives focus back to the button, a press or focus outside closes it. Placed below the button at its start or end edge and kept inside the window; controlled (`open`, `onOpenChange`) or not.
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
- f481687: `SegmentedControl`: a few equal choices as one bar with a sliding thumb (a radio group: one tab stop, arrow keys move the choice). `ReportBuilder` switches between Build and View with it; its Build and View are now radios named "Build" and "View", no longer buttons. A `.sf-segment` that is a `<button>` no longer shows the browser's own border and fill.
- c3481a2: Add the site catalog: `siteCatalog` (the basic components plus Hero, Section, FeatureGrid, DeviceFrame, PromptReveal, Showcase, NavBar, Footer, Media, Quote, Callout, PostCard and PostList), `siteRenderers`, `siteMarkup`, `siteLink` and `MediaPolicyProvider`, with the components themselves in `@surfaces-ui/components` and their `sf-site-*` styles. A Media loads only an address the page gives or an origin it allows. `catalogDocs` takes a `markup` name.

### Patch Changes

- 32556a0: Surfaces UI's own elements size with `box-sizing: border-box` (at no specificity), as the playground draws them, so a full-width part with padding (NavBar's menu items, filter chips, SideNav buttons) no longer runs past its row in an app without its own border-box reset.
- 2e1d220: A host can offer buttons under a reply and choices in the composer. A new `actions` part (`ChatActions`, drawn by `ActionsCard`) holds a row of buttons, or several alternatives one row each with buttons for the whole set after them; a press reaches `MessageList`'s new `onPartAction(partId, actionId, choiceId?)`, a disabled button stays reachable by keyboard with its reason read, and `outcome` replaces the buttons once handled. `ChatComposer` takes `context` (`ComposerContext`: chips for what a message is about that is not data, removable through `onClear`) and `toggles` (`ComposerToggle`: checkboxes for the next message). Nothing changes without them.
- 695a82a: DataTable: a ticked row is a faint neutral fill with an accent edge at its start (a highlight border under forced colours), and a neutral StatusBadge in it keeps its outline.
- a07ca52: `DeviceFrame`'s phone keeps its screen inside the bezel in Safari: the screen is placed by inset rather than `height: 100%`, which Safari resolved against the whole frame, padding included, so the screen ran over the rounded bottom corners. On the phone, content that scrolls up now fades out toward the island instead of being cut along a line.
- 6384252: A Form stretched taller than its fields keeps them together at the top, instead of spreading the fields, and each field's label and control, down its height. Grid takes `align` (`start`, `center`, `end`, `stretch`; default `stretch`) so each child can keep its own height in a row of mixed content.
- b4b5fb0: NavBar marks the page shown with its name in the text colour and a straight accent line under it (the full-screen menu fills the row, as it does the section), not an accent-tinted pill whose underline curved with the pill. SelectionBar takes a light accent tint, not the full one.
- Updated dependencies [caab7c1]
- Updated dependencies [7343db7]
  - @surfaces-ui/tokens@0.2.0
  - @surfaces-ui/data@0.2.0
  - @surfaces-ui/proto@0.2.0
  - @surfaces-ui/trace@0.2.0

## 0.1.0

### Minor Changes

- 582569d: The components an app places itself (`AnalyticsChat`, `Chat`, `PageStudio`, `ThemePicker`, `ConnectionBuilder`, `ModelLineage`, `ChecksPanel`, `ObjectInfo`, `CertificationBadge`, `ItemControls`) are described once as data in `@surfaces-ui/components/app-components` and `@surfaces-ui/chat/app-components`: their plain-data props as JSON Schema, the parts a host supplies in code, their callbacks and an example, each prop checked against the component's props type by `describeAppComponent`. `pnpm docs:gen` writes a page for each to `docs/components`.
  
  `Chat` tells `onThreadChange` about a change of thread only, so a host that passes a new function on every render and sets state in it no longer renders in a loop.
- 582569d: Arranging a surface by hand is part of the library, not only the playground. `useArrange` (with `ArrangeToggle`, `ArrangeHelp` and `ArrangeGhost`) in `@surfaces-ui/spec/react` lets a person move components by dragging or by keyboard, put two side by side, and set heights and column widths, on any surface; the pure helpers behind it (`moveComponentMessages`, `stepComponentMessages`, `besideMessages`, `heightMessages`, `gridWidthsMessages` and others) are in `@surfaces-ui/spec`. What it sends is the same JSON an agent sends to arrange a page. `PageStudio` takes `arrange` (off by default): each arrangement is one undo step, logged by the person who made it, and told to the agent with the next instruction as a `layout.changed` note. The styles are in `@surfaces-ui/components/styles.css` as `sf-arrange-*`.
  
  `editsFromMessages` no longer removes a component that a message moves from one container to another.
- 582569d: Developer tools for agent-generated UI. `<SurfacesDevTools>` from the new `@surfaces-ui/devtools`, placed once around an app, records what the library does inside it and shows it in a drawer (a button, or Ctrl+Shift+D): every message in (as it arrived, as it was read, and what the catalog said), each component drawn, problems, state, events sent back, agent turns and service calls with their SQL and timings, with a scrubber that redraws any surface as it stood at an earlier step. It is on in a development build and absent in production unless `enabled` says otherwise, and its panel is loaded only when opened.
  
  The new `@surfaces-ui/trace` holds the recorder (`createRecorder`), wrappers for backends used outside the providers (`traceDataSource`, `traceAgent`, `traceService`), pure replay and diff (`replay`, `diffJson`, `stepDiff`) and `TraceProvider`. `DataSourceProvider`, `DiscoveryProvider`, `PipelinesProvider`, `SemanticsProvider`, `SurfaceView`, `useSurfaces` and `useChat` record themselves when a recorder is above them, and do nothing differently when none is. A trace never holds row values or credentials.
  
  `SurfaceView` now catches a component that throws while it is drawn: the usual notice is shown in its place, the rest of the surface stays, and `onProblem` is told `RENDER_FAILED`. An app made with `create-surfaces` starts with the dev tools in place.
  
  Picking a component, in the Components pane or by pressing it on the page, outlines it, narrows the lists to what it did, and lists likely causes for it by fixed rules (`componentFindings`).
- 582569d: `Explorer` and `ReportBuilder`: each shelf says which axis it is; the chart is drawn as bars, a line or an area; bars can be swapped onto their side; each measure can take its own kind and a right-hand scale, marked "left" or "right" on its pill (`ExploreState.chart`, also the `chart` prop in the catalog and kept on report tiles); pills move along a shelf by drag, touch included, or Alt+arrows; a field in use can be taken off from the field list, and a person's own field removed with Shift+Delete. `Chart` takes `horizontal`.
- 582569d: First release of Surfaces UI: components for data and analytics, agent-drawn UI (A2UI), chat with approvals, model adapters for Claude and OpenAI-compatible servers, a data server over DuckDB, DataFusion and Teradata, six sample datasets, and `create-surfaces` to start an app.
- 582569d: Gummy motion. New tokens `--sf-ease-gummy` (a damped spring) and `--sf-duration-springy`, zero under reduced motion. A press springs back when let go, the segmented thumb slides with the spring and squishes where it lands, and a control that switches on or off squishes once after a pointer or a finger changed it. The NavBar's highlight slides from page to page; tree carets turn and the rows beneath glide as a branch opens; sections open to their height; a folded workspace panel drops in when unfolded; and the chat's setup menu slides between its sections.
- 582569d: `Markdown` takes `resolveImage` (an image is drawn only where the host gives its address; its description otherwise) and `openLink` (a link the host follows in place instead of a new tab). A numbered list split by a code block keeps its own numbers, and a wide table is a focusable region that a keyboard can scroll.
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
- 582569d: Five presets replace the ten: Ink (the new default), Aurora (the demo theme), Sand, Berry and Mono. A theme that names an old preset is refused by `applyThemeRequest` with the list of new names; a saved theme document still loads through `parseTheme`.
  
  Twelve new hues built in OKLCH replace the eight, with series orders Classic, Aurora, Sand, Ink and Berry, each tested for red-green colour blindness and for 3:1 on every preset's panes.
  
  Colours now come in ranges generated by the contrast each level must reach (`stepByContrast`, `mixOklab`): `--sf-color-bg-1..4`, `--sf-color-label-1..4`, `--sf-color-fill-1..4`, `--sf-color-gray-1..6`, `--sf-color-divider` and `--sf-color-accent-hover` / `-pressed`. Glass for floating controls (`--sf-glass-regular`, `-thick`, `-clear`, `-filter`, `-edge`, `-highlight`, `-shadow`, `--sf-glass-muted`) is tested against the worst thing behind it, and turns solid under reduced transparency, increased contrast and forced colours. A type scale adds `--sf-font-size-xs` and title sizes, weights and line heights.
  
  Motion is timed by tokens (`--sf-duration-fast`, `--sf-duration`, `--sf-duration-slow`, `--sf-ease`, `--sf-ease-out`, `--sf-ease-spring`, `--sf-press-scale`), all stopped under reduced motion. Components follow the new look: buttons are fills that answer a press, menus, popovers, tooltips and the side navigation's drawer are glass, cards and panels lose their outlines, and a box inside a box gives up its fill. `NavBar` is new in `@surfaces-ui/components`: sections across the top on glass, the current section's pages beneath, and a full-screen menu on a narrow screen.

### Patch Changes

- 582569d: Accessibility fixes found by axe in a real browser. Status colours and accent text now reach 4.5:1 on every surface they are drawn on, including the soft accent fill. Explorer pills and pipeline graph nodes say their visible name first, then the rest as hidden text, so "Channel (attribute, in use)" rather than a label that differs from what is shown. Tables that scroll on their own take focus and are named regions. The chat's conversation log holds articles rather than list items without a list, and stream metric sparklines sit inside their definition. A new `.sf-visually-hidden` class is pinned so hidden text never widens a page from inside a scroll box.
- 2d542c5: A link drawn as a button (`<a class="sf-button">`) is laid out like one. `.sf-button` set a height, which an inline `a` ignores, so its words sat at the top of the box; an `a.sf-button` is now an inline flex box with its words centred and no underline. Buttons are unchanged.
- 582569d: Chart tooltips write each value in full and rounded, in the measure's own format (6.1% rather than 0.0612345, $1,234.50 rather than 1234.5).
- 582569d: Density now changes the controls: a new token, `--sf-control-size` (32px comfortable, 24px compact), sizes every button, field, segment and icon button, never under the target minimum (44px on a touch screen). Icon buttons draw their icon with `ControlIcon` (a new `close` icon) instead of ×, ✎, ↑ and ↓ characters, centred at any size. On a touch screen a tile's controls sit in one row with no box left behind after a tap.
  
  `SideNav` folded away no longer keeps a strip beside the page: a menu button floats at the top left, and the navigation slides in from the left as a modal dialog: a drawer over a dimmed page on a wide screen, the whole screen under 40rem (focus inside, closed by Escape, its close button, a press outside or choosing a page). It no longer opens on hover. Under 40rem it is always folded and offers no pin (`SIDENAV_NARROW`).
- 582569d: A High contrast preset, and `Theme.contrast: "more"` for any theme. With it, edges reach 3:1, tertiary labels 7:1 and quaternary 4.5:1, dividers are stronger, glass is solid, and every pane and control draws its edge through the new `--sf-color-edge` token (transparent otherwise, and turned on by `prefers-contrast: more` too). Sand's accent is now a burnt orange with some brown in it, and its charts follow a new orange-led order.
- 582569d: A `Chart` with `xBins` over a DECIMAL column now sizes its bins from the real range. The lowest and highest values were read as plain numbers, so a DECIMAL's unscaled digits widened the range a hundredfold or more and every value fell in one bin. They are now read with `numericValue` (`rangeBinWidth`).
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
- Updated dependencies [5812a44]
- Updated dependencies [582569d]
  - @surfaces-ui/tokens@0.1.0
  - @surfaces-ui/trace@0.1.0
  - @surfaces-ui/data@0.1.0
  - @surfaces-ui/proto@0.1.0
