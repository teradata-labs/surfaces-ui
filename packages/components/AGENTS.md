# `packages/components`

Agent notes for this folder. The rules that hold everywhere are in the root [AGENTS.md](../../AGENTS.md). What you learn about this folder goes here.

| Path | What it is |
|---|---|
| `packages/components` | React components (see the table below) and `styles.css`. `app-components` (`appComponents.ts`): the components an app places itself, described once as data (`AppComponentDoc`: plain props as JSON Schema, `parts` that take code, `callbacks`, `example`; a part may name one entry of an object prop, `replyActions.help`, switched on alone and written into that prop's JSX as `replyActions={{ help }}`), each checked against its props type by `describeAppComponent<Props>()`; `appComponentMarkdown` and `appComponentCode` write their docs page and JSX. `@surfaces-ui/chat/app-components` holds the chat's four and `@surfaces-ui/devtools/app-components` the dev tools. |

## Rules for every component

- **What a data component says to people is the page's to write.** `Chart`, `DataGrid`, `PivotTable`, `QueryResult`, `Metric`, `Sparkline`, `BulletGraph` and `RowList` take `emptyMessage` (in place of their own text when the query answers with no rows) and `errorMessage` (in place of the engine's error text when it fails), both `DataMessages` and both catalog props (`MESSAGES` in `analytics.ts`). The alert stays `role="alert"` and keeps the engine's text in `data-error` (and `DataGrid` in `onInfo`) for developers; people read only the message.
- Every view of one run passes the same `notBefore` (an ISO time, set when Run is pressed). A backend that keeps results runs the query once for all of them; a later `notBefore` runs it again.
- Errors: a `DataSource` may throw `QueryError` (from `@surfaces-ui/data`) with `code`, `line` and `column`; read any error with `queryErrorInfo` and pass the position to `SqlEditor`.
- SQL generated from a menu is offered (`onUseSql`) or copied; it is never run by the component.
- **What a person does is told to the agent as context.** Every component a person can change takes `onContext` and sends a `ContextNote` (`kind` such as `view.added`, `field.changed`, `filter.changed`, `point.selected`, `file.opened`; `summary`, the sentence the component showed the person; `subject`, the plain data it was about) for each thing they do. A note is not a request: it starts no turn and needs no `action`. In a surface a renderer passes `reportContext`, `SurfaceView` hands it to `onContext(componentId, note)`, and the host keeps the notes and sends them with the agent's next turn as `SurfaceState.activity`, once (`useChat`, `usePageStudio` and the Playground all do; `Chat` also takes `onContext` for a host that wants them as they happen). `turnText` writes them for a model as what the person did since its last reply, oldest first, marked as context and not requests. `reportControls` says where things ended up; a note says what happened on the way. A new interaction is not done until it sends one. Notes carry names and settings, and a value only where the person chose it (a filter's value, the bar they clicked); a file is named, never read.
- A decimal comes back from the engine as its digits without the point. Anything that shows a summarised number reads it with `numericValue(value, type)`, never `Number(value)`.
- **Every control a person can set, an agent can set.** Control state is plain JSON in the catalog: `sorts`, `filters` (`{ column, op, values }`) and `columns` on `DataGrid` and `QueryResult` (plus `view`), and `filters` on `Chart`, `PivotTable`, `Metric`, `Sparkline` and `BulletGraph`. An agent changes them by updating the component; a person can go on changing them by hand. Convert with `filtersFromSpec` and `sortsFromSpec`; filters that do not make sense are shown as a notice in place of the component, never ignored. A new control is not done until its state is a catalog prop, and until its renderer reports a person's changes through `reportControls` in that same prop form (`filtersToSpec`, `sortsToSpec`), so the agent sees them on its next turn (`SurfaceState.controls`).
- Lists that can be long (grid rows, `ObjectBrowser`, `SchemaExplorer`) render only the rows in view and fetch a page at a time. Keep it that way: no component may list a whole catalog or result in the DOM.
- **Every code view MUST use syntax highlighting.** Anywhere code is shown (SQL, JSON, JavaScript or TypeScript, and every other language `highlight` reads: shell, proto, YAML, CSS, HTML) it is drawn by `CodeBlock` (a block; `bare` inside a larger view) or `HighlightedCode` (inline, or inside a box of your own), with its `language` given, so it takes the theme's `--sf-code-*` colours. Never a bare `<pre>` or `<code>` around a query, a JSON value or a snippet, and never JSON pretty-printed into a paragraph. Code a person edits is a `SqlEditor` or a `CodeEditor` with its `language`, never a `<textarea>`. Text whose language nobody named (a tool's answer) is asked of `guessLanguage` and highlighted when it is JSON or SQL. This holds in every package and in the playground, not only here. `codeViews.test.ts` fails on a new bare `<pre>` or a plain box with spell checking off in `components`, `chat`, `devtools` or `spec`; the few it lets through are listed there with why each is not code in a language (a diff, an engine's plan, words). Seen before the rule: `AlertEditor` drew the query it reads in a plain `<pre>`, and the approval card edited its JSON in a text box.
- Components are tested against `memoryDataSource`. A new component needs a test that way, with no server.
- **A component an app places itself is described once.** One that is not a catalog entry (it hosts the catalog, or is placed by the app rather than drawn by an agent) gets an entry in its package's `appComponents.ts` through `describeAppComponent`, and a demo in the playground's `appDemos.tsx`; `pnpm docs:gen` writes its page to `docs/components`, and the playground's Components area draws it under App components.
- jsdom has no layout: give `height` and `rowHeight` in tests, and test chart logic through `buildChartOption`.
- `src/styles.css` is the one stylesheet, written by hand with its comments. `scripts/styles.mjs` publishes it minified (lightningcss) as `dist/styles.css` and, inside `@layer surfaces`, `dist/styles.layer.css`. Its `TARGETS` are the oldest browsers it writes for: the minifier drops a vendor prefix those do not need and adds one they do, so lowering a target is how a prefix comes back, not writing it twice. The playground reads the source file, so only a build shows the minified one.
- **`pnpm check:tokens` holds every stylesheet under `src` to rule 4** (`scripts/check-tokens.mjs`, in CI's `check` job): no hex colour in a value, and no px on margin, padding, gap, inset or border-radius (their longhands too). It lets through 0px and 1px (a hairline), anything inside `var()`, `env()` or `url()`, custom properties, and every other property (a border's width, an outline, a size). A 2px gap, padding or inset is `--sf-space-half`. The 12 declarations left from before the rule (3px and 5px in the preset swatch, 3px corners on a meter and a draft part, the draft pen's -5px, and the width of an icon added to a padding in `calc()`: 14px, 18px, 44px), none of which a token equals, are in `scripts/check-tokens.allow.json` by selector and declaration; a new one fails, and so does an entry whose declaration is gone, so take the entry out with the fix. Colours and sizes written in `.tsx` are not read: the brand mark's own colours are hex on purpose.
- **When a design needs more than the catalog's layout**, there are three steps, in this order: a look's theme with `Masthead` and `SectionHead` (every route, an agent's surface included: [docs/looks.md](../../docs/looks.md)); a custom page in plain HTML, where the masthead, prose and layout are the author's own markup and the components are tags, `<sf-chart>`, `<sf-metric>` ([docs/html-elements.md](../../docs/html-elements.md); a whole file or artifact only, never inside a surface); or, in a React app, your own JSX around the components. Never add raw HTML to a catalog or a surface to get there.

## How components work together

Rules that span more than one component live in the note of the folder that owns them. Read that note before wiring the components together.

| When you are | The rule is in |
|---|---|
| Filtering every view on a page from one list (`FilterBar`, `QueryFilters`, a `Chart` with `select`), or keeping a date relative | [`src/filter`](src/filter/AGENTS.md) |
| Cross-filtering: a click on one chart filtering the other views | [`src/chart`](src/chart/AGENTS.md) |
| Handing tables, columns and files from a browser to a chat or another component (`DataRef`) | [`src/schema`](src/schema/AGENTS.md), [`src/files`](src/files/AGENTS.md) |
| Showing several views of one run of a query (`notBefore`), telling the agent what a person did (`onContext`), or making a control an agent can set | this note, above |
| Building a list of an app's own rows: `DataTable` with `SelectionBar`, `Pagination`, `useConfirm`, `ActionReceipt`, `StatusBadge` | [`src/table`](src/table/AGENTS.md) |
| Giving an item its change, move, resize and remove controls, with one layer on screen | [`src/controls`](src/controls/AGENTS.md) |
| Putting pills, shelves, tiles and a semantic model together (`Explorer`, `ReportBuilder`, `SemanticModelEditor`, `ModelDiagram`, `ModelLineage`) | [`src/explore`](src/explore/AGENTS.md), [`src/model`](src/model/AGENTS.md) |
| Drawing a diagram that pans and zooms | [`src/panzoom`](src/panzoom/AGENTS.md) |
| Letting a catalog surface navigate on its own (`DataSearch`, `ObjectBrowser`, `ObjectDetail`, `RelationshipGraph`) | [`src/discovery`](src/discovery/AGENTS.md) |
| Arranging panels beside each other, or a chat beside a browser | [`src/workspace`](src/workspace/AGENTS.md), [packages/chat](../chat/AGENTS.md) |
| Composing components into a surface or page an agent draws, and binding one component's value to another's | [packages/spec](../spec/AGENTS.md) |

## Components, by folder

Each folder under `src/` has its own `AGENTS.md` with its components and their rules.

| Folder | Components |
|---|---|
| [`src/alert`](src/alert/AGENTS.md) | `AlertsProvider` / `useAlerts`, `AlertList`, `AlertEditor` |
| [`src/analysis`](src/analysis/AGENTS.md) | `CohortGrid`, `MetricTree` |
| [`src/chart`](src/chart/AGENTS.md) | `Chart`, `SmallMultiples`, `Sparkline`, `BulletGraph`, `chartAdvice` |
| [`src/controls`](src/controls/AGENTS.md) | `ResizeHandle`, `SegmentedControl`, `Tabs`, `ConfirmDialog` / `useConfirm`, `StatusBadge`, `Combobox`, `Popover`, `ItemControls` / `standardControls`, `Button`, `Dialog`, `TextField` / `Select`, `Checkbox` / `Switch`, `MenuButton`, `Notice`, `Tooltip`, `ChoiceCards`, `ChipGroup`, `PermissionPrompt`, `ToastProvider` / `useToast`, `Breadcrumbs`, `Accordion` / `AccordionItem`, `Avatar` / `AvatarGroup`, `Calendar` / `DateField`, `DateRangePicker` |
| [`src/data`](src/data/AGENTS.md) | `DataSourceProvider` / `useDataSource`, `useRowWindow` |
| [`src/discovery`](src/discovery/AGENTS.md) | `DiscoveryProvider` / `useDiscovery`, `DataSearch`, `ObjectDetail` / `ColumnProfile`, `CertificationBadge`, `RelationshipGraph`, `ContextBuilder`, `AskData` |
| [`src/editor`](src/editor/AGENTS.md) | `SqlEditor` / `useSqlSchema`, `CodeEditor`, `formatSql` / `formatJson` |
| [`src/explore`](src/explore/AGENTS.md) | `Explorer`, `ReportBuilder`, `SemanticsProvider` / `useSemanticModel` / `SemanticModelEditor`, `ModelLineage`, `ExploreView` |
| [`src/form`](src/form/AGENTS.md) | `Form` |
| [`src/files`](src/files/AGENTS.md) | `FileBrowser` |
| [`src/filter`](src/filter/AGENTS.md) | `FilterBar`, `QueryFilters` |
| [`src/graph`](src/graph/AGENTS.md) | `NodeGraph` |
| [`src/grid`](src/grid/AGENTS.md) | `DataGrid` |
| [`src/history`](src/history/AGENTS.md) | `QueryHistory`, `QueryParameters` |
| [`src/locale`](src/locale/AGENTS.md) | `SurfacesText` |
| [`src/brand`](src/brand/AGENTS.md) | `MovingMark` / `SurfacesMark` |
| [`src/feedback`](src/feedback/AGENTS.md) | `ErrorPage` |
| [`src/lineage`](src/lineage/AGENTS.md) | `ColumnLineage`, `LineageProvider` / `useLineage`, `ColumnLineageView` |
| [`src/loading`](src/loading/AGENTS.md) | `Loading`, `ChartLoader`, `DraftCard`, `WorkingLine` |
| [`src/map`](src/map/AGENTS.md) | `GeoMap` |
| [`src/menu`](src/menu/AGENTS.md) | `useContextMenu` |
| [`src/metric`](src/metric/AGENTS.md) | `Metric` |
| [`src/model`](src/model/AGENTS.md) | `ModelDiagram` |
| [`src/panzoom`](src/panzoom/AGENTS.md) | (shared by the diagrams) |
| [`src/pipeline`](src/pipeline/AGENTS.md) | `PipelineGraph`, `PipelinesProvider` / `PipelineView`, `DatasetReview`, `ChecksPanel`, `IngestWizard`, `RunHistory` / `ExpectationsPanel` / `SchemaDiff` / `StreamMetrics` |
| [`src/pivot`](src/pivot/AGENTS.md) | `PivotTable` |
| [`src/plan`](src/plan/AGENTS.md) | `QueryPlan` |
| [`src/result`](src/result/AGENTS.md) | `QueryResult`, `ExportButton` |
| [`src/review`](src/review/AGENTS.md) | `ActionReceipt`, `AskCard`, `AskPointer`, `PlanReview`, `PiiReview` / `piiHints`, `StepFlow` |
| [`src/profile`](src/profile/AGENTS.md) | `DataProfile`, `BoxPlot`, `CorrelationMatrix`, `TableCompare`, `DataFreshness` |
| [`src/record`](src/record/AGENTS.md) | `RecordForm`, `recordReader` |
| [`src/rows`](src/rows/AGENTS.md) | `RowList` |
| [`src/schema`](src/schema/AGENTS.md) | `ObjectInfo`, `SchemaExplorer`, `ObjectBrowser` |
| [`src/site`](src/site/AGENTS.md) | `Masthead` / `SectionHead`, `Hero` / `Section` / `FeatureGrid` / `DeviceFrame` / `PromptReveal` / `Showcase` / `Footer` / `Media` / `Quote` / `Callout` / `PostCard` / `PostList` |
| [`src/source`](src/source/AGENTS.md) | `SourceList`, `ConnectionBuilder` |
| [`src/table`](src/table/AGENTS.md) | `DataTable`, `SelectionBar`, `Pagination`, `TreeTable` |
| [`src/text`](src/text/AGENTS.md) | `Markdown` / `CodeBlock` / `HighlightedCode`, `DiffView` / `diffLines` / `parseUnifiedDiff` |
| [`src/theme`](src/theme/AGENTS.md) | `ThemeProvider` / `ThemePicker` |
| [`src/workspace`](src/workspace/AGENTS.md) | `Workspace`, `SideNav`, `NavBar` |
- **A data component tells its host when its query fails** (`onError` on `DataMessages`, called once for each failure with the engine's text by `ReportError` in `data/messages.ts`), so a page can show `errorMessage` to the reader and still give the author the reason.
- **Every data component draws a failed query the same way** (`QueryFailure` in `data/QueryFailure.tsx`): a plain sentence (`errorMessage`, else "This could not be loaded."), "Try again", which asks the same query once more (`retry` on `useQueryState` and `useMeasure`, `refresh` on the grid's window, a counted attempt elsewhere), and the engine's text under "What went wrong" (closed when the page wrote the sentence, open when it did not, and left out when the engine gave no text or only the sentence already shown). It is centred where the component would have been, with "Try again" last. It is quiet on purpose, in the page's type and text colour: the reader did nothing wrong. `compact` is for a tile or a line of text. A test reads the sentence from `.sf-failure-line` and the engine's text from `data-error`; never draw an error as red monospace text. A host keeps the engine's text from readers with `<FailureReasons>` around a page (or `hideReason` on one failure, `hideFailureReasons` on the page script's mounts): no "What went wrong" and no `data-error`, while `onError` is still told.
