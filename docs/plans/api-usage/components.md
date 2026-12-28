# Who uses each export of `@surfaces-ui/components`

Written 28 December 2026 by `scripts/api-usage.mjs`. A proposal input: nothing here has been removed. How the classes are decided is in [README.md](README.md).

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| component | 128 | 9 | 7 | 12 | 1 | 157 |
| hook | 2 | 9 | 3 | 6 | 5 | 25 |
| function | 2 | 26 | 11 | 227 | 22 | 288 |
| const | 5 | 3 | 4 | 37 | 69 | 118 |
| interface | 231 | 18 | 8 | 45 | 3 | 305 |
| type | 67 | 1 | 1 | 8 | 1 | 78 |
| **All** | **435** | **66** | **34** | **335** | **101** | **971** |

## E: used nowhere (101)

No file but the one that declares each of these imports it.

| Name | Kind | Declared in | Why it may still be meant as public |
|---|---|---|---|
| `ASK_SQL_CHARS` | const, value in its type | `review/AskCard.tsx` | its file also exports 9 names of class A or B |
| `ASK_SQL_LINES` | const, value in its type | `review/AskCard.tsx` | has a doc comment; its file also exports 9 names of class A or B |
| `BoxStats` | interface | `profile/BoxPlot.tsx` | has a doc comment; its file also exports 2 names of class A or B |
| `CONNECTION_LABEL` | const | `source/SourceList.tsx` | its file also exports 2 names of class A or B |
| `ColumnProfile` | component | `discovery/ObjectDetail.tsx` | a component: what it is for is the people who install the package; written in docs/api-stability.md, docs/plan.md, plugins/surfaces-analytics/skills/data-cleaning/SKILL.md; has a doc comment; its file also exports 2 names of class A or B |
| `ColumnProfileProps` | interface | `discovery/ObjectDetail.tsx` | its file also exports 2 names of class A or B |
| `DATE_RANGE_PRESETS` | const | `controls/DateRangePicker.tsx` | its file also exports 6 names of class A or B |
| `DECLARED_BY` | const, value in its type | `explore/SemanticRows.tsx` | nothing found |
| `FILTER_SEGMENTS_LIMIT` | const, value in its type | `filter/FilterSelect.tsx` | its file also exports 5 names of class A or B |
| `FILTER_SELECT_LIMIT` | const, value in its type | `filter/FilterSelect.tsx` | has a doc comment; its file also exports 5 names of class A or B |
| `GRAPH_SERIES_ID` | const, value in its type | `graph/model.ts` | has a doc comment; its file also exports 2 names of class A or B |
| `INFERRED_BY` | const, value in its type | `explore/SemanticRows.tsx` | nothing found |
| `JOIN_KINDS` | const | `model/ModelDiagram.tsx` | its file also exports 8 names of class A or B |
| `LONG_TEXT` | const, value in its type | `record/record.ts` | has a doc comment; its file also exports 4 names of class A or B |
| `MAX_OPEN_ROWS` | const, value in its type | `workspace/layout.ts` | has a doc comment; its file also exports 7 names of class A or B |
| `NAVBAR_NARROW` | const, value in its type | `workspace/NavBar.tsx` | has a doc comment; its file also exports 2 names of class A or B |
| `ORDER_COLUMN` | const, value in its type | `chart/Chart.tsx` | its file also exports 6 names of class A or B |
| `PivotModel` | interface | `pivot/PivotTable.tsx` | its file also exports 4 names of class A or B |
| `QUICK_RANGES` | const | `filter/FilterBar.tsx` | has a doc comment; its file also exports 2 names of class A or B |
| `ROW_LIST_PAGE_MAX` | const, value in its type | `rows/RowList.tsx` | has a doc comment; its file also exports 3 names of class A or B |
| `SIDENAV_NARROW` | const, value in its type | `workspace/SideNav.tsx` | written in docs/releases/0.1.0.md; has a doc comment; its file also exports 4 names of class A or B |
| `TreeLine` | type | `table/TreeTable.tsx` | has a doc comment; its file also exports 4 names of class A or B |
| `accordionDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `aggregateLabel` | helper | `explore/SemanticModelEditor.tsx` | has a doc comment; its file also exports 2 names of class A or B |
| `askSettledText` | helper | `review/AskCard.tsx` | has a doc comment; its file also exports 9 names of class A or B |
| `avatarDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `boxPlotDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `breadcrumbsDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `buttonDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `certificationBadgeDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `chartLoaderDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `checkboxDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `checksPanelDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `chipGroupDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `choiceCardsDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `codeEditorDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `comboboxDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `confirmDialogDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `connectionBuilderDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `correlationMatrixDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `credentialText` | helper | `source/SourceList.tsx` | has a doc comment; its file also exports 2 names of class A or B |
| `csvHeader` | helper | `data/export.ts` | has a doc comment; its file also exports 1 names of class A or B |
| `csvRow` | helper | `data/export.ts` | has a doc comment; its file also exports 1 names of class A or B |
| `dataFreshnessDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `dataProfileDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `dataTableDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `dateRangePickerDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `diagramJoins` | helper | `explore/SemanticRows.tsx` | has a doc comment |
| `dialogDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `diffViewDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `directoryPlace` | helper | `files/files.ts` | has a doc comment; its file also exports 4 names of class A or B |
| `draftCardDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `errorPageDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `exportButtonDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `failingRowsSql` | helper | `pipeline/PipelineView.tsx` | written in plugins/surfaces-analytics/skills/data-transformations/SKILL.md; has a doc comment; its file also exports 5 names of class A or B |
| `geoMapDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `joinFrom` | helper | `model/ModelDiagram.tsx` | has a doc comment; its file also exports 8 names of class A or B |
| `loadingDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `menuButtonDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `modelByline` | helper | `explore/semantic.ts` | has a doc comment; its file also exports 3 names of class A or B |
| `modelLineageDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `movingMarkDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `navBarDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `normalizeChartSettings` | helper | `explore/model.ts` | has a doc comment; its file also exports 8 names of class A or B |
| `noticeDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `objectInfoDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `operatorsFor` | helper | `filter/FilterBar.tsx` | has a doc comment; its file also exports 2 names of class A or B |
| `paginationDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `parseThemeState` | helper | `theme/ThemeProvider.tsx` | has a doc comment; its file also exports 6 names of class A or B |
| `permissionPromptDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `pivotModel` | helper | `pivot/PivotTable.tsx` | has a doc comment; its file also exports 4 names of class A or B |
| `popoverDoc` | const | `appComponents.ts` | has a doc comment; its file also exports 4 names of class A or B |
| `queryHistoryDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `queryParametersDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `resizeHandleDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `rowsFromDiagram` | helper | `explore/SemanticRows.tsx` | has a doc comment |
| `runEvent` | helper | `pipeline/PipelineView.tsx` | has a doc comment; its file also exports 5 names of class A or B |
| `runRow` | helper | `pipeline/PipelineView.tsx` | has a doc comment; its file also exports 5 names of class A or B |
| `sameDefinition` | helper | `explore/semantic.ts` | has a doc comment; its file also exports 3 names of class A or B |
| `segmentedControlDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `selectDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `selectionBarDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `smallMultiplesDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `statusBadgeDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `switchDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `tableCompareDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `textFieldDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `themePickerDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `toContextPack` | helper | `discovery/ContextBuilder.tsx` | has a doc comment; its file also exports 7 names of class A or B |
| `toastProviderDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `today` | helper | `controls/Calendar.tsx` | written in docs/recipes/storefront.md, plugins/surfaces-analytics/skills/artifact-pages/reference/catalog.md, plugins/surfaces-documents/skills/document-artifacts/reference/catalog.md; has a doc comment |
| `tooltipDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `treeLines` | helper | `table/TreeTable.tsx` | has a doc comment; its file also exports 4 names of class A or B |
| `treeTableDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |
| `useAlerts` | hook | `alert/Alerts.tsx` | a hook: what it is for is the people who install the package; its file also exports 8 names of class A or B |
| `useFurnitureLayout` | hook | `site/Furniture.tsx` | a hook: what it is for is the people who install the package; has a doc comment; its file also exports 6 names of class A or B |
| `useLineage` | hook | `lineage/ColumnLineageView.tsx` | a hook: what it is for is the people who install the package; has a doc comment; its file also exports 3 names of class A or B |
| `useMapShapes` | hook | `map/GeoMap.tsx` | a hook: what it is for is the people who install the package; has a doc comment; its file also exports 3 names of class A or B |
| `useOptionalForms` | hook | `form/Form.tsx` | a hook: what it is for is the people who install the package; its file also exports 9 names of class A or B |
| `weekStart` | helper | `controls/Calendar.tsx` | has a doc comment |
| `workingLineDoc` | const | `appComponents.ts` | its file also exports 4 names of class A or B |

## D: used only inside the package (335)

