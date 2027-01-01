# API stability

From version 1.0, an export of a stable package is only removed or changed in a major version, after one minor version in which it is marked `@deprecated` with what to use instead. This page says which exports that covers, what counts as a break, and how the recorded API is kept. The plan it belongs to is [roadmap-1.0.md](roadmap-1.0.md).

**Before 1.0 the check only reports.** It prints what changed and never fails a build. Phase 4 of the roadmap switches CI to `pnpm check:api --strict`, which fails on a removal or a change.

## What is covered

Thirteen packages, and every entry point in each one's `exports` map that has types. A stylesheet is not covered.

| Package | Entry points |
|---|---|
| `@surfaces-ui/tokens` | `.` |
| `@surfaces-ui/icons` | `.`, `/all`, `/groups`, `/info`, `/search`, `/icons/*` (one for each icon) |
| `@surfaces-ui/components` | `.`, `/app-components`, `/brand` |
| `@surfaces-ui/data` | `.`, `/server`, `/conformance` |
| `@surfaces-ui/document` | `.` |
| `@surfaces-ui/runtime` | `.` |
| `@surfaces-ui/spec` | `.`, `/react`, `/app-components`, `/pptx`, `/docx`, `/xlsx`, `/html`, `/markdown`, `/office-chart` |
| `@surfaces-ui/chat` | `.`, `/app-components` |
| `@surfaces-ui/proto` | `.` |
| `@surfaces-ui/sql` | `.` |
| `@surfaces-ui/engine` | `.` |
| `@surfaces-ui/engine-duckdb` | `.` |
| `@surfaces-ui/engine-teradata` | `.` |

Every other package stays at 0.x and may change in any release.

## What counts as a break

| A break | Not a break |
|---|---|
| An export is removed or renamed | An export is added |
| A signature changes: a parameter, a return type, a member's type, the value of a constant | An optional prop or member is added to an interface, a type or a class |
| A required prop, member or parameter is added | An export is marked `@deprecated` |
| A type is narrowed, so that code which compiled no longer does | An entry point is added |
| An entry point is removed or renamed | A doc comment is written or changed |

The check cannot tell a widened type from a narrowed one, so it reports both as a change. A person decides which it is.

## The rule after 1.0

1. Mark the export `@deprecated` in its doc comment, and say what to use instead. Release it in a minor version.
2. Remove or change it in the next major version, not before.

Additions go out in any minor version.

## Where the API is recorded

Each entry point has a report in [`api/`](../api), named `api/<package>/<entry>.api.md`: `api/spec/react.api.md` is `@surfaces-ui/spec/react`, and `index.api.md` is the package itself. A report lists every exported name with its full signature: a function with its parameters and return type, an interface or type with its members, a component with its props, a constant with its type. A type that a signature uses and the entry point does not export is listed too, with a warning beside what uses it.

