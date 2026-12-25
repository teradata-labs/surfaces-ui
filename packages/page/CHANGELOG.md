# @surfaces-ui/page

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