Every importer is a file of this package (its tests among them).

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `AGGREGATE_FUNCTIONS` | const | `chart/Chart.tsx` | analysis/CohortGrid.tsx, analysis/MetricTree.tsx, explore/model.ts and 4 more | has a doc comment; its file also exports 6 names of class A or B |
| `CODE_LANGUAGES` | const | `editor/languageNames.ts` | appComponents.ts, editor/editor.test.tsx | its file also exports 1 names of class A or B |
| `CONTROLS_HOST` | const, value in its type | `controls/ItemControls.tsx` | controls/ItemControls.test.tsx, explore/SemanticModelEditor.tsx, table/DataTable.tsx | has a doc comment; its file also exports 8 names of class A or B |
| `Calendar` | component | `controls/Calendar.tsx` | controls/DateRangePicker.tsx, controls/TimeField.test.tsx, map/NextBatch.test.tsx | a component: what it is for is the people who install the package; written in docs/releases/0.10.0.md, llms.txt; has a doc comment |
| `CalendarProps` (by signature) | interface | `controls/Calendar.tsx` |  | the signature of `Calendar` uses it |
| `CalendarRange` (by signature) | interface | `controls/Calendar.tsx` |  | the signature of `pickDay` uses it; has a doc comment |
| `ChartBandColumns` (by signature) | interface | `chart/option.ts` |  | the signature of `ChartOptionInput` uses it; has a doc comment; its file also exports 7 names of class A or B |
| `ChartOptionInput` | interface | `chart/option.ts` | chart/Chart.tsx | its file also exports 7 names of class A or B |
| `ChartQueryInput` (by signature) | type | `chart/Chart.tsx` |  | the signature of `buildChartQuery` uses it; its file also exports 6 names of class A or B |
| `ChartSpecSeries` (by signature) | interface | `chart/option.ts` |  | the signature of `ChartOptionInput` uses it; its file also exports 7 names of class A or B |
| `ChartTable` | component | `chart/Chart.tsx` | chart/table.test.tsx | a component: what it is for is the people who install the package; has a doc comment; its file also exports 6 names of class A or B |
| `CohortRow` (by signature) | interface | `analysis/CohortGrid.tsx` |  | the signature of `cohortAverage` uses it; has a doc comment; its file also exports 2 names of class A or B |
| `ColumnSummary` | interface | `profile/profile.ts` | profile/DataProfile.tsx | has a doc comment |
| `ComparedRow` (by signature) | interface | `profile/TableCompare.tsx` |  | the signature of `compareRows` uses it; its file also exports 2 names of class A or B |
| `ConnectionPlan` (by signature) | interface | `source/ConnectionBuilder.tsx` |  | the signature of `connectionPlan` uses it; its file also exports 7 names of class A or B |
| `DATA_REFS_MIME` | const, value in its type | `schema/refs.ts` | files/FileBrowser.test.tsx | has a doc comment; its file also exports 6 names of class A or B |
| `DataNotes` | component | `data/DataNotes.tsx` | chart/BulletGraph.tsx, chart/Sparkline.tsx, grid/DataGrid.tsx and 2 more | a component: what it is for is the people who install the package; written in docs/releases/0.3.0.md; has a doc comment |
| `DateField` | component | `controls/Calendar.tsx` | filter/FilterBar.tsx, form/Form.tsx | a component: what it is for is the people who install the package; written in docs/releases/0.10.0.md, llms.txt; has a doc comment |
| `DateFieldProps` (by signature) | interface | `controls/Calendar.tsx` |  | the signature of `DateField` uses it |
| `DistributionOptions` (by signature) | interface | `profile/profile.ts` |  | the signature of `distributionQuery` uses it |
| `DistributionPart` | interface | `profile/profile.ts` | profile/DataProfile.tsx | has a doc comment |
| `DistributionPlan` (by signature) | type | `profile/profile.ts` |  | the signature of `distributionQuery` uses it; has a doc comment |
| `ExploreChart` (by signature) | interface | `explore/model.ts` |  | the signature of `exploreChart` uses it; its file also exports 8 names of class A or B |
| `ExploreView` | component | `explore/Explorer.tsx` | explore/ReportBuilder.tsx | a component: what it is for is the people who install the package; has a doc comment; its file also exports 2 names of class A or B |
| `ExploreViewProps` (by signature) | interface | `explore/Explorer.tsx` |  | the signature of `ExploreView` uses it; its file also exports 2 names of class A or B |
| `ExportOptions` (by signature) | interface | `data/export.ts` |  | the signature of `exportCsv` uses it; its file also exports 1 names of class A or B |
| `ExportResult` (by signature) | interface | `data/export.ts` |  | the signature of `exportCsv` uses it; its file also exports 1 names of class A or B |
| `FIT_PADDING` | const, value in its type | `panzoom/usePanZoom.tsx` | lineage/ColumnLineage.tsx, pipeline/Pipeline.tsx | has a doc comment |
| `FORMAT_LABEL` | const | `discovery/shared.tsx` | discovery/DataSearch.tsx, discovery/ObjectDetail.tsx | its file also exports 6 names of class A or B |
| `FUNNEL_NAMES` | const, value in its type | `chart/option.ts` | chart/Chart.tsx | has a doc comment; its file also exports 7 names of class A or B |
| `FlaggedMark` (by signature) | interface | `chart/option.ts` |  | the signature of `flaggedMarks` uses it; has a doc comment; its file also exports 7 names of class A or B |
| `FlatTreeRow` (by signature) | interface | `table/TreeTable.tsx` |  | the signature of `flattenTree` uses it; its file also exports 4 names of class A or B |
| `FormattedCell` (by signature) | interface | `data/format.ts` |  | the signature of `displayCell` uses it; its file also exports 1 names of class A or B |
| `FreshnessState` (by signature) | type | `profile/Freshness.tsx` |  | the signature of `freshnessState` uses it; its file also exports 2 names of class A or B |
| `GRAPH_NODE_LIMIT` | const, value in its type | `graph/model.ts` | graph/NodeGraph.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `GraphOptionInput` (by signature) | interface | `graph/model.ts` |  | the signature of `buildGraphOption` uses it; its file also exports 2 names of class A or B |
| `IDENTITY` | const | `panzoom/usePanZoom.tsx` | panzoom/usePanZoom.test.tsx | nothing found |
| `IngestPlan` (by signature) | interface | `pipeline/IngestWizard.tsx` |  | the signature of `ingestPlan` uses it; its file also exports 5 names of class A or B |
| `JoinCheck` (by signature) | type | `model/ModelDiagram.tsx` |  | the signature of `checkJoin` uses it; its file also exports 8 names of class A or B |
| `JoinShape` (by signature) | type | `model/ModelDiagram.tsx` |  | the signature of `joinShape` uses it; has a doc comment; its file also exports 8 names of class A or B |
| `LINEAGE_DIRECTIONS` | const | `lineage/ColumnLineage.tsx` | lineage/ColumnLineageView.tsx | has a doc comment; its file also exports 7 names of class A or B |
| `LOADER_CHARTS` | const | `loading/ChartArt.tsx` | loading/Loading.test.tsx, loading/Loading.tsx | has a doc comment; its file also exports 1 names of class A or B |
| `LineageLayout` (by signature) | interface | `lineage/ColumnLineage.tsx` |  | the signature of `layoutLineage` uses it; its file also exports 7 names of class A or B |
| `MAX_COLUMNS` | const, value in its type | `workspace/layout.ts` | workspace/Workspace.tsx, workspace/layout.test.ts | its file also exports 7 names of class A or B |
| `MAX_ROWS` | const, value in its type | `workspace/layout.ts` | workspace/Workspace.tsx | written in docs/recipes/approval-before-sql.md; its file also exports 7 names of class A or B |
| `MAX_TILES` | const, value in its type | `explore/report.ts` | explore/ReportBuilder.tsx | its file also exports 2 names of class A or B |
| `MIN_SHARE` | const, value in its type | `workspace/layout.ts` | workspace/layout.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `MapRow` (by signature) | interface | `map/GeoMap.tsx` |  | the signature of `buildMapOption` uses it; its file also exports 3 names of class A or B |
| `MeasureQuery` (by signature) | interface | `metric/useMeasure.ts` |  | the signature of `useMeasure` uses it |
| `MeasureState` (by signature) | interface | `metric/useMeasure.ts` |  | the signature of `useMeasure` uses it |
| `MetricChange` | component | `metric/Metric.tsx` | analysis/MetricTree.tsx | a component: what it is for is the people who install the package; has a doc comment; its file also exports 3 names of class A or B |
| `ORIGIN_LABEL` | const | `discovery/shared.tsx` | discovery/ObjectDetail.tsx | its file also exports 6 names of class A or B |
| `PAN_STEP` | const, value in its type | `panzoom/usePanZoom.tsx` | panzoom/usePanZoom.test.tsx | has a doc comment |
| `PII_ACTION_LABELS` | const | `review/pii.ts` | review/PiiReview.tsx | its file also exports 2 names of class A or B |
| `PII_DEFAULT_ACTION` | const | `review/pii.ts` | review/PiiReview.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `PII_LABELS` | const | `review/pii.ts` | review/PiiReview.tsx | its file also exports 2 names of class A or B |
| `PROMPT_REVEAL_TIMING` | const, value in its type | `site/Site.tsx` | site/Site.test.tsx | has a doc comment; its file also exports 31 names of class A or B |
| `PanZoom` (by signature) | interface | `panzoom/usePanZoom.tsx` |  | the signature of `PanZoomControls` uses it |
| `PanZoomControls` | component | `panzoom/usePanZoom.tsx` | lineage/ColumnLineage.tsx, model/ModelDiagram.tsx, pipeline/Pipeline.tsx | a component: what it is for is the people who install the package; has a doc comment |
| `PanZoomLimits` (by signature) | interface | `panzoom/usePanZoom.tsx` |  | the signature of `clampZoom` uses it |
| `PanZoomOptions` (by signature) | interface | `panzoom/usePanZoom.tsx` |  | the signature of `usePanZoom` uses it |
| `PanZoomView` (by signature) | interface | `panzoom/usePanZoom.tsx` |  | the signature of `IDENTITY` uses it; has a doc comment |
| `PillEditor` | component | `explore/Explorer.tsx` | explore/SemanticModelEditor.tsx | a component: what it is for is the people who install the package; has a doc comment; its file also exports 2 names of class A or B |
| `PipelineLayout` (by signature) | interface | `pipeline/Pipeline.tsx` |  | the signature of `layoutPipeline` uses it; its file also exports 21 names of class A or B |
| `PlacedNode` (by signature) | interface | `analysis/MetricTree.tsx` |  | the signature of `placeNodes` uses it; has a doc comment; its file also exports 3 names of class A or B |
| `PlanNode` (by signature) | interface | `plan/QueryPlan.tsx` |  | the signature of `parsePlan` uses it; has a doc comment; its file also exports 2 names of class A or B |
| `ProfileColumn` (by signature) | interface | `profile/profile.ts` |  | the signature of `ColumnSummary` uses it |
| `ProfileKind` (by signature) | type | `profile/profile.ts` |  | the signature of `profileKind` uses it; has a doc comment |
| `ProfileSummary` | interface | `profile/profile.ts` | profile/DataProfile.tsx | nothing found |
| `QualityStanding` (by signature) | interface | `pipeline/Quality.tsx` |  | the signature of `qualityStanding` uses it; has a doc comment; its file also exports 7 names of class A or B |
| `QualityState` (by signature) | type | `pipeline/Quality.tsx` |  | the signature of `QualityStanding` uses it; its file also exports 7 names of class A or B |
| `QueryFailure` | component | `data/QueryFailure.tsx` | analysis/CohortGrid.tsx, analysis/MetricTree.tsx, chart/BulletGraph.tsx and 12 more | a component: what it is for is the people who install the package; written in docs/releases/0.14.0.md; has a doc comment; its file also exports 1 names of class A or B |
| `QueryFailureProps` (by signature) | interface | `data/QueryFailure.tsx` |  | the signature of `QueryFailure` uses it; its file also exports 1 names of class A or B |
| `QueryHistoryShow` (by signature) | type | `history/QueryHistory.tsx` |  | the signature of `filterRuns` uses it; its file also exports 3 names of class A or B |
| `ROW_LIST_MAX` | const, value in its type | `rows/RowList.tsx` | rows/RowList.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `RecordPlan` (by signature) | interface | `record/record.ts` |  | the signature of `recordPlan` uses it; its file also exports 4 names of class A or B |
| `RecordSave` (by signature) | interface | `record/record.ts` |  | the signature of `recordSave` uses it; its file also exports 4 names of class A or B |
| `ReportError` | function | `data/messages.ts` | data/QueryFailure.tsx | has a doc comment; its file also exports 1 names of class A or B |
| `ResizeBounds` | interface | `controls/resize.ts` | controls/ResizeHandle.tsx | has a doc comment; its file also exports 1 names of class A or B |
| `RowWindow` (by signature) | interface | `data/useRowWindow.ts` |  | the signature of `useRowWindow` uses it; its file also exports 5 names of class A or B |
| `RowWindowOptions` (by signature) | interface | `data/useRowWindow.ts` |  | the signature of `useRowWindow` uses it; its file also exports 5 names of class A or B |
| `RowWindowQuery` (by signature) | interface | `data/useRowWindow.ts` |  | the signature of `useRowWindow` uses it; has a doc comment; its file also exports 5 names of class A or B |
| `SCHEMA_REF_MIME` | const, value in its type | `schema/SchemaExplorer.tsx` | discovery/ContextBuilder.tsx, model/ModelDiagram.test.tsx, model/ModelDiagram.tsx and 3 more | has a doc comment; its file also exports 3 names of class A or B |
| `SEARCH_DELAY_MS` | const, value in its type | `filter/FilterSearch.tsx` | filter/FilterSearch.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `SIDENAV_CLOSE_AFTER` | const, value in its type | `workspace/SideNav.tsx` | workspace/SideNav.test.tsx | its file also exports 4 names of class A or B |
| `SIDENAV_OPEN_AFTER` | const, value in its type | `workspace/SideNav.tsx` | workspace/SideNav.test.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `SemanticRows` | component | `explore/SemanticRows.tsx` | explore/SemanticModelEditor.tsx | a component: what it is for is the people who install the package; has a doc comment |
| `SemanticRowsProps` (by signature) | interface | `explore/SemanticRows.tsx` |  | the signature of `SemanticRows` uses it |
| `Size` (by signature) | interface | `panzoom/usePanZoom.tsx` |  | the signature of `clampPan` uses it; written in docs/recipes/compute-setup.md |
| `SurfacesMark` | component | `brand/SurfacesMark.tsx` | brand/MovingMark.tsx | a component: what it is for is the people who install the package; written in docs/releases/0.7.0.md; has a doc comment; `@surfaces-ui/components/brand` is its only home |
| `TIME_GRAINS` | const | `chart/Chart.tsx` | analysis/CohortGrid.tsx, explore/model.ts, metric/useMeasure.ts and 1 more | has a doc comment; its file also exports 6 names of class A or B |
| `TOUCH_HOLD_MS` | const, value in its type | `explore/Explorer.tsx` | explore/Explorer.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `ThemeContext` | const | `theme/ThemeProvider.tsx` | site/Furniture.tsx | its file also exports 6 names of class A or B |
| `TimeField` | component | `controls/TimeField.tsx` | controls/TimeField.test.tsx, form/Form.tsx | a component: what it is for is the people who install the package; written in docs/releases/0.10.0.md, llms.txt; has a doc comment |
| `TimeFieldProps` (by signature) | interface | `controls/TimeField.tsx` |  | the signature of `TimeField` uses it |
| `ZOOM_MAX` | const, value in its type | `panzoom/usePanZoom.tsx` | panzoom/usePanZoom.test.tsx | nothing found |
| `ZOOM_MIN` | const, value in its type | `panzoom/usePanZoom.tsx` | panzoom/usePanZoom.test.tsx | nothing found |
| `ZOOM_STEP` | const, value in its type | `panzoom/usePanZoom.tsx` | panzoom/usePanZoom.test.tsx | has a doc comment |
| `addDays` | helper | `controls/Calendar.tsx` | controls/DateRangePicker.tsx, map/NextBatch.test.tsx | has a doc comment |
| `addMonths` | helper | `controls/Calendar.tsx` | map/NextBatch.test.tsx | has a doc comment |
| `addToShelf` | helper | `explore/model.ts` | explore/Explorer.tsx, explore/chart-settings.test.ts, explore/model.test.ts | has a doc comment; its file also exports 8 names of class A or B |
| `agoText` | helper | `profile/Freshness.tsx` | profile/Spread.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `alertDraftFromRule` | helper | `alert/Alerts.tsx` | alert/Alerts.test.tsx | has a doc comment; its file also exports 8 names of class A or B |
| `alertRuleFromDraft` | helper | `alert/Alerts.tsx` | alert/Alerts.test.tsx | has a doc comment; its file also exports 8 names of class A or B |
| `alertRuleText` | helper | `alert/Alerts.tsx` | alert/Alerts.test.tsx | has a doc comment; its file also exports 8 names of class A or B |
| `arrangeColumns` | helper | `grid/DataGrid.tsx` | grid/columns.test.tsx, grid/upgrades.test.tsx | has a doc comment; its file also exports 5 names of class A or B |
| `avatarTint` | helper | `controls/Avatar.tsx` | controls/Navigation.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `axisFormatter` | helper | `chart/option.ts` | chart/option.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `axisNumber` | helper | `chart/option.ts` | chart/Chart.tsx, chart/option.test.ts | its file also exports 7 names of class A or B |
| `axisNumberShort` | helper | `chart/option.ts` | chart/Chart.tsx | has a doc comment; its file also exports 7 names of class A or B |
| `bandMeasures` | helper | `chart/Chart.tsx` | chart/option.test.ts | has a doc comment; its file also exports 6 names of class A or B |
| `barShare` | helper | `grid/rules.ts` | grid/DataGrid.tsx, grid/upgrades.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `boxPosition` | helper | `profile/BoxPlot.tsx` | profile/Spread.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `buildChartOption` | helper | `chart/option.ts` | chart/Chart.tsx, chart/calendar.test.ts, chart/few.test.tsx and 3 more | has a doc comment; its file also exports 7 names of class A or B |
| `buildChartQuery` | helper | `chart/Chart.tsx` | chart/SmallMultiples.tsx, chart/calls.test.ts, chart/few.test.tsx and 3 more | has a doc comment; its file also exports 6 names of class A or B |
| `buildGraphOption` | helper | `graph/model.ts` | graph/NodeGraph.tsx, graph/graph.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `buildMapOption` | helper | `map/GeoMap.tsx` | map/NextBatch.test.tsx | its file also exports 3 names of class A or B |
| `buildPivotQuery` | helper | `pivot/PivotTable.tsx` | pivot/PivotTable.test.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `bulletBand` | helper | `chart/BulletGraph.tsx` | chart/few.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `canDrawBand` | helper | `chart/option.ts` | chart/Chart.tsx, chart/option.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `canPromote` | helper | `explore/semantic.ts` | explore/Explorer.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `canTurnSideways` | helper | `chart/option.ts` | explore/model.ts | has a doc comment; its file also exports 7 names of class A or B |
| `categoriesBySize` | helper | `chart/option.ts` | chart/few.test.tsx | has a doc comment; its file also exports 7 names of class A or B |
| `categoryName` | helper | `chart/option.ts` | chart/Chart.tsx, chart/option.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `cellInk` | helper | `chart/option.ts` | chart/option.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `cellRule` | helper | `grid/rules.ts` | grid/DataGrid.tsx, grid/upgrades.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `certificationText` | helper | `discovery/shared.tsx` | discovery/ObjectDetail.tsx | has a doc comment; its file also exports 6 names of class A or B |
| `chartSort` | helper | `chart/Chart.tsx` | chart/other.test.ts | has a doc comment; its file also exports 6 names of class A or B |
| `chartValue` | helper | `data/format.ts` | analysis/CohortGrid.tsx, chart/Chart.tsx, data/format.test.ts | has a doc comment; its file also exports 1 names of class A or B |
| `checkJoin` | helper | `model/ModelDiagram.tsx` | model/ModelDiagram.test.tsx | has a doc comment; its file also exports 8 names of class A or B |
| `checkOutcomes` | helper | `pipeline/PipelineView.tsx` | pipeline/DatasetReview.test.tsx, pipeline/external.test.tsx | has a doc comment; its file also exports 5 names of class A or B |
| `checkText` | helper | `pipeline/DatasetReview.tsx` | pipeline/DatasetReview.test.tsx, pipeline/PipelineView.tsx, pipeline/Quality.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `chosenPoints` | helper | `chart/option.ts` | chart/Chart.tsx, chart/option.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `clampPan` | helper | `panzoom/usePanZoom.tsx` | panzoom/usePanZoom.test.tsx | has a doc comment |
| `clampResize` | helper | `controls/resize.ts` | controls/ResizeHandle.test.tsx | written in docs/releases/0.2.0.md, llms.txt; has a doc comment; its file also exports 1 names of class A or B |
| `clampZoom` | helper | `panzoom/usePanZoom.tsx` | panzoom/usePanZoom.test.tsx | nothing found |
| `clearerEnd` | helper | `chart/option.ts` | chart/option.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `codeLanguageOf` | helper | `editor/languageNames.ts` | editor/editor.test.tsx | written in docs/releases/0.10.0.md, llms.txt; has a doc comment; its file also exports 1 names of class A or B |
| `cohortAverage` | helper | `analysis/CohortGrid.tsx` | analysis/analysis.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `cohortRows` | helper | `analysis/CohortGrid.tsx` | analysis/analysis.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `cohortShare` | helper | `analysis/CohortGrid.tsx` | analysis/analysis.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `collapsePanel` | helper | `workspace/layout.ts` | workspace/Workspace.tsx, workspace/layout.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `compactCount` | const | `discovery/shared.tsx` | discovery/DataSearch.tsx | has a doc comment; its file also exports 6 names of class A or B |
| `compareRows` | helper | `profile/TableCompare.tsx` | profile/Spread.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `connected` | helper | `model/ModelDiagram.tsx` | model/ModelDiagram.test.tsx | written in docs/agent-integration.md, docs/html-elements.md, docs/releases/0.10.0.md and 9 more; has a doc comment; its file also exports 8 names of class A or B |
| `connectionPlan` | helper | `source/ConnectionBuilder.tsx` | source/source.test.tsx | written in plugins/surfaces-analytics/skills/connect-and-onboard/SKILL.md; has a doc comment; its file also exports 7 names of class A or B |
| `copyText` | helper | `menu/ContextMenu.tsx` | files/FileBrowser.tsx, grid/DataGrid.tsx, result/QueryResult.tsx and 2 more | has a doc comment; its file also exports 3 names of class A or B |
| `correlation` | helper | `profile/Correlation.tsx` | profile/Spread.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `correlationStrength` | helper | `profile/Correlation.tsx` | profile/Spread.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `csvField` | helper | `data/export.ts` | result/tools.test.tsx | has a doc comment; its file also exports 1 names of class A or B |
| `dataNotes` | helper | `data/DataNotes.tsx` | chart/Chart.tsx, grid/DataGrid.tsx, metric/Metric.tsx and 3 more | has a doc comment |
| `datasetChanges` | helper | `pipeline/DatasetReview.tsx` | pipeline/DatasetReview.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `dateFormat` | helper | `locale/locale.ts` | alert/Alerts.tsx, chart/calendar.ts, controls/Calendar.tsx and 7 more | has a doc comment; its file also exports 4 names of class A or B |
| `dateRangeProblem` | helper | `controls/DateRangePicker.tsx` | map/NextBatch.test.tsx | has a doc comment; its file also exports 6 names of class A or B |
| `dateRangeText` | helper | `controls/DateRangePicker.tsx` | map/NextBatch.test.tsx | has a doc comment; its file also exports 6 names of class A or B |
| `defaultResizeStep` | helper | `controls/resize.ts` | controls/ResizeHandle.test.tsx, controls/ResizeHandle.tsx | written in docs/releases/0.2.0.md; has a doc comment; its file also exports 1 names of class A or B |
| `diffLines` | helper | `text/DiffView.tsx` | text/DiffView.test.tsx | written in docs/releases/0.9.0.md; has a doc comment; its file also exports 3 names of class A or B |
| `displayCell` | helper | `data/format.ts` | grid/DataGrid.tsx | has a doc comment; its file also exports 1 names of class A or B |
| `distributionQuery` | helper | `profile/profile.ts` | profile/DataProfile.tsx | has a doc comment |
| `downloadBlob` | helper | `data/export.ts` | result/ExportButton.tsx, result/QueryResult.tsx | has a doc comment; its file also exports 1 names of class A or B |
| `draftState` | helper | `explore/report.ts` | explore/ReportBuilder.tsx, explore/chart-settings.test.ts, explore/report.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `draftWith` | helper | `record/record.ts` | record/RecordForm.test.tsx, record/RecordForm.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `dragResize` | helper | `controls/resize.ts` | controls/ResizeHandle.test.tsx, controls/ResizeHandle.tsx | written in docs/releases/0.2.0.md, llms.txt; has a doc comment; its file also exports 1 names of class A or B |
| `drawnShape` | helper | `chart/Chart.tsx` | chart/few.test.tsx, chart/other.test.ts | written in docs/releases/0.3.0.md; has a doc comment; its file also exports 6 names of class A or B |
| `durationText` | helper | `pipeline/Pipeline.tsx` | pipeline/Pipeline.test.tsx | has a doc comment; its file also exports 21 names of class A or B |
| `editTile` | helper | `explore/report.ts` | explore/ReportBuilder.tsx, explore/chart-settings.test.ts, explore/report.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `emptyExplore` | const | `explore/model.ts` | explore/Explorer.tsx | its file also exports 8 names of class A or B |
| `emptyReportState` | const | `explore/report.ts` | explore/ReportBuilder.tsx | written in docs/api-stability.md; its file also exports 2 names of class A or B |
| `evenFormatter` | helper | `chart/option.ts` | chart/option.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `exploreChart` | helper | `explore/model.ts` | explore/Explorer.tsx, explore/chart-settings.test.ts, explore/model.test.ts | written in docs/releases/0.2.0.md; has a doc comment; its file also exports 8 names of class A or B |
| `exploreQuery` | helper | `explore/model.ts` | explore/Explorer.tsx, explore/model.test.ts | has a doc comment; its file also exports 8 names of class A or B |
| `exploreReading` | helper | `explore/Explorer.tsx` | explore/ReportBuilder.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `exportCsv` | helper | `data/export.ts` | result/ExportButton.tsx, result/QueryResult.tsx, result/tools.test.tsx | written in plugins/surfaces-analytics/skills/personal-data/SKILL.md; has a doc comment; its file also exports 1 names of class A or B |
| `fieldNamed` | helper | `explore/semantic.ts` | explore/SemanticModelEditor.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `fieldSpec` | helper | `record/record.ts` | record/RecordForm.test.tsx, record/RecordForm.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `fileFormatByName` | helper | `files/files.ts` | files/FileBrowser.test.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `fileRef` | helper | `files/files.ts` | files/FileBrowser.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `fillBins` | helper | `profile/profile.ts` | profile/DataProfile.test.tsx, profile/DataProfile.tsx | has a doc comment |
| `filterRuns` | helper | `history/QueryHistory.tsx` | history/QueryHistory.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `findParameters` | helper | `history/QueryParameters.tsx` | history/QueryHistory.test.tsx | written in docs/releases/0.10.0.md; has a doc comment; its file also exports 5 names of class A or B |
| `fitView` | helper | `panzoom/usePanZoom.tsx` | lineage/ColumnLineage.tsx, panzoom/usePanZoom.test.tsx, pipeline/Pipeline.tsx | has a doc comment |
| `flaggedMarks` | helper | `chart/option.ts` | chart/Chart.tsx, chart/option.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `flattenTree` | helper | `table/TreeTable.tsx` | map/NextBatch.test.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `flipJoin` | helper | `model/ModelDiagram.tsx` | model/ModelDiagram.test.tsx | has a doc comment; its file also exports 8 names of class A or B |
| `foldBreadcrumbs` | helper | `controls/Breadcrumbs.tsx` | controls/Navigation.test.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `formatCell` | helper | `data/format.ts` | analysis/CohortGrid.tsx, chart/SmallMultiples.tsx, data/export.ts and 10 more | has a doc comment; its file also exports 1 names of class A or B |
| `formatCellAs` | helper | `data/format.ts` | grid/DataGrid.tsx, result/tools.test.tsx | has a doc comment; its file also exports 1 names of class A or B |
| `formatJson` | helper | `editor/format.ts` | editor/editor.test.tsx | written in docs/releases/0.10.0.md, llms.txt; has a doc comment; its file also exports 1 names of class A or B |
| `formatTime` | helper | `controls/time.ts` | controls/TimeField.tsx, controls/time.test.ts | written in docs/releases/0.10.0.md; has a doc comment |
| `freshnessState` | helper | `profile/Freshness.tsx` | profile/Spread.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `fullCount` | const | `discovery/shared.tsx` | discovery/ContextBuilder.tsx, discovery/ObjectDetail.tsx | has a doc comment; its file also exports 6 names of class A or B |
| `getLocale` | helper | `locale/locale.ts` | controls/Calendar.tsx, controls/time.ts, locale/locale.test.tsx and 1 more | has a doc comment; its file also exports 4 names of class A or B |
| `graphGroups` | helper | `graph/model.ts` | graph/NodeGraph.tsx, graph/graph.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `graphNeighbours` | helper | `graph/model.ts` | graph/NodeGraph.tsx, graph/graph.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `graphWindow` | helper | `graph/model.ts` | graph/NodeGraph.tsx, graph/graph.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `groupRunsByDay` | helper | `history/QueryHistory.tsx` | history/QueryHistory.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `hasDirectoryPicker` | helper | `files/files.ts` | files/FileBrowser.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `hidePanel` | helper | `workspace/layout.ts` | workspace/Workspace.tsx, workspace/layout.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `hourCycleOf` | helper | `controls/time.ts` | controls/TimeField.tsx, controls/time.test.ts | written in docs/releases/0.10.0.md; has a doc comment |
| `ingestPlan` | helper | `pipeline/IngestWizard.tsx` | pipeline/PipelineView.test.tsx | has a doc comment; its file also exports 5 names of class A or B |
| `initials` | helper | `controls/Avatar.tsx` | controls/Navigation.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `isDay` | helper | `controls/Calendar.tsx` | controls/DateRangePicker.tsx, form/Form.tsx, map/NextBatch.test.tsx | has a doc comment |
| `isNumeric` | helper | `data/format.ts` | explore/model.ts, grid/DataGrid.tsx, result/QueryResult.tsx | has a doc comment; its file also exports 1 names of class A or B |
| `isOrdered` | helper | `chart/option.ts` | chart/Chart.tsx | has a doc comment; its file also exports 7 names of class A or B |
| `isTime` | helper | `controls/time.ts` | controls/TimeField.tsx, controls/time.test.ts, form/Form.tsx | has a doc comment |
| `isWholeChart` | helper | `chart/option.ts` | chart/Chart.tsx, chart/advice.ts, chart/other.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `itemControlsDoc` | const | `appComponents.ts` | appComponents.test.ts | its file also exports 4 names of class A or B |
| `joinClause` | helper | `schema/ObjectBrowser.tsx` | schema/ObjectBrowser.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `joinDepths` | helper | `model/ModelDiagram.tsx` | model/ModelDiagram.test.tsx | has a doc comment; its file also exports 8 names of class A or B |
| `joinId` | helper | `model/ModelDiagram.tsx` | explore/SemanticRows.tsx, model/ModelDiagram.test.tsx | has a doc comment; its file also exports 8 names of class A or B |
| `joinKindOf` | helper | `explore/SemanticRows.tsx` | explore/semantic-proposal.ts | has a doc comment |
| `joinShape` | helper | `model/ModelDiagram.tsx` | model/ModelDiagram.test.tsx | its file also exports 8 names of class A or B |
| `joinText` | helper | `model/ModelDiagram.tsx` | explore/SemanticRows.tsx | has a doc comment; its file also exports 8 names of class A or B |
| `joinTypeOf` | helper | `explore/SemanticRows.tsx` | explore/semantic-proposal.ts | has a doc comment |
| `keepDraft` | helper | `explore/report.ts` | explore/ReportBuilder.tsx, explore/chart-settings.test.ts, explore/report.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `keyResize` | helper | `controls/resize.ts` | controls/ResizeHandle.test.tsx, controls/ResizeHandle.tsx | written in docs/releases/0.2.0.md, llms.txt; has a doc comment; its file also exports 1 names of class A or B |
| `kindLabel` | helper | `discovery/shared.tsx` | discovery/DataSearch.tsx | its file also exports 6 names of class A or B |
| `kindText` | helper | `model/ModelDiagram.tsx` | explore/SemanticRows.tsx, model/ModelDiagram.test.tsx | has a doc comment; its file also exports 8 names of class A or B |
| `layoutLineage` | helper | `lineage/ColumnLineage.tsx` | lineage/ColumnLineage.test.tsx | has a doc comment; its file also exports 7 names of class A or B |
| `layoutPipeline` | helper | `pipeline/Pipeline.tsx` | pipeline/Pipeline.test.tsx | has a doc comment; its file also exports 21 names of class A or B |
| `lineageOf` | helper | `pipeline/Pipeline.tsx` | pipeline/Pipeline.test.tsx | has a doc comment; its file also exports 21 names of class A or B |
| `lineageReading` | helper | `lineage/ColumnLineage.tsx` | lineage/ColumnLineage.test.tsx | has a doc comment; its file also exports 7 names of class A or B |
| `linkCounts` | helper | `graph/model.ts` | graph/NodeGraph.tsx, graph/graph.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `localFilesPlace` | helper | `files/files.ts` | files/FileBrowser.test.tsx, files/FileBrowser.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `localZone` | helper | `controls/time.ts` | form/Form.tsx | written in docs/releases/0.10.0.md, llms.txt; has a doc comment |
| `longPalette` | helper | `chart/option.ts` | chart/Chart.tsx, chart/option.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `mapBox` | helper | `map/GeoMap.tsx` | map/NextBatch.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `matchRegions` | helper | `map/GeoMap.tsx` | map/NextBatch.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `measureOutputs` | helper | `chart/Chart.tsx` | chart/SmallMultiples.tsx, chart/option.test.ts, pivot/PivotTable.tsx | has a doc comment; its file also exports 6 names of class A or B |
| `mergeModelPills` | helper | `explore/semantic.ts` | explore/Explorer.tsx, explore/semantic.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `messageOf` | helper | `data/useRowWindow.ts` | alert/Alerts.tsx, chart/Chart.tsx, discovery/AskData.tsx and 27 more | written in docs/api-stability.md; has a doc comment; its file also exports 5 names of class A or B |
| `metricChange` | helper | `metric/Metric.tsx` | metric/Metric.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `modelSql` | helper | `model/ModelDiagram.tsx` | explore/SemanticRows.tsx, model/ModelDiagram.test.tsx | has a doc comment; its file also exports 8 names of class A or B |
| `monthWeeks` | helper | `controls/Calendar.tsx` | map/NextBatch.test.tsx | has a doc comment |
| `moveColumn` | helper | `grid/DataGrid.tsx` | grid/columns.test.tsx | has a doc comment; its file also exports 5 names of class A or B |
| `movePill` | helper | `explore/model.ts` | explore/Explorer.tsx, explore/chart-settings.test.ts | has a doc comment; its file also exports 8 names of class A or B |
| `moveTile` | helper | `explore/report.ts` | explore/ReportBuilder.tsx, explore/report.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `navigationName` | helper | `workspace/SideNav.tsx` | workspace/NavBar.tsx, workspace/SideNav.test.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `niceBinWidth` | helper | `chart/option.ts` | chart/Chart.tsx, chart/option.test.ts, profile/profile.ts | has a doc comment; its file also exports 7 names of class A or B |
| `noValueName` | helper | `chart/option.ts` | chart/Chart.tsx | has a doc comment; its file also exports 7 names of class A or B |
| `normalizeExplore` | helper | `explore/model.ts` | explore/Explorer.tsx, explore/chart-settings.test.ts, explore/model.test.ts and 1 more | has a doc comment; its file also exports 8 names of class A or B |
| `normalizeReport` | helper | `explore/report.ts` | explore/ReportBuilder.tsx, explore/chart-settings.test.ts, explore/report.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `numberFormat` | helper | `locale/locale.ts` | alert/Alerts.tsx, analysis/CohortGrid.tsx, analysis/MetricTree.tsx and 26 more | written in docs/getting-started.md, llms.txt; has a doc comment; its file also exports 4 names of class A or B |
| `numericValue` | helper | `data/format.ts` | analysis/CohortGrid.tsx, analysis/MetricTree.tsx, chart/Chart.tsx and 10 more | written in docs/releases/0.1.0.md; has a doc comment; its file also exports 1 names of class A or B |
| `offsetText` | helper | `controls/time.ts` | controls/time.test.ts | has a doc comment |
| `outputColumns` | helper | `model/ModelDiagram.tsx` | model/ModelDiagram.test.tsx | has a doc comment; its file also exports 8 names of class A or B |
| `outsideBand` | helper | `chart/option.ts` | chart/Chart.tsx, chart/option.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `panelFilters` | helper | `chart/SmallMultiples.tsx` | map/NextBatch.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `parseMarkdown` | helper | `text/Markdown.tsx` | text/Markdown.test.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `parsePlan` | helper | `plan/QueryPlan.tsx` | result/tools.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `parseTime` | helper | `controls/time.ts` | controls/TimeField.tsx, controls/time.test.ts, form/Form.test.tsx | written in docs/releases/0.10.0.md; has a doc comment |
| `parseUnifiedDiff` | helper | `text/DiffView.tsx` | text/DiffView.test.tsx | written in docs/releases/0.9.0.md; has a doc comment; its file also exports 3 names of class A or B |
| `pickDay` | helper | `controls/Calendar.tsx` | map/NextBatch.test.tsx | has a doc comment |
| `pickDirectory` | helper | `files/files.ts` | files/FileBrowser.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `pillColumn` | helper | `explore/model.ts` | explore/Explorer.tsx | has a doc comment; its file also exports 8 names of class A or B |
| `pillId` | helper | `explore/model.ts` | explore/Explorer.tsx, explore/model.test.ts | has a doc comment; its file also exports 8 names of class A or B |
| `pillNumber` | helper | `explore/model.ts` | explore/Explorer.tsx, explore/model.test.ts | has a doc comment; its file also exports 8 names of class A or B |
| `pillProblem` | helper | `explore/model.ts` | explore/Explorer.tsx, explore/model.test.ts | has a doc comment; its file also exports 8 names of class A or B |
| `pillsFromFields` | helper | `explore/model.ts` | explore/Explorer.tsx, explore/chart-settings.test.ts, explore/model.test.ts and 1 more | has a doc comment; its file also exports 8 names of class A or B |
| `pillsWithModel` | helper | `explore/semantic.ts` | explore/Explorer.tsx, explore/semantic.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `pipelineGraph` | helper | `pipeline/PipelineView.tsx` | pipeline/external.test.tsx | has a doc comment; its file also exports 5 names of class A or B |
| `placeNodes` | helper | `analysis/MetricTree.tsx` | analysis/analysis.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `placeOf` | helper | `workspace/layout.ts` | workspace/Workspace.tsx, workspace/layout.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `plainValue` | helper | `data/format.ts` | record/record.ts, rows/RowList.tsx | has a doc comment; its file also exports 1 names of class A or B |
| `postDate` | helper | `site/Site.tsx` | site/Site.test.tsx | has a doc comment; its file also exports 31 names of class A or B |
| `prettyJson` | helper | `grid/DataGrid.tsx` | grid/upgrades.test.tsx | has a doc comment; its file also exports 5 names of class A or B |
| `profileBinWidth` | helper | `profile/profile.ts` | profile/DataProfile.test.tsx | has a doc comment |
| `profileColumns` | helper | `profile/profile.ts` | profile/DataProfile.tsx | has a doc comment |
| `profileKind` | helper | `profile/profile.ts` | profile/Correlation.tsx | nothing found |
| `promotePill` | helper | `explore/semantic.ts` | explore/SemanticsProvider.tsx, explore/semantic.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `qualifiedName` | helper | `schema/ObjectInfo.tsx` | schema/ObjectBrowser.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `qualityOf` | helper | `pipeline/Quality.tsx` | pipeline/Quality.test.tsx | written in docs/releases/0.10.0.md; has a doc comment; its file also exports 7 names of class A or B |
| `qualityStanding` | helper | `pipeline/Quality.tsx` | pipeline/Quality.test.tsx | has a doc comment; its file also exports 7 names of class A or B |
| `queryDurationText` | helper | `history/QueryHistory.tsx` | history/QueryHistory.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `rangeBinWidth` | helper | `chart/Chart.tsx` | chart/bins.test.ts | written in docs/releases/0.1.0.md; has a doc comment; its file also exports 6 names of class A or B |
| `readDistribution` | helper | `profile/profile.ts` | profile/DataProfile.tsx | has a doc comment |
| `readSummary` | helper | `profile/profile.ts` | profile/DataProfile.tsx | has a doc comment |
| `recordPlan` | helper | `record/record.ts` | record/RecordForm.test.tsx, record/RecordForm.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `recordSave` | helper | `record/record.ts` | record/RecordForm.test.tsx, record/RecordForm.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `removeFromShelf` | helper | `explore/model.ts` | explore/Explorer.tsx | its file also exports 8 names of class A or B |
| `removeTile` | helper | `explore/report.ts` | explore/ReportBuilder.tsx, explore/report.test.tsx | its file also exports 2 names of class A or B |
| `resetLabels` | helper | `locale/locale.ts` | locale/SurfacesText.tsx, locale/locale.test.tsx | written in docs/getting-started.md, llms.txt; has a doc comment; its file also exports 4 names of class A or B |
| `resizeColumns` | helper | `workspace/layout.ts` | workspace/Workspace.tsx, workspace/layout.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `resizeRows` | helper | `workspace/layout.ts` | workspace/Workspace.tsx, workspace/layout.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `resolveImageAddress` | helper | `text/Image.tsx` | text/Image.test.tsx, text/Markdown.tsx | has a doc comment; its file also exports 6 names of class A or B |
| `revealBox` | helper | `panzoom/usePanZoom.tsx` | panzoom/usePanZoom.test.tsx | has a doc comment |
| `rowsWithoutX` | helper | `chart/option.ts` | chart/Chart.tsx, chart/option.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `ruleMatches` | helper | `grid/rules.ts` | grid/upgrades.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `sameValue` | helper | `record/record.ts` | record/RecordForm.test.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `semanticSql` | helper | `explore/SemanticRows.tsx` | explore/semantic-proposal.ts | has a doc comment |
| `setChartSettings` | helper | `explore/model.ts` | explore/Explorer.tsx, explore/chart-settings.test.ts | has a doc comment; its file also exports 8 names of class A or B |
| `setLabels` | helper | `locale/locale.ts` | locale/SurfacesText.tsx, locale/locale.test.tsx | written in docs/getting-started.md, docs/releases/0.2.0.md, llms.txt; has a doc comment; its file also exports 4 names of class A or B |
| `setLocale` | helper | `locale/locale.ts` | locale/SurfacesText.tsx, locale/locale.test.tsx, table/Pagination.test.tsx | written in docs/getting-started.md, llms.txt; has a doc comment; its file also exports 4 names of class A or B |
| `setMeasureStyle` | helper | `explore/model.ts` | explore/Explorer.tsx, explore/chart-settings.test.ts | has a doc comment; its file also exports 8 names of class A or B |
| `setModelField` | helper | `explore/semantic.ts` | explore/SemanticModelEditor.tsx, explore/semantic-proposal.ts | has a doc comment; its file also exports 3 names of class A or B |
| `setPill` | helper | `explore/model.ts` | explore/Explorer.tsx, explore/model.test.ts | has a doc comment; its file also exports 8 names of class A or B |
| `setTile` | helper | `explore/report.ts` | explore/ReportBuilder.tsx, explore/report.test.tsx | its file also exports 2 names of class A or B |
| `shapeNames` | helper | `map/GeoMap.tsx` | map/NextBatch.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `shapesAspect` | helper | `map/GeoMap.tsx` | map/NextBatch.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `shiftPanel` | helper | `workspace/layout.ts` | workspace/Workspace.tsx, workspace/layout.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `shortDates` | helper | `chart/option.ts` | chart/other.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `showOneAtATime` | helper | `workspace/layout.ts` | workspace/layout.test.ts | written in docs/releases/0.13.0.md; has a doc comment; its file also exports 7 names of class A or B |
| `sizedTheme` | helper | `chart/Chart.tsx` | chart/table.test.tsx | has a doc comment; its file also exports 6 names of class A or B |
| `sourceFiles` | helper | `files/files.ts` | files/FileBrowser.test.tsx, files/FileBrowser.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `spanMs` | helper | `profile/Freshness.tsx` | profile/Spread.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `sparkline` | helper | `pipeline/Pipeline.tsx` | pipeline/Pipeline.test.tsx | has a doc comment; its file also exports 21 names of class A or B |
| `sparklinePoints` | helper | `chart/Sparkline.tsx` | chart/few.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `sqlPreview` | helper | `history/QueryHistory.tsx` | history/QueryHistory.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `standingText` | helper | `pipeline/Quality.tsx` | pipeline/Quality.test.tsx | has a doc comment; its file also exports 7 names of class A or B |
| `suggestDerived` | helper | `explore/model.ts` | explore/Explorer.tsx, explore/model.test.ts | has a doc comment; its file also exports 8 names of class A or B |
| `suggestedView` | helper | `explore/model.ts` | explore/Explorer.tsx, explore/model.test.ts | has a doc comment; its file also exports 8 names of class A or B |
| `summaryQuery` | helper | `profile/profile.ts` | profile/DataProfile.tsx | has a doc comment |
| `swapProblem` | helper | `explore/model.ts` | explore/Explorer.tsx, explore/chart-settings.test.ts | has a doc comment; its file also exports 8 names of class A or B |
| `tileState` | helper | `explore/report.ts` | explore/ReportBuilder.tsx, explore/report.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `timeGrainFor` | helper | `profile/profile.ts` | profile/DataProfile.test.tsx | has a doc comment |
| `toValue` | helper | `filter/FilterBar.tsx` | schema/SchemaExplorer.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `toWorld` | helper | `panzoom/usePanZoom.tsx` | panzoom/usePanZoom.test.tsx | has a doc comment |
| `tooltipFormatter` | helper | `chart/option.ts` | chart/Chart.tsx, chart/option.test.ts, map/GeoMap.tsx | has a doc comment; its file also exports 7 names of class A or B |
| `treeQueries` | helper | `analysis/MetricTree.tsx` | analysis/analysis.test.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `treeWindow` | helper | `table/TreeTable.tsx` | map/NextBatch.test.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `useDiscovery` | hook | `discovery/shared.tsx` | discovery/AskData.tsx, discovery/ContextBuilder.tsx, discovery/DataSearch.tsx and 2 more | a hook: what it is for is the people who install the package; its file also exports 6 names of class A or B |
| `useMeasure` | hook | `metric/useMeasure.ts` | chart/BulletGraph.tsx, chart/Sparkline.tsx | a hook: what it is for is the people who install the package; written in docs/releases/0.14.0.md; has a doc comment |
| `usePanZoom` | hook | `panzoom/usePanZoom.tsx` | lineage/ColumnLineage.tsx, model/ModelDiagram.tsx, pipeline/Pipeline.tsx | a hook: what it is for is the people who install the package; written in docs/releases/0.10.0.md; has a doc comment |
| `usePipelines` | hook | `pipeline/PipelineView.tsx` | pipeline/IngestWizard.tsx, pipeline/Quality.tsx | a hook: what it is for is the people who install the package; its file also exports 5 names of class A or B |
| `useProvidedImageResolver` | hook | `text/Image.tsx` | text/Markdown.tsx | a hook: what it is for is the people who install the package; written in docs/api-stability.md; has a doc comment; its file also exports 6 names of class A or B |
| `useRowWindow` | hook | `data/useRowWindow.ts` | grid/DataGrid.tsx | a hook: what it is for is the people who install the package; has a doc comment; its file also exports 5 names of class A or B |
| `wheelFactor` | helper | `panzoom/usePanZoom.tsx` | panzoom/usePanZoom.test.tsx | has a doc comment |
| `withDraft` | helper | `explore/report.ts` | explore/ReportBuilder.tsx, explore/chart-settings.test.ts, explore/report.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `writeDataRefs` | helper | `schema/refs.ts` | files/FileBrowser.test.tsx, files/FileBrowser.tsx, schema/ObjectBrowser.tsx | has a doc comment; its file also exports 6 names of class A or B |
| `zoneList` | helper | `controls/time.ts` | form/Form.tsx | written in docs/releases/0.10.0.md; has a doc comment |
| `zoneOffset` | helper | `controls/time.ts` | controls/time.test.ts | written in docs/releases/0.10.0.md; has a doc comment |
| `zoneText` | helper | `controls/time.ts` | controls/time.test.ts, form/Form.tsx | written in docs/releases/0.10.0.md, llms.txt; has a doc comment |
| `zonedMoment` | helper | `controls/time.ts` | controls/time.test.ts, form/Form.tsx | written in docs/releases/0.10.0.md, llms.txt; has a doc comment |
| `zonedParts` | helper | `controls/time.ts` | controls/time.test.ts, form/Form.tsx | written in docs/releases/0.10.0.md, llms.txt; has a doc comment |
| `zoomAt` | helper | `panzoom/usePanZoom.tsx` | panzoom/usePanZoom.test.tsx | has a doc comment |

