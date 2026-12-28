# Breaking cleanups worth making before the API is frozen

A proposal, written 28 December 2026. The duplicate names (items 2, 3, 4 and 8) have been dealt with: what was renamed, what was declared once and what was left, with the reason for each, is in [api-stability.md](../api-stability.md). So have the inherited exports (items 1, 7, 8 and 11): `spec` passes on `document` and `runtime` by a list of names, `siteLink` has one home and the icons have no accidental entry point; the five views, the names `components` passes on from `data` and the other names with two homes are as they were, each with its reason on the same page ("Exports are chosen, not inherited"). The unused exports (item 6) are removed from seven packages: `tokens`, `sql`, `engine-duckdb`, `engine-teradata`, `data`, `document` and `runtime` no longer export 102 names that only they used ("No longer exported in 0.15.0" on the same page, from the report in [api-usage](api-usage/README.md)); `components`, `spec` and `chat` are still to do. Nothing else here has been changed. Each item is a break that is free today and costs a major version after 1.0. The evidence is the recorded API in [`api/`](../../api) ([api-stability.md](../api-stability.md)): 13 packages, 31 entry points, 3,544 exported names.

## What was looked for, with counts

| Looked for | Found |
|---|---|
| Names that start with `_` or end in `Internal` | 0 |
| Default exports | 0 |
| Exports marked `@deprecated` | 0 |
| `any` in a signature | 0 |
| `unknown` in a signature | 244 uses in 181 names; most are cell values and JSON, a few have a real type (item 10) |
| Entry points that pass on everything from another package | 2 (item 1) |
| One name declared by two packages with different shapes | 21 (items 1 to 4) |
| One name declared by two packages with the same shape | 8 (item 8) |
| One name exported by two entry points of the same package | 78 (item 7) |
| Types a public signature uses that the entry point does not export | 77 names, listed 109 times (item 5) |
| Helper functions exported from a package's index | 295 in `components`, 151 in `document`, 85 in `data`, 48 in `tokens` (item 6) |
| Constants whose value is part of their type | 86 (item 11) |
| Different names for one idea | `loading` and `busy`, `onPick`, `onChoose` and `onSelect`, `input` and `props` (item 9) |

## The ten or so that matter most

1. **`@surfaces-ui/spec/react` passes on all of `@surfaces-ui/runtime`, then replaces five of its names.** `packages/spec/src/react/index.ts` has `export * from "@surfaces-ui/runtime"` and also exports its own `AppView`, `SurfaceView`, `DeckView`, `ReportView` and `CanvasView` (`app.tsx`, `Surface.tsx`, `deck.tsx`, `report.tsx`, `canvasStage.tsx`). The same five names from `@surfaces-ui/runtime` are different functions. `@surfaces-ui/spec` does the same with `export * from "@surfaces-ui/document"` (`packages/spec/src/index.ts`), so every name added to `document` or `runtime` becomes a promise of `spec` as well, and the report cannot list them. Proposed: name what is passed on, or stop passing it on and say "import documents from `@surfaces-ui/document`".

2. **`MenuButtonProps` and `MenuItem` mean different things in `components` and `chat`.** `components/src/controls/Menu.tsx`: `MenuButtonProps` has `align`, `quiet`, `summary`, an `icon` that is a node, and `MenuItem` is an interface. `chat/src/Menu.tsx`: `MenuButtonProps` has `text`, an `icon` that is a `ChatIconName`, and `MenuItem` is a component. `MenuButton` and `MenuGroup` are declared in both. Proposed: chat uses the menu of `components`, or its own is renamed (`ChatMenuButton`).

3. **`DataPanel` and `DataPanelProps` are two unrelated components.** `spec/src/react/dataPanel.tsx` edits a document's data (`data`, `onData`, `run`); `chat/src/DataPanel.tsx` attaches data to a message (`onAttach`, `domains`, `places`). Proposed: rename one (`DocumentDataPanel`, or `AttachDataPanel`).

4. **Names that collide with a contract type.** A component or interface has the name of a message in `@surfaces-ui/proto`, so a file that needs both must rename one; the reports show it (`Notice as Notice_2`). In `components`: `Notice`, `Metric`, `ColumnLineage`, `ColumnProfile` (components), `Expectation` (interface), and `QueryResult` (a component there, an interface in `data`). In `chat`: `Suggestions`. In `data/conformance`: `Check`, `CheckResult`. In `document`: `Catalog`. In `runtime`: `RunState` (an interface there, an enum in `proto`). In `engine`: `Engine` (an interface there, an enum in `proto`). Also `emptyReport`: a constant in `components` (`explore/report.ts`) and a function in `document` (`report.ts`). Proposed: decide case by case; the components most worth renaming are `ColumnLineage` and `ColumnProfile`, which draw the message of the same name.