The reports are written by [API Extractor](https://api-extractor.com/) from the built `dist/*.d.ts`, so they show what a person who installs the package gets.

- **A name passed on from another package** is listed as an import from that package. Its signature is in that package's own report.
- **`export *` from another package** would be one line that hides every name behind it, so no stable package has one ([below](#exports-are-chosen-not-inherited)).
- **The icons** have one file for each icon (`@surfaces-ui/icons/icons/add`). `api/icons/icons-each.api.md` lists every such entry point with what it exports, instead of one report for each.

## The commands

```bash
pnpm build
pnpm check:api            # what was added, removed and changed, for each entry point; always exits 0
pnpm check:api --strict   # the same, and exits 1 on a removal or a change
pnpm api:update           # rewrite the reports in api/, and api/duplicate-names.md
node scripts/api-report.mjs --duplicates   # the names two packages declare, from api/, with no build
```

`pnpm check:api` prints names, then one line of totals:

```text
@surfaces-ui/sql
  REMOVED    class SqlError
  CHANGED    function blankLiterals
               - export function blankLiterals(sql: string, mysql?: boolean, hash?: boolean): string;
               + export function blankLiterals(sql: string, mysql?: boolean | string, hash?: string | boolean): string;
  ADDED      optional member CheckSpec.label

Public API: 1 added, 1 removed, 1 changed (31 entry points, 3543 exported names). A removal or a change breaks code that uses it; run `pnpm api:update` and commit the reports.
```

It ends with the names that more than one package declares (the next section), and marks each one that is new:

```text
Same name in two packages: 20, 1 new (the list is api/duplicate-names.md).
  NEW        Toolbar: component in @surfaces-ui/chat; component in @surfaces-ui/components; different shapes
```

In CI, the `check` job runs it after the build and writes the same result to the job's summary, so a reviewer sees it without opening the logs.

## One name means one thing

A name exported by two stable packages should be the same thing in both. When it is, one package declares it and the other passes it on (`export { X } from`), which the reports show as an import and which is not a duplicate. A new export that takes a name another stable package already declares gets a name of its own: `ChatMenuButton`, not a second `MenuButton`.

`pnpm check:api` lists the names that two packages declare, and `node scripts/api-report.mjs --duplicates` prints them from the reports in `api/` with no build. The list is kept in [`api/duplicate-names.md`](../api/duplicate-names.md), written by `pnpm api:update`. A name that is not in that file is printed as `NEW`. This part of the check only reports, with `--strict` too.

Nineteen names are declared twice today, and each is left for a reason:

| Names | Declared by | Why it stays |
|---|---|---|
| `Notice`, `Metric`, `ColumnLineage`, `ColumnProfile` | A component in `components`, a message in `proto` | The component is a catalog entry or draws the message of that name; a contract is never renamed. A file that needs both renames the message on import (`ColumnLineage as ColumnLineageMessage`) |
| `Expectation` | An interface in `components`, a message in `proto` | No file uses both |
| `Suggestions` | A component in `chat`, a message in `proto` | No file uses both |
| `CheckResult` | An interface in `data/conformance`, a message in `proto` | No file uses both; the suite's is the one its guide names |
| `Catalog` | An interface in `document`, a message in `proto` | No file uses both; the catalog of `document` is the one every guide names |
| `RunState` | An interface in `runtime`, an enum in `proto` | No file uses both |
| `Engine` | An interface in `engine`, an enum in `proto` | The interface is what the package is for; an engine imports the enum as `EngineKind` |
| `QueryResult` | A component in `components`, an interface in `data` | The component is a catalog entry, so agents write its name; the interface is what `collect` returns |
| `Param` | `sql` and `engine`, with the same shape | A value bound to a `?`, four words long. Neither package depends on the other, and one shared type is not worth a dependency between them |
| `ImageResolver`, `RecordRequest` | `components` and `runtime`, with the same shape | Two sides of one slot: `runtime` may not import our components and `components` does not depend on `runtime`, so neither can take it from the other. A value of one is a value of the other |
| `AppView`, `SurfaceView`, `DeckView`, `ReportView`, `CanvasView` | `runtime` and `spec/react` | Each one of `spec/react` is the one of `runtime` with this library's components behind its slots, and takes the same props type. A file imports one or the other: `runtime` with your own components, `spec/react` with ours. Whether one side is renamed is still to be decided ([plans/api-cleanups-before-1.0.md](plans/api-cleanups-before-1.0.md), item 1) |

## Exports are chosen, not inherited

A stable package passes on another package's exports by name (`export { a, type B } from`), never with `export *`. A name added to one package is then not a promise of another until someone lists it there.

- `@surfaces-ui/spec` passes on `@surfaces-ui/document` from the list in `packages/spec/src/fromDocument.ts`, and `@surfaces-ui/spec/react` passes on `@surfaces-ui/runtime` from `packages/spec/src/react/fromRuntime.ts`. Beside each is the list of what is left out, with why (`notFromDocument.ts`, `notFromRuntime.ts`). Today everything is passed on but the five views of `runtime`, which `spec/react` replaces with its own.
- A test in `packages/spec` (`passedOn.test.ts`) fails when `document` or `runtime` has an export that is on neither list, so the choice is made each time. It also fails on any `export *` from a package.
- `@surfaces-ui/components` passes on 23 names of `@surfaces-ui/data`, each by name: the plain form of a sort and a filter (`FilterSpec`, `SortSpec`, `filtersFromSpec`, `sortsFromSpec`, `filterWords` and the rest), `LineageColumnRef`, and `TypeFamily` with `typeFamily`. They are the values its own props take, so a file that draws a `DataGrid` needs one import.
- An entry point is a line in a package's `exports` map that someone wrote. A pattern (`./icons/*` in `@surfaces-ui/icons`) covers a folder that holds one file for each entry point and nothing else.

Some names have two homes in one package, and both are in use: every `…Doc` description is in `@surfaces-ui/components` and in `/app-components` (60 names; 5 in `@surfaces-ui/chat` and its `/app-components`), and 12 names for writing an operation are in `@surfaces-ui/data` and `/server`. The smaller entry point is the one that loads without the rest: the descriptions without React, the server's side without the page's.

## Renamed in 0.15.0

Nine names that meant two things were given one meaning, and two exports that had a second home by accident lost it. The old names are gone; change the import.

| Package | Before | Now |
|---|---|---|
| `@surfaces-ui/chat` | `MenuButton` | `ChatMenuButton` |
| `@surfaces-ui/chat` | `MenuButtonProps` | `ChatMenuButtonProps` |
| `@surfaces-ui/chat` | `MenuItem` | `ChatMenuItem` |
| `@surfaces-ui/chat` | `MenuGroup` | `ChatMenuGroup` |
| `@surfaces-ui/chat` | `DataPanel` | `AttachDataPanel` |
| `@surfaces-ui/chat` | `DataPanelProps` | `AttachDataPanelProps` |
| `@surfaces-ui/components` | `emptyReport` | `emptyReportState` |
| `@surfaces-ui/components` | `useImageResolver` | `useProvidedImageResolver` |
| `@surfaces-ui/data/conformance` | `messageOf` | Not exported. Read the error yourself: `error instanceof Error ? error.message : String(error)` |
| `@surfaces-ui/spec/react` | `siteLink` | Not exported. Import it from `@surfaces-ui/spec` |
| `@surfaces-ui/icons` | The entry point `@surfaces-ui/icons/icons/index` | Not an entry point. Import the icons from `@surfaces-ui/icons`, or one from `@surfaces-ui/icons/icons/<name>` |

`MenuButton`, `MenuItem` and `MenuGroup` of `@surfaces-ui/components`, `DataPanel` of `@surfaces-ui/spec/react`, `emptyReport` of `@surfaces-ui/document`, `useImageResolver` of `@surfaces-ui/runtime` and `messageOf` of `@surfaces-ui/components` keep their names. No CSS class and no catalog component changed.

## No longer exported in 0.15.0

A stable package exports what someone outside it uses: a guide, another package, an app. A name that only its own package imported is not exported, unless it is on the list of names kept on purpose below. 102 such names of seven packages are gone from their entry points; the code behind them is unchanged, and no theme, stylesheet, query, document or prompt comes out different. No catalog component, no field of a saved document and nothing an agent writes changed. `@surfaces-ui/spec` passed on the names of `document` and `runtime`, and passes on 34 fewer. Who uses each export is in [plans/api-usage](plans/api-usage/README.md).

| Package | No longer exported | What to do instead |
|---|---|---|
| `@surfaces-ui/tokens` | `hexToRgb`, `rgbToHex`, `rgbToHsl`, `hslToRgb`, `toOklab`, `fromOklab`, `rotateHue`, `over`, `rgbChannels`, `isHex`, `normalizeHex`, `Rgb`, `Hsl` | Internal colour arithmetic; nothing replaces it. `contrast`, `luminance`, `mix`, `mixOklab`, `readableOn`, `ensureContrast` and `stepByContrast` stay. Check a colour from outside with `parseTheme` |
| `@surfaces-ui/tokens` | `RETIRED_HUES`, `RETIRED_ORDERS`, `currentHue`, `currentSeries`, `parseChartColors` | `parseTheme` moves a saved theme to the current chart colours and checks them |
| `@surfaces-ui/tokens` | `DISTANCE_FLOOR`, `CVD_FLOOR`, `CVD_TARGET`, `LEGEND_SLOTS`, `LEGEND_FLOOR`, `MARK_CONTRAST` | `checkSeries` applies them and says what it found |
| `@surfaces-ui/tokens` | `isGreyAccent`, `HueName` | `chartColorsLedBy` gives `undefined` for a grey accent; write `keyof typeof HUES` |
| `@surfaces-ui/tokens` | `FONT_STACKS`, `MONO_STACK`, `DISPLAY_STACKS`, `codeColors`, `GLASS`, `glassBackdrops`, `glassOver` | Read the result from `resolveTheme(theme)` or `resolveColors(palette)` |
| `@surfaces-ui/tokens` | `VAR_PREFIX`, `MOTION`, `CHROME_RULES`, `CHROME_OUTLINES` | Read the variables from `themeVars(theme, mode)` or `themeCss(theme)` |
| `@surfaces-ui/sql` | `mysqlNames`, `numberPlaceholders` | Internal. `rewriteQuery`, `countQuery`, `columnsQuery` and `checkQuery` write names and placeholders as each dialect takes them |
| `@surfaces-ui/engine-duckdb` | `secretSql` | Internal. Give `createDuckDbEngine` the connection and a `resolveSecret` |
| `@surfaces-ui/engine-teradata` | `APPLICATION_NAME`, `applicationName`, `quoteName`, `scrub`, `parseReply`, `nativeType`, `DictionaryColumn` | Internal; nothing replaces them |
| `@surfaces-ui/data` | `alertStateFor` | `checkAlert` holds a rule's number against its limits and answers with the state |
| `@surfaces-ui/data` | `contentDigest` | `approvalDigest` for an approval, `pipelineDigest` for a pipeline draft; `canonicalJson` stays |
| `@surfaces-ui/data` | `formFields`, `operationNeedsApproval` | `formDefinitions` and `operationDefinitions` write the definitions; a definition's `risk` says whether a person is asked each time |
| `@surfaces-ui/data` | `pageTables`, `splitStream` | `pageDataSource(data, { path })` reads the same tables; `encodeBatch`, `encodeSchema` and `encodeTable` give the parts of an Arrow stream |
| `@surfaces-ui/data` | `slugId`, `columnWords`, `StoredSurfaceVersion` | Internal to `memorySurfaceLibrary` and `draftSemanticFields`; nothing replaces them |
| `@surfaces-ui/data/conformance` | `fail`, `skip`, `calling`, `refused`, `show`, `runChecks`, `Check`, `ConformanceFailure`, `ConformanceSkip`, `AdapterRejection` | What the suite's own checks are written with; nothing replaces them. Each `check…` function answers with a `ConformanceReport`, read by `formatReport`, `assertConformance` and the two runners |
| `@surfaces-ui/data/conformance` | `CONFORMANCE_FORM_ID`, `CONFORMANCE_OPERATIONS` | The ids are in `conformanceForm.id` and `conformanceOperations()` |
| `@surfaces-ui/runtime` | `RecordSlots`, `SurfaceRuns`, `RECORD_SCOPE` | A renderer lays a record with `useRecordSlot` and reads a run with `useRunState` and `useRunFieldError` |
| `@surfaces-ui/runtime` | `reportPageRule` | `ReportView` writes a report's print rule |
| `@surfaces-ui/document` | `DECK_CANVAS_SIZE`, `DECK_FIGURE_SCALE`, `DECK_PANEL_PAD`, `DECK_EDIT_ROWS` | `deckCanvasSize`, `deckFigureScale`, `deckPanelInset` and `deckEditRequest` apply them |
| `@surfaces-ui/document` | `SURFACES_THEME`, `SURFACES_EXPECTS`, `SURFACES_LOCKED`, `RECORD_PATH`, `PAGE_RECORD` | Write the names, which do not change: `surfaces_theme`, `surfaces_expects`, `surfaces_locked`, `/@record/page`. `surfaceMetadata` writes the first two and `isLocked` reads the third |
| `@surfaces-ui/document` | `metadataTheme`, `metadataExpects` | `applyMessage` puts them on the surface as `theme` and `expects` |
| `@surfaces-ui/document` | `accessibility`, `condition`, `extensions`, `Condition` | `defineCatalog` adds them to every component's schema; `metadata` and `conditionHolds` stay |
| `@surfaces-ui/document` | `recordIssues`, `recordShapeIssues`, `componentRuns`, `ComponentRun` | `validatePage` and `validateApp` run them |
| `@surfaces-ui/document` | `documentDataSchema`, `documentTableSchema`, `isEarlierVersion` | `parseDocumentData` checks a document's data; `upgradeMessage` gives back a current message as it is |
| `@surfaces-ui/document` | `eventJsonSchema`, `deckExample`, `fillScriptReply` | Their results are in `catalogJson` (under `x-events`), `deckAgentPrompt` and `scriptEventReply` |
| `@surfaces-ui/document` | `parseDelimited`, `freshColumnName`, `tableReadBy` | `readTableFile` and `pasteCells`, `addColumn`, `tableReaders` |
| `@surfaces-ui/document` | `childIds`, `heldBy` | Internal; read a component's `children` and `child` |

Kept on purpose, though nothing outside the package imports them today:

| Package | Kept | Why |
|---|---|---|
| `@surfaces-ui/tokens` | `TARGET_MIN`, `TARGET_MIN_TOUCH` | The smallest pressable sizes, which [accessibility.md](accessibility.md) names |
| `@surfaces-ui/tokens` | `resolveTheme`, `ResolvedTheme` | Every derived value of a theme, for a team that draws with something other than CSS variables |
| `@surfaces-ui/tokens` | `designFile`, `DESIGN_FILE_VARIABLES`, `checkTokenUse` | A theme as a DESIGN.md file for an agent writing plain markup, and the check of what it wrote ([styling.md](styling.md)) |
| `@surfaces-ui/tokens` | `themeNames` | The names a theme request may choose from, a host's own themes among them |
| `@surfaces-ui/tokens` | `readableOn`, `ensureContrast`, `luminance`, `mix`, `stepByContrast` | What a component of your own needs to keep a colour readable, beside `contrast` and `mixOklab` |
| `@surfaces-ui/tokens` | `chartColorsNear` | Makes the `charts` of a theme of your own, as `chartColorsFrom` and `chartColorsLedBy` do; announced in 0.12.0 |
| `@surfaces-ui/tokens` | `sequentialRamp`, `divergingRamp` | The magnitude scales with a number of steps of your choosing, for a chart of your own |
| `@surfaces-ui/tokens` | `SERIES_MIN`, `SERIES_MAX`, `CODE_TOKENS` | Limits and lists of the theme contract, beside `RADIUS_MIN`, `FONTS` and the rest, for a theme editor of your own |
| `@surfaces-ui/sql` | `guardText` | The read-only rule with no parser loaded, for a backend that cannot load 28 MB of WebAssembly |
| `@surfaces-ui/engine-duckdb` | `duckDbLibraryPath` | Where the DuckDB library is, for a connection of your own to the same build |
| `@surfaces-ui/engine-teradata` | `sessionStatements`, `teradataError` | What a transport of your own (`TeradataClient`) runs on its session, and how it reports a failure |
| `@surfaces-ui/engine-teradata` | `queryServiceClient`, `envTeradataSecret` | The built-in transport and secret reader, to wrap in your own (a retry, a vault with the environment behind it) |
| `@surfaces-ui/data` | `FILTER_OPS`, `sinceStart` | `@surfaces-ui/components` passes them on, beside the other filter helpers |
| `@surfaces-ui/data` | `tableOf`, `vectorOf` | Arrow columns from plain values on a page that forbids running text as code; announced in 0.9.0 |
| `@surfaces-ui/data` | `AlertRuleError` | What `memoryAlerts` throws, with a `code`, as the other interfaces' errors are |
| `@surfaces-ui/data` | `alertEveryMinutes` | Reads a rule's `every` for a backend's own scheduler: the library keeps no time |
| `@surfaces-ui/data` | `evaluateMeasure` | Works a derived measure out from values, for a `DataSource` that is not SQL, beside `parseMeasureExpression` and `writeMeasure`. Kept because we were not sure |
| `@surfaces-ui/data/conformance` | `checkStateStorage`, `stateStorageChecks`, `StateStorageConformanceOptions`, `assertConformance` | The suite for `StateStorage` and the one-test form of a report, which [adapters.md](adapters.md) names |
| `@surfaces-ui/data/conformance` | `CONFORMANCE_TABLE`, `conformanceFixture` | The default table name, and how to make the `fixture` option for a table of another name |
| `@surfaces-ui/runtime` | `ImageResolverScope`, `UnsavedScope`, `UnsavedStore`, `useImageResolver`, `useRecord`, `useUnsavedGuard`, `useUnsavedStore`, `RecordState`, `RecordToRead` | Every component and hook is kept, with the types they take: they are what a shell of your own in place of `AppView` is built from |
| `@surfaces-ui/runtime` | `operationRunner` | Operations for a surface outside an app, which [adapters.md](adapters.md) names |
| `@surfaces-ui/runtime` | `AppLinksContext` | How a host that routes for itself gives `useAppLinks` its links. Kept because we were not sure |
| `@surfaces-ui/document` | `upgradeApp`, `upgradeMessages` | Move a saved app and a list of messages to the current A2UI version, as `upgradePage` and `upgradeMessage` do |
| `@surfaces-ui/document` | `deckAgentPrompt`, `reportPromptLines`, `canvasPromptLines` | What an agent is told about a deck, a report and a canvas; the first two were announced in 0.12.0 |
| `@surfaces-ui/document` | `validateDeckPackage`, `refreshDeckPackage`, `DeckRefreshResult`, `deckPackageTables`, `deckPackageAsOf`, `deckPackageImages`, `deckPackageSource`, `validateReportPackage`, `refreshReportPackage`, `ReportRefreshResult`, `reportPackageTables`, `reportPackageAsOf`, `reportPackageImages` | Checking, reading and refreshing a deck or report kept as one file, for a host other than the document page; announced in 0.12.0 |
| `@surfaces-ui/document` | `applyTableSteps`, `renameTableReaders` | The rows a table's steps give (announced in 0.12.0), and what the `rename` edit of `editDocumentData` says to call |
| `@surfaces-ui/document` | `unheardEvents`, `isStandInText`, `LAYOUT_EDGE` | Announced in 0.14.0; [agent-integration.md](agent-integration.md) names the first |
| `@surfaces-ui/document` | `dynamicBoolean`, `dynamicValue` | What a catalog of your own types a prop with, beside `dynamicString` and `dynamicNumber` |
| `@surfaces-ui/document` | `A2UI_EARLIER_VERSIONS`, `METADATA_LIMIT`, `CANVAS_LIMITS`, `DATA_LIMITS`, `REPORT_LIMITS`, `REPORT_BLOCK_KINDS`, `TABLE_STEP_OPS` | Limits and lists of the document contract, beside `A2UI_VERSION`, `DECK_LIMITS`, `DECK_LAYOUTS` and the rest, for an editor of your own |
| `@surfaces-ui/document` | `defaultTypeMap` | The default of `fromJsonRender`'s `typeMap`, to add to |
| `@surfaces-ui/document` | `binding`, `isBinding`, `surfaceMetadata`, `reportWords` | Writing a binding and a surface's metadata in code, telling a binding from a value, and a report as plain words for a search. Kept because we were not sure |

## When your change alters the API

1. Run `pnpm build`, then `pnpm api:update`.
2. Commit the changed files under `api/` with your change. Their diff is the review of the API.
3. In the pull request, say why. For a removal or a change, say what a person using the old export does now.

A changed export also needs its guide kept current: [getting-started.md](getting-started.md), [agent-integration.md](agent-integration.md), [adapters.md](adapters.md) and [`llms.txt`](../llms.txt).

## Adding a package or an entry point

A new entry point of a covered package is picked up from its `exports` map: run `pnpm api:update`. A package becomes covered when it is added to `STABLE` in `scripts/api-report.mjs` and to the table above.