## C: used only by apps, scripts and other packages' tests (34)

No guide and no other package's source imports these.

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `AccordionItem` | component | `controls/Accordion.tsx` | apps/playground/src/appDemos.tsx | a component: what it is for is the people who install the package; has a doc comment; its file also exports 2 names of class A or B |
| `AccordionItemProps` (by signature) | interface | `controls/Accordion.tsx` | the signature of `AccordionItem` | the signature of `AccordionItem` uses it; its file also exports 2 names of class A or B |
| `AlertsProvider` | component | `alert/Alerts.tsx` | apps/playground/src/demoAlerts.tsx, spec/src/react/pipelines.test.tsx | a component: what it is for is the people who install the package; has a doc comment; its file also exports 8 names of class A or B |
| `AvatarGroup` | component | `controls/Avatar.tsx` | apps/playground/src/appDemos.tsx | a component: what it is for is the people who install the package; written in docs/releases/0.10.0.md, llms.txt; has a doc comment; its file also exports 3 names of class A or B |
| `AvatarGroupProps` (by signature) | interface | `controls/Avatar.tsx` | the signature of `AvatarGroup` | the signature of `AvatarGroup` uses it; its file also exports 3 names of class A or B |
| `CONTROL_ICONS` | const | `controls/ItemControls.tsx` | apps/playground/src/areas/IconsPage.tsx | its file also exports 8 names of class A or B |
| `ChartAdvice` (by signature) | interface | `chart/advice.ts` | the signature of `chartAdvice` | the signature of `chartAdvice` uses it |
| `ChartShape` (by signature) | interface | `chart/advice.ts` | the signature of `chartAdvice` | the signature of `chartAdvice` uses it; written in docs/releases/0.3.0.md; has a doc comment |
| `HighlightedCode` | component | `text/Markdown.tsx` | apps/playground/src/CodeInput.tsx, apps/playground/src/areas/LooksPage.tsx, apps/playground/src/areas/Workbench.tsx | a component: what it is for is the people who install the package; written in llms.txt; has a doc comment; its file also exports 4 names of class A or B |
| `JsonSchemaProblem` (by signature) | interface | `editor/jsonSchema.ts` | the signature of `jsonSchemaProblems` | the signature of `jsonSchemaProblems` uses it; its file also exports 1 names of class A or B |
| `LineageProvider` | component | `lineage/ColumnLineageView.tsx` | apps/playground/src/demoLineage.tsx, spec/src/react/pipelines.test.tsx | a component: what it is for is the people who install the package; has a doc comment; its file also exports 3 names of class A or B |
| `MapShapesProvider` | component | `map/GeoMap.tsx` | apps/playground/src/maps.tsx, spec/src/react/next-batch.test.tsx | a component: what it is for is the people who install the package; written in docs/releases/0.10.0.md, llms.txt; has a doc comment; its file also exports 3 names of class A or B |
| `NamedMap` | interface | `map/GeoMap.tsx` | apps/playground/src/appDemos.tsx, apps/playground/src/maps.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `PiiHint` (by signature) | interface | `review/pii.ts` | the signature of `piiHints` | the signature of `piiHints` uses it; its file also exports 2 names of class A or B |
| `ShowToast` (by signature) | type | `controls/Toast.tsx` | the signature of `useToast` | the signature of `useToast` uses it; has a doc comment; its file also exports 2 names of class A or B |
| `ToastOptions` (by signature) | interface | `controls/Toast.tsx` | the signature of `ShowToast` | the signature of `ShowToast` uses it; its file also exports 2 names of class A or B |
| `WORKSPACE_ICONS` | const | `workspace/icons.tsx` | apps/playground/src/areas/IconsPage.tsx, spec/src/react/layout.test.tsx | its file also exports 1 names of class A or B |
| `WorkspaceIcon` | component | `workspace/icons.tsx` | apps/playground/src/areas/IconsPage.tsx | a component: what it is for is the people who install the package; has a doc comment; its file also exports 1 names of class A or B |
| `appComponentCode` | helper | `appComponents.ts` | apps/playground/src/areas/AppComponentPage.tsx | written in docs/releases/0.11.1.md; has a doc comment; its file also exports 4 names of class A or B |
| `appComponentMarkdown` | helper | `appComponents.ts` | scripts/generate-docs.mjs | has a doc comment; its file also exports 4 names of class A or B |
| `chartAdvice` | helper | `chart/advice.ts` | apps/playground/src/areas/PatternsPage.tsx | written in docs/evals/app-generation.md, docs/releases/0.3.0.md, docs/releases/0.7.0.md and 2 more; has a doc comment |
| `componentsAppComponents` | const | `appComponents.ts` | apps/playground/src/areas/ComponentCatalog.tsx, scripts/generate-docs.mjs | its file also exports 4 names of class A or B |
| `dateRangeFilters` | helper | `controls/DateRangePicker.tsx` | apps/playground/src/appDemos.tsx | written in docs/releases/0.10.0.md, llms.txt; has a doc comment; its file also exports 6 names of class A or B |
| `emptyConnectionDraft` | const | `source/ConnectionBuilder.tsx` | apps/playground/src/areas/SourcesPage.tsx | its file also exports 7 names of class A or B |
| `fileSize` | helper | `files/files.ts` | apps/playground/src/FilesPanel.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `formatMetric` | helper | `metric/Metric.tsx` | apps/recipes/src/generate-app/eval/render.ts | written in docs/releases/0.2.0.md; has a doc comment; its file also exports 3 names of class A or B |
| `formatSql` | helper | `editor/format.ts` | apps/playground/src/areas/Workbench.tsx | written in docs/releases/0.10.0.md, llms.txt; has a doc comment; its file also exports 1 names of class A or B |
| `jsonSchemaProblems` | helper | `editor/jsonSchema.ts` | spec/src/editorSchema.test.ts | written in docs/releases/0.10.0.md, llms.txt; has a doc comment; its file also exports 1 names of class A or B |
| `lineageSpec` | helper | `lineage/ColumnLineage.tsx` | apps/playground/src/catalogExamples.ts | has a doc comment; its file also exports 7 names of class A or B |
| `piiHints` | helper | `review/pii.ts` | apps/playground/src/demoModel.ts | written in plugins/surfaces-analytics/skills/connect-and-onboard/SKILL.md, plugins/surfaces-analytics/skills/personal-data/SKILL.md; has a doc comment; its file also exports 2 names of class A or B |
| `pillsFromModel` | helper | `explore/semantic.ts` | apps/playground/src/demoModel.ts | has a doc comment; its file also exports 3 names of class A or B |
| `useDataSource` | hook | `data/DataSourceProvider.tsx` | apps/playground/src/areas/Workbench.tsx | a hook: what it is for is the people who install the package; has a doc comment; its file also exports 3 names of class A or B |
| `useSemantics` | hook | `explore/SemanticsProvider.tsx` | apps/playground/src/areas/SemanticPage.tsx | a hook: what it is for is the people who install the package; its file also exports 3 names of class A or B |
| `useToast` | hook | `controls/Toast.tsx` | apps/playground/src/appDemos.tsx | a hook: what it is for is the people who install the package; written in docs/releases/0.9.0.md; has a doc comment; its file also exports 2 names of class A or B |

