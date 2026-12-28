# @surfaces-ui/data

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
