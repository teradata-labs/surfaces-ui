# @surfaces-ui/data

## 0.16.0

### Patch Changes

- @surfaces-ui/proto@0.16.0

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
- bfd695c: One name means one thing across the stable packages. Nine names that two packages declared were renamed or are no longer exported; the old names are gone, so change the import. The table is also in `docs/api-stability.md` ("Renamed in 0.15.0").
  
  - **`@surfaces-ui/chat`**: `MenuButton` is now `ChatMenuButton`; change the import. `MenuButtonProps` is now `ChatMenuButtonProps`; change the import. `MenuItem` is now `ChatMenuItem`; change the import. `MenuGroup` is now `ChatMenuGroup`; change the import. They are the chat's popover (a dialog that holds checkboxes and links), not the menu of `@surfaces-ui/components`, which keeps `MenuButton`, `MenuItem` and `MenuGroup`.
  - **`@surfaces-ui/chat`**: `DataPanel` is now `AttachDataPanel`; change the import. `DataPanelProps` is now `AttachDataPanelProps`; change the import. It attaches domains, tables and files to a message; `DataPanel` of `@surfaces-ui/spec/react`, which edits a document's data, keeps its name. The `browse` prop of `AnalyticsChat` and `ChatComposer` takes the same object as before.
  - **`@surfaces-ui/components`**: `emptyReport` is now `emptyReportState`; change the import. It is the empty `ReportState` of `ReportBuilder`; `emptyReport` of `@surfaces-ui/document`, which makes a report document, keeps its name.
  - **`@surfaces-ui/components`**: `useImageResolver` is now `useProvidedImageResolver`; change the import. It reads the resolver given to `ImageResolverProvider`; `useImageResolver` of `@surfaces-ui/runtime` (and `@surfaces-ui/spec/react`), which reads a surface's `resolveImage`, keeps its name.
  - **`@surfaces-ui/data/conformance`**: `messageOf` is no longer exported. It was the suite's own helper and read an error differently from `messageOf` of `@surfaces-ui/components`; write `error instanceof Error ? error.message : String(error)` in a check of your own.
  
  No CSS class, no catalog component and nothing an agent writes changed.
  
  `pnpm check:api` now ends with the names that more than one stable package declares and marks a new one; the twenty that remain, each with its reason, are in `docs/api-stability.md` and `api/duplicate-names.md`.

### Patch Changes

- @surfaces-ui/proto@0.15.0

## 0.14.0

### Minor Changes

- 67989cb: A page's reader no longer sees a developer's notice or a database's error in place of a table, chart or number.
  
  - **Changed: a component that depends on a choice nobody has made waits quietly.** A table, chart or number whose `filters` read a path nothing has written yet draws one plain line, its own `emptyMessage` or "Make a choice above to see this.", instead of "The filter on supplier_name has no value yet." The agent gets an `advice.filter` note saying which filter waits; filters that cannot be read are a plain line too, with the reason in `data-error`.
  - **Changed: a query that fails reads plainly.** Pages drawn by `SurfaceView` show the author's `errorMessage`, else "This could not be shown right now.", where the database's text used to be. The text goes to the agent as an `advice.query` note and stays in `data-error`. A test or host that read the database's text from the page must read `data-error`.
  - **Changed: one failure state for every data component** (`QueryFailure`, exported). A failed table, chart, number or pivot shows a plain sentence, a "Try again" button, and the engine's text under "What went wrong" (closed when the page gave an `errorMessage`, open when it did not), in the page's own type instead of red monospace. The other data components show the same without the button. A test that read the alert's whole text must read `.sf-failure-line` or `data-error`.
  - **New: `onError(message)` on the data components** (`DataMessages`), told the engine's text once for each failure.
  - **New: `turnText` lists `advice.*` notes apart from what the person did**, under "Notes on what you drew".
  - **New: a calculation written with aggregate calls works.** A chart measure `expression: "SUM(delay_days) / SUM(movements)"` with no `terms` was refused. It is now read as the same calculation with its terms named (`liftAggregateCalls` in `@surfaces-ui/data`).