## B: used by another package (66)

50 directly: `AppComponentDoc`, `CONTROLS_QUIET`, `DiscoveryProvider`, `FailureReasons`, `FieldInput`, `ImageResolverProvider`, `MenuGroup`, `MenuOption`, `PipelinesProvider`, `PropSchema`, `QueryFilters`, `SchemaExplorer`, `SemanticProposal`, `addDataRefs`, `addToContext`, `applyProposal`, `dataRefLabel`, `dateRangeOfFilters`, `describeAppComponent`, `emptyContextDraft`, `emptyIngestDraft`, `emptyModel`, `expandPanel`, `guessLanguage`, `hasDataRefs`, `label`, `modelChanges`, `movePanel`, `movePanelToNewColumn`, `normalizeLayout`, `placePanel`, `proposalFrom`, `readDataRefs`, `recordReader`, `rowsToCsv`, `safeImageAddress`, `sameDataRef`, `showPanel`, `standardControls`, `tableRef`, `useContextMenu`, `useOptionalAlerts`, `useOptionalDataSource`, `useOptionalDiscovery`, `useOptionalLineage`, `useOptionalPipelines`, `useOptionalTheme`, `useSqlSchema`, `useTheme`, `withDateRange`

16 by signature (a type that one of the names above, or a name of this class in another package, uses): `AppComponentPart`, `ContextMenu`, `DiscoveryProviderProps`, `FieldChange`, `FieldInputProps`, `MenuOptionProps`, `Placement`, `PlacementInput`, `ProposedJoin`, `ProposedRows`, `QueryFiltersProps`, `RecordRequest`, `SchemaExplorerProps`, `StandardActions`, `ThemeContextValue`, `ThemeState`