5. **77 types are part of a public signature and cannot be imported.** A person cannot write the type of a value they are handed. Examples: `ButtonOwnProps` behind `ButtonProps` (`components/src/controls/Button.tsx`); `ListPanelProps`, which `ConnectorsPanelProps` extends (`chat`); `OperationScopeValue`, the props of `OperationScope` (`runtime`); `ChipShared`, `FieldShared`, `ToggleShared` (`components/src/controls`); `DeckSlideBase` and `ReportBlockBase` (`document`); `Unary`, nine times in `data` (`models.ts`, `library.ts`, `alerts.ts`, `pipelines.ts`, `forms.ts`, `discovery.ts`, `semantic.ts`, `operations.ts`, `datasource.ts`). `ChatIconName` and `ControlIconName` are `keyof typeof PATHS`, which puts each icon's path data into the recorded type (`chat/src/icons.tsx`, `components/src/workspace/icons.tsx`). `@surfaces-ui/data/server` and `/conformance` use `DataSource`, `Forms` and `Operations` without exporting them. Proposed: export each, or inline it; give the two icon names a plain union.

6. **The index of `components` exports 989 names, 295 of them helper functions.** `packages/components/src/index.ts` has 130 `export *` lines, so everything a component file exports is public: `barShare`, `boxPosition`, `cellInk`, `chosenPoints`, `clearerEnd`, `csvRow`, `fillBins`, `flaggedMarks`, `flattenTree`, `foldBreadcrumbs`. After 1.0 none can change its parameters. `document` (151 functions), `data` (85) and `tokens` (48) are built the same way. Proposed: go through the list once and keep what a person outside the package would call; `api/components/index.api.md` is that list.

7. **The same name from two entry points of one package.** `@surfaces-ui/components` and `@surfaces-ui/components/app-components` both export 60 names (every `…Doc` constant and `AppComponentDoc`); `chat` and `chat/app-components` 5; `data` and `data/server` 12 (`OperationError`, `OperationSpec` and the rest); `spec` and `spec/react` 1 (`siteLink`). Proposed: one home for each; the index stops exporting what the smaller entry point is for.

8. **One thing declared in two packages.** `components` re-exports 23 names of `data` (`filtersToSpec`, `parseSortSpecs`, `FILTER_OPS`, `sinceLabel`; `packages/components/src/index.ts`, line 64) and declares its own `messageOf` with the signature `data` has. `Param` is declared in `sql` and in `engine`. `ImageResolver`, `useImageResolver` and `RecordRequest` are declared in `components` and in `runtime`. Proposed: one declaration, imported where it is needed.

9. **Different names for one idea.** A data source is the prop `dataSource` in 42 props interfaces and the parameter `source` in `checkDataSource` (`data/conformance`). Waiting is `loading` on five props and `busy` on four. Choosing is `onSelect` (22), `onPick` (3) and `onChoose` (1); closing is `onClose` (3) and `onDismiss` (1). `chat` has one `ariaLabel` where everything else takes `label`. A component's argument is `input` in 140 components and `props` in 74 (not a break to change, since TypeScript does not compare parameter names, but it shows in every signature). 35 components take an inline object and have no exported props type: `CertificationBadge`, `ChartTable`, `DataNotes`, `HighlightedCode`, `UsageGauge`.

10. **`unknown` where a real type exists.** `directoryPlace(handle: unknown)` takes a `FileSystemDirectoryHandle` (`components/src/files/files.ts`). `buildChartOption` and `buildGraphOption` return `Record<string, unknown>` for an ECharts option. `MapShapes` has `geometry: unknown` for GeoJSON. These may be deliberate, to keep a dependency's types out of the API; if so they are fine as they are.

11. **`@surfaces-ui/icons/icons/index` is an entry point by accident.** The pattern `./icons/*` matches `dist/icons/index.js`, a file that re-exports all 194 icons, which is what `@surfaces-ui/icons` already does. Proposed: keep the file out of the pattern, or out of `dist`.

12. **86 constants carry their value in their type.** `ZOOM_MAX = 2.5`, `CVD_TARGET`, `RADIUS_MAX`: changing the number is a change to the recorded API, and code can depend on the literal. Proposed: accept it for the ones that are a contract, and give the tunable ones the type `number`.

13. **`@surfaces-ui/proto` exports 13 generated file descriptors** (`file_surfaces_v1_query` and the rest) among its 638 names. They are generated code that buf may rename. Proposed: decide whether they are public.

## Not found

No export looks private by its name, nothing is deprecated, there is no default export and no `any`.