- 8830018: A shorter prompt for agents that build pages, and a search box. The generated page prompt (`docs/catalog/agent-prompt.md`) is now less than half its size: it writes the components a page, report or dashboard is made of in full (`pageAnalyticsComponents`), lists the rest by one line for the `component_docs` tool, and says a prop line once when three or more components share it (`sharedProps`, on by default in `catalogPrompt`). Every component in full is in `agent-prompt-full.md`. `FilterSearch` is a labelled search box over one text column that writes a `contains` filter into a page's shared filter list (`withTextFilter` and `textOfFilters` in `@surfaces-ui/data`). A `Row` child that is not drawn no longer keeps its share of the width.

### Patch Changes

- 1c4d792: `nodeTestConformance` takes `node:test`'s own `before`, `describe` and `it` in TypeScript. Under strict TypeScript they were refused (TS2322: a test's body was typed as returning `unknown`, and `node:test` wants `void | Promise<void>`), so the call had to be handed a wrapped `it`. `NodeTestLike` and `VitestLike` now type the body as `TestBodyLike`, with a context of `TestContextLike` (`skip`) in place of `any`; both are exported from `@surfaces-ui/data/conformance`. A hand-written runner object whose `it` body returned a value other than nothing needs it to return nothing.
- 8031be5: Text that code scanning flagged as slow to read or not fully escaped is now read in one pass and escaped whole.
  
  - **Long input no longer slows a parser.** Trimming a statement (`trimStatement`), an address's or a location's trailing slashes, a Teradata type's brackets, a dictionary-encoded Arrow type, a DataFusion error's code, a table name made from a file name and a pill id are read once from one end, where a pattern went back over a long run of one character. What each returns is unchanged.
  - **A backslash is escaped wherever a bar or a dollar sign was.** A Markdown table cell in a context pack and in a component's reference page, and a dataset name matched in a pipeline's query.
  - **`toElements` writes a component's name into HTML only when it is letters and digits**, and an id inside a comment cannot end the comment. A component with any other name is left out with a comment saying so.
- @surfaces-ui/proto@0.14.0

## 0.13.0

### Patch Changes

- @surfaces-ui/proto@0.13.0

## 0.12.0

### Patch Changes

- @surfaces-ui/proto@0.12.0

## 0.11.2

### Patch Changes

- @surfaces-ui/proto@0.11.2

## 0.11.1

### Patch Changes

- @surfaces-ui/proto@0.11.1

## 0.11.0

### Patch Changes

- @surfaces-ui/proto@0.11.0

## 0.10.0

### Minor Changes

- 757b31b: Alerts on a number. A rule is one summarised number from a read-only query held against a limit: above it, below it, or outside a range. `alerts.proto` is the contract (`AlertService`), `Alerts` the interface a team implements, `checkAlert(rule, dataSource)` the plain function a backend calls from its own scheduler, and `memoryAlerts` the reference for tests and demos. `AlertList` shows each alert's state, last value, since when and how its last checks went, with check now, mute, "Tell me" and delete; `AlertEditor` writes or changes one and can try it before saving. Both are catalog components, so an agent can propose an alert for a person to save. The library schedules nothing and sends nothing: your backend runs the checks and tells the subscribers.
- 757b31b: Column-level lineage. `lineage.proto` is the contract (`LineageService.GetColumnLineage`): tables and the edges between their columns, each saying how one is made from the other (copied, computed, summarised, or only choosing the rows) and the expression where the backend has it. `Lineage` is the interface a team implements; `traceColumns` and `sliceColumnLineage` are the walk as plain functions, and `memoryLineage` the reference for tests and demos. `ColumnLineage` draws tables as cards of their columns with a line from each column to every column made from it; choosing a column lights what it is made from and what it feeds, says so in a sentence and lists the links in a table. `ColumnLineageView` reads the same from the backend. Both are catalog components. The library works no lineage out and parses no SQL: your backend answers from what it already knows.
  
  A diagram that cannot shrink enough to fit its box (`usePanZoom` with a `min`) now starts at its start, where it was centred with both ends cut off.

### Patch Changes

- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
- Updated dependencies [757b31b]
  - @surfaces-ui/proto@0.10.0

## 0.9.0

### Minor Changes

- cb4b02e: A page that carries its own rows now draws under a Content Security Policy without `'unsafe-eval'` (a locked-down web view, an embed on a strict site). `memoryDataSource` and `pageDataSource` built their Arrow columns with Arrow's own builders, which run text as code; they now use `vectorOf` and `tableOf`, new in `@surfaces-ui/data`, which build the same columns without it.