## A: documented (435)

134 directly: `Accordion`, `ActionReceipt`, `AlertEditor`, `AlertList`, `AskCard`, `AskData`, `AskPointer`, `Avatar`, `BoxPlot`, `Breadcrumbs`, `BulletGraph`, `Button`, `Callout`, `CertificationBadge`, `Chart`, `ChartLoader`, `Checkbox`, `ChecksPanel`, `ChipGroup`, `ChoiceCards`, `CodeBlock`, `CodeEditor`, `CohortGrid`, `ColumnLineage`, `ColumnLineageView`, `Combobox`, `ConfirmDialog`, `ConnectionBuilder`, `ContextBuilder`, `ControlIcon`, `CorrelationMatrix`, `DataFreshness`, `DataGrid`, `DataProfile`, `DataSearch`, `DataSourceProvider`, `DataTable`, `DataTableColumn`, `DataTableSort`, `DatasetReview`, `DateRangePicker`, `DeviceFrame`, `Dialog`, `DiffView`, `DraftCard`, `ErrorPage`, `ExpectationsPanel`, `Explorer`, `ExportButton`, `FeatureGrid`, `FileBrowser`, `FilterBar`, `FilterSearch`, `FilterSelect`, `Footer`, `Form`, `FormFieldSpec`, `FormsProvider`, `GeoMap`, `Hero`, `Image`, `IngestWizard`, `ItemControls`, `Loading`, `Markdown`, `Masthead`, `Media`, `MenuButton`, `Metric`, `MetricTree`, `ModelDiagram`, `ModelLineage`, `MovingMark`, `NavBar`, `NodeGraph`, `Notice`, `ObjectBrowser`, `ObjectDetail`, `ObjectInfo`, `Pagination`, `PermissionPrompt`, `PiiReview`, `PipelineGraph`, `PipelineQuality`, `PipelineView`, `PivotTable`, `PlanReview`, `Popover`, `PostCard`, `PostList`, `PromptReveal`, `QualityScorecard`, `QueryHistory`, `QueryParameters`, `QueryPlan`, `QueryResult`, `Quote`, `RecordForm`, `RelationshipGraph`, `ReportBuilder`, `ResizeHandle`, `RowList`, `RunHistory`, `SchemaDiff`, `Section`, `SectionHead`, `SegmentedControl`, `Select`, `SelectionBar`, `SemanticModelEditor`, `SemanticsProvider`, `Showcase`, `SideNav`, `SmallMultiples`, `SourceList`, `Sparkline`, `SqlEditor`, `StatusBadge`, `StepFlow`, `StreamMetrics`, `SurfacesText`, `Switch`, `TableCompare`, `TextField`, `ThemePicker`, `ThemeProvider`, `ToastProvider`, `Tooltip`, `TreeTable`, `WorkingLine`, `Workspace`, `formDefinition`, `useConfirm`, `useSemanticModel`

301 by signature (a type that one of the names above, or a name of this class in another package, uses): `ALERT_AGGREGATES`, `AccordionProps`, `ActionReceiptProps`, `AlertAggregate`, `AlertDraft`, `AlertEditorProps`, `AlertListProps`, `AskAction`, `AskAnswer`, `AskCardProps`, `AskDataProps`, `AskKind`, `AskOption`, `AskPointerProps`, `AskSettled`, `AssistAnswer`, `AssistChange`, `AvatarPerson`, `AvatarProps`, `AxisFormat`, `BASIC_CHART_TYPES`, `BoxPlotProps`, `BreadcrumbItem`, `BreadcrumbOption`, `BreadcrumbsProps`, `BrowserItem`, `BulletGraphProps`, `ButtonProps`, `CalloutProps`, `CalloutTone`, `ChartAggregate`, `ChartBand`, `ChartGrain`, `ChartLoaderProps`, `ChartMeasure`, `ChartProps`, `ChartReference`, `ChartType`, `CheckOutcome`, `CheckboxProps`, `ChecksPanelProps`, `ChipGroupProps`, `ChipOption`, `ChoiceCardsProps`, `ChoiceOption`, `CodeBlockProps`, `CodeEditorProps`, `CodeFormatter`, `CodeLanguage`, `CohortGridProps`, `ColumnFormat`, `ColumnLineageProps`, `ColumnLineageViewProps`, `ComboboxOption`, `ComboboxProps`, `Confirm`, `ConfirmDialogProps`, `ConfirmRequest`, `ConnectionBuilderProps`, `ConnectionDraft`, `ConnectionDraftTable`, `ContextBuilderProps`, `ContextDraft`, `ContextDraftItem`, `ContextDraftJoin`, `ContextNote`, `ControlIconName`, `CorrelationMatrixProps`, `CredentialMode`, `DataFreshnessProps`, `DataGridInfo`, `DataGridProps`, `DataMessages`, `DataModel`, `DataProfileProps`, `DataRef`, `DataSearchProps`, `DataSourceProviderProps`, `DataTableProps`, `DatasetDecision`, `DatasetReviewProps`, `DateRange`, `DateRangePickerProps`, `DateRangePreset`, `Device`, `DeviceFrameProps`, `DialogProps`, `DiffLine`, `DiffViewProps`, `DraftCardProps`, `EditorAssist`, `EditorAssistContext`, `EditorProblem`, `ErrorPageProps`, `Expectation`, `ExpectationsPanelProps`, `ExploreChartSettings`, `ExploreChartType`, `ExploreMeasureStyle`, `ExploreState`, `ExplorerProps`, `ExportButtonProps`, `FURNITURE_LAYOUTS`, `FeatureGridProps`, `FeatureItem`, `FileBrowserProps`, `FileFormatName`, `FileItem`, `FileListing`, `FilePlace`, `FilterBarProps`, `FilterInit`, `FilterSearchProps`, `FilterSelectChange`, `FilterSelectOption`, `FilterSelectProps`, `FilterValue`, `FlowStatus`, `FlowStep`, `FooterLink`, `FooterProps`, `FormFieldKind`, `FormProps`, `FormResult`, `FullLayout`, `FurnitureLayout`, `GeoMapProps`, `GraphLink`, `GraphNode`, `GridBar`, `GridColumns`, `GridRule`, `GridSort`, `GridTone`, `HeroProps`, `ImageFit`, `ImageProps`, `ImageResolver`, `IngestColumn`, `IngestDraft`, `IngestWizardProps`, `ItemControl`, `ItemControlsProps`, `JoinKind`, `JsonSchema`, `LabelKey`, `Labels`, `LegendPlacement`, `LineageColumnSpec`, `LineageEdgeSpec`, `LineageHow`, `LineageTableSpec`, `LineageWay`, `LoaderChart`, `LoadingProps`, `MapShapes`, `MarkMotion`, `MarkdownProps`, `MastheadProps`, `MediaProps`, `MediaRatio`, `MenuButtonProps`, `MenuItem`, `MetricCompare`, `MetricProps`, `MetricTreeNode`, `MetricTreeProps`, `ModelDiagramProps`, `ModelJoin`, `ModelJoinKey`, `ModelLineageProps`, `ModelSql`, `MovingMarkProps`, `NavBarProps`, `NodeGraphProps`, `NoticeProps`, `OTHER_CHART_TYPES`, `ObjectBrowserProps`, `ObjectDetailProps`, `ObjectInfoProps`, `ObjectRefInit`, `OnContext`, `OutputColumn`, `PaginationProps`, `PermissionPromptProps`, `PiiAction`, `PiiCategory`, `PiiColumn`, `PiiDecision`, `PiiReviewProps`, `Pill`, `PillAggregate`, `PillFormat`, `PillKind`, `PipelineEdge`, `PipelineGraphProps`, `PipelineNode`, `PipelineNodeKind`, `PipelineQualityProps`, `PipelineRun`, `PipelineRunEvent`, `PipelineStatus`, `PipelineViewProps`, `PivotDimension`, `PivotMeasure`, `PivotTableProps`, `PlainRow`, `PlanDecision`, `PlanReviewProps`, `PlanRisk`, `PlanStep`, `PopoverProps`, `Post`, `PostCardProps`, `PostListProps`, `PromptRevealProps`, `QualityCheck`, `QualityDataset`, `QualityRun`, `QualityScorecardProps`, `QueryHistoryProps`, `QueryHistoryRun`, `QueryParameter`, `QueryParameterValue`, `QueryParametersProps`, `QueryPlanProps`, `QueryResultProps`, `QuoteProps`, `ReceiptChange`, `ReceiptDecision`, `ReceiptOutcome`, `ReceiptUndo`, `RecordFormProps`, `RecordOperation`, `RecordRow`, `RecordSaveState`, `RelationshipGraphProps`, `ReportBuilderProps`, `ReportState`, `ReportTile`, `ResizeEdge`, `ResizeHandleProps`, `ResultView`, `RowListProps`, `RunHistoryProps`, `SchemaChange`, `SchemaDiffProps`, `SchemaRef`, `SectionHeadProps`, `SectionProps`, `SegmentedControlProps`, `SegmentedOption`, `SelectOption`, `SelectProps`, `SelectionAction`, `SelectionBarProps`, `SemanticModelEditorProps`, `SemanticModelState`, `SeriesType`, `ShowcaseItem`, `ShowcaseProps`, `SideNavGroup`, `SideNavItem`, `SideNavProps`, `SmallMultiplesProps`, `SortInit`, `SourceListProps`, `SparklineProps`, `SqlColumn`, `SqlEditorDialect`, `SqlEditorError`, `SqlEditorProps`, `SqlSchema`, `StatusBadgeProps`, `StatusTone`, `StepFlowProps`, `StorageKind`, `StoredInfo`, `StreamMetricsProps`, `StreamProgress`, `SurfacesTextProps`, `SwitchProps`, `TableCompareProps`, `TableFormatName`, `TextFieldProps`, `ThemePickerProps`, `ThemeProviderProps`, `TimeTravelInit`, `ToastProviderProps`, `TooltipProps`, `TreeColumn`, `TreeRow`, `TreeTableProps`, `ValueInit`, `WorkingLineProps`, `WorkspaceIconName`, `WorkspaceLayout`, `WorkspacePanel`, `WorkspaceProps`, `bindParameters`, `defaultLabels`

## Passed on from another package (23)

Not counted above: each is counted where it is declared.

- `@surfaces-ui/components` passes on 23 from `@surfaces-ui/data`: `FILTER_OPS`, `FilterOp`, `FilterSpec`, `LineageColumnRef`, `SortSpec`, `TypeFamily`, `chosenValues`, `filterWords`, `filtersExcept`, `filtersFromSpec`, `filtersToSpec`, `joinRelative`, `parseFilterSpecs`, `parseSortSpecs`, `selectValues`, `sinceLabel`, `sinceStart`, `sortsFromSpec`, `sortsToSpec`, `splitRelative`, `toggleValueFilter`, `typeFamily`, `valueFilter`