### Patch Changes

- @surfaces-ui/proto@0.9.0

## 0.8.0

### Minor Changes

- 1caf80d: The adapter conformance suite: prove an adapter over your own backend with one call. The new entry `@surfaces-ui/data/conformance` has `checkDataSource`, `checkOperations`, `checkForms`, `checkStateStorage`, `checkSurfaceLibrary` and `checkAgentBackend`. Each runs the library's expectations against any adapter and returns a report of passed, failed and skipped checks, each with a plain reason that says what was sent, what was expected and what came back. `checkDataSource` covers every filter operator, sorts with null order, the columns asked for, grouping and aggregates, paging, values bound and not pasted, the stream's order, counts, abort and cancel, the shape of an error, read-only and the catalog, over a standard fixture table that ships as rows, CSV and SQL for DuckDB, Postgres and Teradata (`conformanceFixtureSql`, `conformanceFixtureCsv`); what a backend cannot do is listed under `unsupported` and must then be refused in words. It imports no test runner, engine or server; `vitestConformance` and `nodeTestConformance` make one test per check, and `formatReport` and `assertConformance` serve a script. See docs/adapters.md.
  
  Fixed, each found by the suite: `memoryDataSource` compared a date filter as text and matched nothing, returned unsorted rows for a sort on a column the rows lack (it now refuses), and answered `count` after its signal was aborted; the dev server's `fileForms` listed submissions made within the same millisecond oldest first; `loomAgent` ran a turn whose signal was already aborted.
- f37363d: Operations: how an app will save, change and delete records, with the server owning every write. `OperationService` (`operations.proto`) lists operations and runs one by id with arguments; a client never sends SQL, a table or an address. `Operations`, `memoryOperations`, `checkOperationArgs`, `OperationSpec` and `operationDefinitions` in `@surfaces-ui/data`: arguments are checked as form fields, `allow` decides the caller on the server, a `high` or `irreversible` operation answers `NEEDS_APPROVAL` and runs only with an answer whose digest matches exactly the arguments (and matching rows) it would run with, an expired, reused or changed approval is refused, an idempotency key runs once, and a run over "everyone who matches" is read again by the server and refused whole past its limit. Production needs no Surfaces server: the rules are one function, `createOperationHandler({ operations, store })` from the new entry `@surfaces-ui/data/server`, which imports no Connect, engine or dev server and runs in any Node or edge route handler over a small `OperationStore`; `memoryOperations` and the dev server both wrap it. For development, the dev server serves it from `operations` in `surfaces.config.ts` and logs every call to `<storeDir>/operations/runs.jsonl` without argument values; `connectOperations` reaches it from a browser. `approvalDigest` and `checkApproval` moved to `@surfaces-ui/data`; `@surfaces-ui/agent` exports the same names. The `run` action in a page and the approval dialog are not in this release.

### Patch Changes

- 4dbc4fa: A button in an app document can change data. `run` is a new action function: it names an operation the server defines and gives it arguments, with `matching` (every row a data component's query matches) and `then` (a `navigate` or `setValue` once it is done). An app lists the operations it runs in `operations`, and `validateApp(app, catalog, options)` checks every `run`, against the server's definitions when given them (`appOperationChecks` in `@surfaces-ui/spec`). `AppView` takes `operations` (any `Operations`: `memoryOperations`, a client over `fetch` to your own route, the Connect client) and does the rest: one press is one request, the button says it is working, a value the server refuses is said beside its field, an operation that needs approval asks in a dialog after the digest of what it shows has been recomputed (with a word to type when it cannot be undone), a partial run shows what was left alone, data components on the sources the operation `refreshes` read again, and how it went is at `/@run/<component id>`. `operationRunner` does the same for a surface outside an app, and `mountApp` takes `operations` and `operationDefinitions`. `appAgentPrompt(catalog, { operations })` lists the operations an agent may use. `ConfirmDialog` takes `typedWord` and `reason`, and `useConfirm` gives `ask`. `SurfaceView`'s `onAction` is given a second argument for an action with something to run later. `CONFIRM_WORD` and `needsTypedConfirmation` moved to `@surfaces-ui/data`; `@surfaces-ui/agent` still exports them.
- Updated dependencies [f37363d]
  - @surfaces-ui/proto@0.8.0

## 0.7.0

### Patch Changes

- @surfaces-ui/proto@0.7.0

## 0.6.0

### Patch Changes

- @surfaces-ui/proto@0.6.0

## 0.5.0

### Patch Changes

- Updated dependencies [0f25721]
  - @surfaces-ui/proto@0.5.0

## 0.4.0

### Patch Changes

- @surfaces-ui/proto@0.4.0

## 0.3.0

### Patch Changes

- 5f620c2: A view filtered on a column its own rows lack now draws without that filter and says so, instead of failing. A page-wide `FilterBar` by region over a total with no region column used to stop the total drawing ("could not be loaded"). When the engine reports an unknown column, the engine service reads the base query's columns (`columnsQuery`, no rows), drops the filters on missing columns (`withoutMissingFilters`, names compared without regard to case), runs the view again, and adds a `FILTER_COLUMN_MISSING` notice: "Not filtered by region: its rows have no region column." Any other unknown column still fails as before. `memoryDataSource` does the same. `Chart`, `Sparkline`, `BulletGraph`, `Metric`, `PivotTable`, `RowList` and `DataGrid` show the notice under the view in words (`DataNotes`, `role="note"`); `QueryResult` already lists notices with its SQL.
- @surfaces-ui/proto@0.3.0

## 0.2.0

### Minor Changes

- 7343db7: The rest of three issues from the Surfaces Studio pressure tests.
  
  - Series colours can be told apart with red-green colour blindness: any two of an order's first five now differ for those readers too, because the series hues no longer share one lightness (on light surfaces red is a crimson and green a forest green, pink and magenta are deeper; on dark surfaces green and teal are brighter). `HUES` holds the new steps and `RETIRED_HUES` the old; a saved theme using a named order is moved to them when read (`currentSeries`, `currentHue`). `checkSeries` warns about two of the first five that only colour blindness brings together.
  - A `Button` waits for loose inputs it names in `requires`: while one is missing or wrong it is marked unavailable, and a press sends nothing, says what is wrong beside each and moves to the first (`useInputCheck`, `useRequiredInputs` for your own renderers).
  - A `Form` field takes `visibleWhen: { field, equals }` (or `in`): it is asked for only while another field holds that value, and is not required and stored as null otherwise. `FormField.visible_when` in the contract, `fieldAsked` in `@surfaces-ui/data`, checked the same way by `checkSubmission`.
  - A folded `SideNav` keeps a slim strip for its menu button instead of floating over the page, so nothing needs to step aside for it (`--sf-sidenav-inset` is gone). Its drawer opens over the surface it is drawn in, not the window, when it is inside one, and it folds for a narrow surface as it does for a narrow window.

### Patch Changes

- Updated dependencies [7343db7]
  - @surfaces-ui/proto@0.2.0

## 0.1.0

### Minor Changes

- 5812a44: State is held one way across the library.
  
  - The plain filter form (`FilterSpec`, `filtersFromSpec`, `toggleValueFilter` and the rest) lives in `@surfaces-ui/data`; `@surfaces-ui/components` still exports it. New: `parseFilterSpecs`, `parseSortSpecs`, `chosenValues`, `selectValues`.
  - `createViewState` holds `{ filters: FilterSpec[], sorts: SortSpec[] }`, the form page filters and agents use, and gains `setFilters`. `parseViewState` still reads the older `{ selections, ranges }`.
  - A second click on a bar adds its value to the filter (`in`) and a click on a chosen bar takes it out, in hand-built dashboards, reports and agent-drawn pages alike.
  - One storage interface: `StateStorage`, `memoryStorage` and `browserStorage` are in `@surfaces-ui/data` (and still in `@surfaces-ui/state`); `LibraryStorage` is gone. `ThemeProvider` takes `storage` and `storageKey` in place of `store`, and `SurfacesDevTools` takes `storage`.
  - `persist` puts a part saved with `select` back without losing the rest (or through `restore`), and a change made while the saved value loads is no longer overwritten. The same holds for the theme.
  - `ReadableStore` names what `derive` returns and `useStore` reads.

### Patch Changes

- @surfaces-ui/proto@0.1.0
