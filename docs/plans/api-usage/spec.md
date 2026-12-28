# Who uses each export of `@surfaces-ui/spec`

Written 28 December 2026 by `scripts/api-usage.mjs`. A proposal input: nothing here has been removed. How the classes are decided is in [README.md](README.md).

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| component | 8 | 3 | 0 | 13 | 1 | 25 |
| hook | 1 | 0 | 0 | 4 | 0 | 5 |
| function | 4 | 13 | 18 | 51 | 10 | 96 |
| const | 7 | 8 | 9 | 18 | 8 | 50 |
| interface | 16 | 15 | 1 | 23 | 0 | 55 |
| type | 6 | 1 | 1 | 4 | 0 | 12 |
| **All** | **42** | **40** | **29** | **113** | **19** | **243** |

## E: used nowhere (19)

No file but the one that declares each of these imports it.

| Name | Kind | Declared in | Why it may still be meant as public |
|---|---|---|---|
| `COLUMN` | const | `drop.ts` | has a doc comment |
| `CanvasView` | component | `react/canvasStage.tsx` | a component: what it is for is the people who install the package; written in docs/api-stability.md, docs/releases/0.12.0.md; has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `PAIR_GAP` | const, value in its type | `drop.ts` | has a doc comment |
| `SURFACES_BESIDE` | const, value in its type | `arrange.ts` | has a doc comment; its file also exports 3 names of class A or B |
| `XLSX_ROWS` | const, value in its type | `xlsx.ts` | has a doc comment; its file also exports 6 names of class A or B; `@surfaces-ui/spec/xlsx` is its only home |
| `accentSlideColors` | helper | `pptx.ts` | has a doc comment; its file also exports 11 names of class A or B; `@surfaces-ui/spec/pptx` is its only home |
| `canvasEditorDoc` | const | `react/appComponents.ts` | `@surfaces-ui/spec/app-components` is its only home |
| `createMarkup` | helper | `react/markup.tsx` | written in docs/getting-started.md, docs/recipes/own-components.md, docs/releases/0.1.0.md; has a doc comment; its file also exports 5 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `dataTableColumns` | helper | `react/dataPanel.tsx` | has a doc comment; its file also exports 1 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `deckEditorDoc` | const | `react/appComponents.ts` | `@surfaces-ui/spec/app-components` is its only home |
| `estimatedHeight` | helper | `convert.ts` | has a doc comment |
| `htmlText` | helper | `html.ts` | has a doc comment; its file also exports 4 names of class A or B; `@surfaces-ui/spec/html` is its only home |
| `linesOf` | helper | `drop.ts` | has a doc comment |
| `officeAmount` | helper | `officeChart.ts` | has a doc comment; `@surfaces-ui/spec/office-chart` is its only home |
| `officeNumberFormat` | helper | `officeChart.ts` | has a doc comment; `@surfaces-ui/spec/office-chart` is its only home |
| `reportEditorDoc` | const | `react/appComponents.ts` | `@surfaces-ui/spec/app-components` is its only home |
| `siteComponentRenderers` | const | `react/site.tsx` | has a doc comment; its file also exports 3 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `slideInItsLayout` | helper | `react/deckEditor.tsx` | has a doc comment; its file also exports 3 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `spacePixels` | helper | `react/arrange.tsx` | has a doc comment; its file also exports 5 names of class A or B; `@surfaces-ui/spec/react` is its only home |

## D: used only inside the package (113)

Every importer is a file of this package (its tests among them).

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `ArrangeMarks` | component | `react/marks.tsx` | react/arrange.tsx | a component: what it is for is the people who install the package; written in docs/releases/0.7.0.md; has a doc comment; its file also exports 1 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `Beside` (by signature) | interface | `drop.ts` |  | the signature of `besideAt` uses it; has a doc comment |
| `CanvasPanel` | component | `react/canvasPanel.tsx` | react/canvasEditor.tsx, react/deckEditor.tsx | a component: what it is for is the people who install the package; its file also exports 3 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `CanvasPanelProps` (by signature) | interface | `react/canvasPanel.tsx` |  | the signature of `CanvasPanel` uses it; its file also exports 3 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `CanvasStage` | component | `react/canvasStage.tsx` | react/canvasEditor.tsx, react/deckEditor.tsx | a component: what it is for is the people who install the package; written in docs/releases/0.12.0.md; has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `CanvasStageProps` (by signature) | interface | `react/canvasStage.tsx` |  | the signature of `CanvasStage` uses it; `@surfaces-ui/spec/react` is its only home |
| `ChartFields` | component | `react/canvasPanel.tsx` | react/reportEditor.tsx | a component: what it is for is the people who install the package; has a doc comment; its file also exports 3 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `ComponentLibrary` | component | `react/componentLibrary.tsx` | react/canvasEditor.tsx, react/deckEditor.tsx, react/reportEditor.tsx | a component: what it is for is the people who install the package; written in docs/releases/0.12.0.md; has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `ComponentLibraryProps` (by signature) | interface | `react/componentLibrary.tsx` |  | the signature of `ComponentLibrary` uses it; `@surfaces-ui/spec/react` is its only home |
| `DRAGGED_COMPONENT` | const, value in its type | `react/canvasStage.tsx` | react/componentLibrary.tsx, react/reportEditor.tsx | has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `DataPanel` | component | `react/dataPanel.tsx` | react/canvasEditor.tsx, react/dataPanel.test.tsx, react/deckEditor.tsx and 1 more | a component: what it is for is the people who install the package; written in docs/api-stability.md, docs/releases/0.10.0.md, docs/releases/0.12.0.md and 1 more; has a doc comment; its file also exports 1 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `DataPanelProps` (by signature) | interface | `react/dataPanel.tsx` |  | the signature of `DataPanel` uses it; written in docs/api-stability.md; its file also exports 1 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `DeckChat` | component | `react/deckChat.tsx` | react/deckChat.test.tsx, react/deckEditor.tsx | a component: what it is for is the people who install the package; written in docs/releases/0.13.0.md, docs/releases/0.14.0.md; has a doc comment; its file also exports 3 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `DeckChatProps` (by signature) | interface | `react/deckChat.tsx` |  | the signature of `DeckChat` uses it; its file also exports 3 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `DocumentTheme` | component | `react/documentTheme.tsx` | react/deckEditor.tsx, react/documentTheme.test.tsx, react/reportEditor.tsx | a component: what it is for is the people who install the package; written in docs/releases/0.14.0.md; has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `DocumentThemeProps` (by signature) | interface | `react/documentTheme.tsx` |  | the signature of `DocumentTheme` uses it; `@surfaces-ui/spec/react` is its only home |
| `DropBox` | interface | `drop.ts` | drop.test.ts, react/measure.ts | written in docs/releases/0.7.0.md |
| `DropMeasure` | interface | `react/measure.ts` | react/arrange.tsx | written in docs/releases/0.7.0.md; `@surfaces-ui/spec/react` is its only home |
| `DropTarget` | type | `drop.ts` | arrange.ts, drop.test.ts, react/arrange.tsx and 2 more | written in docs/releases/0.7.0.md |
| `FIXED_SIZE` | const, value in its type | `basics.ts` | layout.ts | has a doc comment; its file also exports 1 names of class A or B |
| `FURNITURE_LAYOUT_NAMES` | const, value in its type | `basics.ts` | react/site.test.tsx | has a doc comment; its file also exports 1 names of class A or B |
| `FilterWaiting` (by signature) | interface | `react/operations.tsx` |  | the signature of `FilterWaitingContext` uses it; has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `FilterWaitingContext` | const | `react/operations.tsx` | react/renderers.tsx | `@surfaces-ui/spec/react` is its only home |
| `LAYOUT_SIZE` (by signature) | const | `basics.ts` |  | the signature of `LayoutSize` uses it; has a doc comment; its file also exports 1 names of class A or B |
| `LIBRARY_GROUPS` | const, value in its type | `canvasMake.ts` | react/componentLibrary.tsx | has a doc comment |
| `LayoutSize` | type | `basics.ts` | layout.ts | its file also exports 1 names of class A or B |
| `LibraryEntry` (by signature) | interface | `canvasMake.ts` |  | the signature of `libraryEntries` uses it; has a doc comment |
| `MIN_COLUMN_SHARE` | const, value in its type | `arrange.ts` | react/arrange.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `MadeComponent` (by signature) | interface | `canvasMake.ts` |  | the signature of `makeCanvasComponent` uses it |
| `MakeTable` | interface | `canvasMake.ts` | react/canvasStage.tsx, react/componentLibrary.tsx, react/reportEditor.tsx | has a doc comment |
| `MarkdownRun` | interface | `pptx.ts` | docx.ts | has a doc comment; its file also exports 11 names of class A or B; `@surfaces-ui/spec/pptx` is its only home |
| `MeasureOptions` (by signature) | interface | `react/measure.ts` |  | the signature of `measureDrop` uses it; `@surfaces-ui/spec/react` is its only home |
| `OFFICE_CHART_SERIES` | const, value in its type | `officeChart.ts` | docx.ts, pptx.ts, xlsx.ts | has a doc comment; `@surfaces-ui/spec/office-chart` is its only home |
| `OFFICE_CHART_TYPE` | const, value in its type | `officeChart.ts` | docx.ts, pptx.ts, xlsx.ts | has a doc comment; `@surfaces-ui/spec/office-chart` is its only home |
| `OFFICE_WORKBOOK_TYPE` | const, value in its type | `officeChart.ts` | docx.ts, pptx.ts | `@surfaces-ui/spec/office-chart` is its only home |
| `OfficeChartData` | interface | `officeChart.ts` | docx.ts, officeChart.test.ts, pptx.ts and 1 more | has a doc comment; `@surfaces-ui/spec/office-chart` is its only home |
| `OfficeChartLook` | interface | `officeChart.ts` | xlsx.ts | `@surfaces-ui/spec/office-chart` is its only home |
| `OperationReceipt` | component | `react/operations.tsx` | react/app.tsx, react/operations.test.tsx | a component: what it is for is the people who install the package; has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `PAGE_COLUMN_WIDTH` | const, value in its type | `arrange.ts` | arrange.test.ts | written in docs/releases/0.4.0.md; has a doc comment; its file also exports 3 names of class A or B |
| `Pair` | interface | `drop.ts` | drop.test.ts, react/measure.ts | has a doc comment |
| `PairCache` | type | `react/measure.ts` | react/arrange.tsx, react/measure.test.ts | has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `PictureChoice` | component | `react/canvasPanel.tsx` | react/deckEditor.tsx, react/reportEditor.tsx | a component: what it is for is the people who install the package; has a doc comment; its file also exports 3 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `PictureChoiceProps` (by signature) | interface | `react/canvasPanel.tsx` |  | the signature of `PictureChoice` uses it; its file also exports 3 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `Rect` | interface | `drop.ts` | react/marks.tsx, react/measure.ts | nothing found |
| `RunAlert` | component | `react/operations.tsx` | react/renderers.tsx | a component: what it is for is the people who install the package; has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `RunControl` (by signature) | interface | `react/operations.tsx` |  | the signature of `RunAlert` uses it; has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `SLOT` | const, value in its type | `drop.ts` | drop.test.ts | has a doc comment |
| `SPACE_STEPS` | const, value in its type | `basics.ts` | layout.ts, react/arrange.tsx | has a doc comment; its file also exports 1 names of class A or B |
| `Shown` | interface | `react/measure.ts` | react/arrange.tsx, react/marks.tsx | written in docs/recipes/form-writeback.md; has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `SpaceStep` | type | `basics.ts` | arrange.ts, layout.ts, react/arrange.tsx | its file also exports 1 names of class A or B |
| `SurfaceImages` | component | `react/Surface.tsx` | react/app.tsx, react/canvasStage.tsx, react/deck.tsx and 1 more | a component: what it is for is the people who install the package; has a doc comment; its file also exports 1 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `SurfaceTheme` | component | `react/Surface.tsx` | react/app.tsx, react/canvasStage.tsx, react/deck.tsx and 2 more | a component: what it is for is the people who install the package; written in docs/looks.md, docs/releases/0.14.0.md; has a doc comment; its file also exports 1 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `XlsxChart` (by signature) | interface | `xlsx.ts` |  | the signature of `workbookToXlsx` uses it; has a doc comment; its file also exports 6 names of class A or B; `@surfaces-ui/spec/xlsx` is its only home |
| `aimDrop` | helper | `react/measure.ts` | react/arrange.tsx, react/measure.test.ts | written in docs/releases/0.7.0.md, llms.txt; has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `appRenderers` | const | `react/renderers.tsx` | react/records.test.tsx | written in docs/agent-integration.md, docs/getting-started.md, docs/releases/0.8.0.md and 1 more; has a doc comment; its file also exports 2 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `basicComponents` | const | `basics.ts` | analytics.ts, react/basics.test.tsx | written in docs/releases/0.2.0.md; has a doc comment; its file also exports 1 names of class A or B |
| `besideAt` | helper | `drop.ts` | drop.test.ts, react/measure.ts | written in docs/releases/0.7.0.md; has a doc comment |
| `besidePageMessages` | helper | `arrange.ts` | arrange-drop.test.ts, arrange.test.ts, react/arrange.tsx | written in docs/releases/0.4.0.md, llms.txt; has a doc comment; its file also exports 3 names of class A or B |
| `componentLabel` | helper | `arrange.ts` | arrange-drop.test.ts, react/arrange.tsx, react/measure.ts | written in docs/releases/0.7.0.md; has a doc comment; its file also exports 3 names of class A or B |
| `componentMatchingQuery` | helper | `react/operations.tsx` | react/app.tsx | has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `componentName` | helper | `arrange.ts` | arrange-drop.test.ts | written in docs/releases/0.7.0.md; has a doc comment; its file also exports 3 names of class A or B |
| `coveredAt` | helper | `react/measure.ts` | react/measure.test.ts | written in docs/releases/0.7.0.md; has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `dataTables` | helper | `react/dataPanel.tsx` | react/canvasEditor.tsx, react/dataPanel.test.tsx, react/deckEditor.tsx and 1 more | has a doc comment; its file also exports 1 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `deckFromPage` | helper | `toDeck.ts` | toDeck.test.ts | written in docs/getting-started.md, docs/releases/0.14.0.md, docs/status.md and 1 more; has a doc comment; its file also exports 2 names of class A or B |
| `drawnHeight` | helper | `react/arrange.tsx` | react/arrange.test.ts | has a doc comment; its file also exports 5 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `dropMessages` | helper | `arrange.ts` | arrange-drop.test.ts, react/arrange.tsx | written in docs/releases/0.7.0.md, llms.txt; has a doc comment; its file also exports 3 names of class A or B |
| `dropTarget` | helper | `drop.ts` | drop.test.ts, react/measure.ts | written in docs/getting-started.md, docs/releases/0.5.0.md, docs/releases/0.7.0.md and 1 more |
| `halfOf` | helper | `drop.ts` | drop.test.ts | written in docs/releases/0.7.0.md; has a doc comment |
| `isMadeBeside` | helper | `arrange.ts` | arrange-drop.test.ts | written in docs/releases/0.7.0.md; has a doc comment; its file also exports 3 names of class A or B |
| `laysOutAcross` | helper | `arrange.ts` | arrange-drop.test.ts, react/arrange.tsx | has a doc comment; its file also exports 3 names of class A or B |
| `libraryEntries` | helper | `canvasMake.ts` | pptx.test.ts, react/componentLibrary.tsx | has a doc comment |
| `makeCanvasComponent` | helper | `canvasMake.ts` | pptx.test.ts, react/canvasStage.tsx, react/componentLibrary.tsx and 1 more | written in docs/releases/0.12.0.md; has a doc comment |
| `markdownRuns` | helper | `pptx.ts` | docx.ts | has a doc comment; its file also exports 11 names of class A or B; `@surfaces-ui/spec/pptx` is its only home |
| `markdownToHtml` | helper | `html.ts` | html.test.ts | has a doc comment; its file also exports 4 names of class A or B; `@surfaces-ui/spec/html` is its only home |
| `measureDrop` | helper | `react/measure.ts` | react/arrange.tsx, react/measure.test.ts | written in docs/releases/0.7.0.md, llms.txt; has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `measurePair` | helper | `react/measure.ts` | react/measure.test.ts | written in docs/releases/0.7.0.md, llms.txt; has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `mediaAddress` | helper | `react/site.tsx` | react/site.test.tsx | has a doc comment; its file also exports 3 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `nextSpaceStep` | helper | `layout.ts` | react/layout.test.tsx | written in docs/releases/0.2.0.md; has a doc comment |
| `officeChartData` | helper | `officeChart.ts` | docx.ts, officeChart.test.ts, pptx.ts and 1 more | written in docs/releases/0.12.0.md; has a doc comment; `@surfaces-ui/spec/office-chart` is its only home |
| `officeChartWorkbook` | helper | `officeChart.ts` | docx.ts, officeChart.test.ts, pptx.ts | written in docs/releases/0.12.0.md; has a doc comment; `@surfaces-ui/spec/office-chart` is its only home |
| `officeChartXml` | helper | `officeChart.ts` | docx.ts, officeChart.test.ts, pptx.ts and 1 more | written in docs/releases/0.12.0.md; has a doc comment; `@surfaces-ui/spec/office-chart` is its only home |
| `operationDigest` | helper | `react/operations.tsx` | react/app.tsx | has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `pageEndMessages` | helper | `arrange.ts` | arrange-drop.test.ts, react/arrange.tsx | written in docs/releases/0.7.0.md, llms.txt; has a doc comment; its file also exports 3 names of class A or B |
| `pageFromCanvas` | helper | `convert.ts` | convert.test.ts, react/canvasEditor.tsx | written in docs/releases/0.12.0.md; has a doc comment |
| `patternById` | helper | `patterns.ts` | react/forms.test.tsx | nothing found |
| `pictureItem` | helper | `react/canvasPanel.tsx` | react/canvasStage.tsx | has a doc comment; its file also exports 3 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `pptxPictureOf` | helper | `pptx.ts` | react/pptxSnapshot.tsx | has a doc comment; its file also exports 11 names of class A or B; `@surfaces-ui/spec/pptx` is its only home |
| `queryFailed` | helper | `react/operations.tsx` | react/more.tsx, react/renderers.tsx | has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `receivingContainer` | helper | `react/arrange.tsx` | react/arrange-layout.test.tsx | written in docs/releases/0.7.0.md; has a doc comment; its file also exports 5 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `recordRenderers` | const | `react/records.tsx` | react/renderers.tsx | written in llms.txt; has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `refreshing` | helper | `react/operations.tsx` | react/more.tsx, react/records.tsx, react/renderers.tsx | has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `rowSizes` | helper | `layout.ts` | react/layout.test.tsx, react/renderers.tsx | written in docs/releases/0.2.0.md; has a doc comment |
| `scrollFor` | helper | `react/arrange.tsx` | react/arrange.test.ts | has a doc comment; its file also exports 5 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `siteComponents` | const | `site.ts` | react/records.test.tsx | written in docs/releases/0.8.0.md, llms.txt; has a doc comment; its file also exports 2 names of class A or B |
| `slideBuild` | helper | `slideCanvas.ts` | pptx.ts, react/deckEditor.tsx | has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `slideOnCanvas` | helper | `react/deckEditor.tsx` | react/deckEditor.test.tsx | has a doc comment; its file also exports 3 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `slideWithWords` | helper | `react/deckEditor.tsx` | react/deckEditor.test.tsx | has a doc comment; its file also exports 3 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `spaceDefault` | helper | `arrange.ts` | arrange.test.ts, react/arrange.tsx | written in docs/releases/0.2.0.md; has a doc comment; its file also exports 3 names of class A or B |
| `spaceLabel` | helper | `react/arrange.tsx` | react/arrange-layout.test.tsx | has a doc comment; its file also exports 5 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `spaceMessages` | helper | `arrange.ts` | arrange.test.ts, react/arrange.tsx | written in docs/releases/0.2.0.md; has a doc comment; its file also exports 3 names of class A or B |
| `spaceName` | helper | `layout.ts` | react/arrange.tsx | written in docs/releases/0.2.0.md; has a doc comment |
| `spaceProps` | helper | `arrange.ts` | arrange.test.ts, react/arrange.tsx | written in docs/releases/0.2.0.md; has a doc comment; its file also exports 3 names of class A or B |
| `spaceStep` | helper | `layout.ts` | react/arrange.tsx, react/layout.test.tsx, react/layout.ts | written in docs/releases/0.2.0.md; has a doc comment |
| `spaceVar` | helper | `layout.ts` | react/arrange.tsx | written in docs/releases/0.2.0.md; has a doc comment |
| `specialistPageComponents` | const, value in its type | `analytics.ts` | page-prompt.test.ts | written in docs/releases/0.14.0.md; has a doc comment; its file also exports 2 names of class A or B |
| `useLeaveConfirm` | hook | `react/records.tsx` | react/app.tsx | a hook: what it is for is the people who install the package; has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `useOperationConfirm` | hook | `react/operations.tsx` | react/app.tsx | a hook: what it is for is the people who install the package; has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `useRecordReader` | hook | `react/records.tsx` | react/app.tsx | a hook: what it is for is the people who install the package; has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `useRunControl` | hook | `react/operations.tsx` | react/renderers.tsx | a hook: what it is for is the people who install the package; `@surfaces-ui/spec/react` is its only home |
| `withFilters` | helper | `react/renderers.tsx` | react/more.tsx | its file also exports 2 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `workbookToXlsx` | helper | `xlsx.ts` | xlsx.test.ts | written in docs/releases/0.14.0.md, llms.txt; has a doc comment; its file also exports 6 names of class A or B; `@surfaces-ui/spec/xlsx` is its only home |
| `writtenRows` | helper | `pptx.ts` | docx.ts, html.ts, markdown.ts and 1 more | has a doc comment; its file also exports 11 names of class A or B; `@surfaces-ui/spec/pptx` is its only home |
| `xmlText` | helper | `pptx.ts` | docx.ts | its file also exports 11 names of class A or B; `@surfaces-ui/spec/pptx` is its only home |

## C: used only by apps, scripts and other packages' tests (29)

No guide and no other package's source imports these.

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `CanvasFromPageOptions` (by signature) | type | `convert.ts` | the signature of `canvasFromPage` | the signature of `canvasFromPage` uses it |
| `OFFICE_FONTS` | const | `pptx.ts` | page/src/document-store.test.ts | written in docs/releases/0.14.0.md; has a doc comment; its file also exports 11 names of class A or B; `@surfaces-ui/spec/pptx` is its only home |
| `Pattern` | interface | `patterns.ts` | apps/playground/src/areas/PatternsPage.tsx | has a doc comment |
| `RECORD_COMPONENT_NAMES` | const | `records.ts` | scripts/generate-docs.mjs | has a doc comment |
| `SITE_COMPONENT_NAMES` | const | `site.ts` | apps/playground/src/catalogExamples.ts, apps/playground/src/componentCatalogs.ts, scripts/generate-docs.mjs | has a doc comment; its file also exports 2 names of class A or B |
| `appCatalog` | const | `records.ts` | scripts/generate-docs.mjs | written in docs/agent-integration.md, docs/build-an-app.md, docs/getting-started.md and 3 more; has a doc comment |
| `besideMessages` | helper | `arrange.ts` | apps/playground/src/composerAdd.test.ts | written in docs/releases/0.1.0.md, docs/releases/0.7.0.md; has a doc comment; its file also exports 3 names of class A or B |
| `canvasFromPage` | helper | `convert.ts` | apps/docs-demo/src/main.tsx | written in docs/releases/0.12.0.md; has a doc comment |
| `corePageAnalyticsComponents` | const | `analytics.ts` | scripts/generate-docs.mjs | written in docs/agent-integration.md, docs/releases/0.14.0.md; has a doc comment; its file also exports 2 names of class A or B |
| `gridShares` | helper | `arrange.ts` | apps/playground/src/composerAdd.test.ts | has a doc comment; its file also exports 3 names of class A or B |
| `gridWidthsMessages` | helper | `arrange.ts` | apps/playground/src/composerAdd.test.ts | written in docs/releases/0.1.0.md; has a doc comment; its file also exports 3 names of class A or B |
| `heightMessages` | helper | `arrange.ts` | apps/playground/src/composerAdd.test.ts | written in docs/releases/0.1.0.md; has a doc comment; its file also exports 3 names of class A or B |
| `heightProp` | helper | `arrange.ts` | apps/playground/src/composerAdd.test.ts | has a doc comment; its file also exports 3 names of class A or B |
| `markupComponents` | helper | `react/markup.tsx` | apps/playground/src/iconCode.test.ts | written in docs/getting-started.md, docs/releases/0.1.0.md; has a doc comment; its file also exports 5 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `moveComponentMessages` | helper | `arrange.ts` | apps/playground/src/composerAdd.test.ts | written in docs/releases/0.1.0.md; has a doc comment; its file also exports 3 names of class A or B |
| `pageAnalyticsComponents` | const, value in its type | `analytics.ts` | scripts/generate-docs.mjs | written in docs/agent-integration.md, docs/releases/0.14.0.md; has a doc comment; its file also exports 2 names of class A or B |
| `patternDocs` | helper | `patterns.ts` | scripts/generate-docs.mjs | has a doc comment |
| `patternMessages` | helper | `patterns.ts` | apps/playground/src/areas/PatternsPage.tsx | has a doc comment |
| `patterns` | const | `patterns.ts` | apps/playground/src/areas/PatternsPage.tsx | written in docs/accessibility.md, docs/agent-integration.md, plugins/surfaces-analytics/skills/connect-and-onboard/SKILL.md and 1 more; has a doc comment |
| `placeOfComponent` | helper | `arrange.ts` | apps/playground/src/areas/ComposerPage.tsx, apps/playground/src/composerAdd.test.ts | has a doc comment; its file also exports 3 names of class A or B |
| `pptxColorsOf` | helper | `pptx.ts` | apps/docs-demo/src/main.tsx | written in docs/releases/0.12.0.md; has a doc comment; its file also exports 11 names of class A or B; `@surfaces-ui/spec/pptx` is its only home |
| `preloadRenderers` | helper | `react/lazy.tsx` | chat/src/chat.test.tsx | written in docs/getting-started.md; has a doc comment; its file also exports 1 names of class A or B; `@surfaces-ui/spec/react` is its only home |
| `recordComponents` (by signature) | const | `records.ts` | the signature of `RECORD_COMPONENT_NAMES` | the signature of `RECORD_COMPONENT_NAMES` uses it; written in llms.txt; has a doc comment |
| `setComponentMessages` | helper | `arrange.ts` | apps/playground/src/areas/ComposerPage.tsx, apps/playground/src/composerAdd.test.ts | has a doc comment; its file also exports 3 names of class A or B |
| `slideCanvas` | helper | `slideCanvas.ts` | apps/docs-demo/src/main.tsx | has a doc comment; `@surfaces-ui/spec/react` is its only home |
| `slideShares` | helper | `arrange.ts` | apps/playground/src/composerAdd.test.ts | has a doc comment; its file also exports 3 names of class A or B |
| `specAppComponents` | const | `react/appComponents.ts` | apps/playground/src/areas/ComponentCatalog.tsx, scripts/generate-docs.mjs | has a doc comment; `@surfaces-ui/spec/app-components` is its only home |
| `stepComponentMessages` | helper | `arrange.ts` | apps/playground/src/composerAdd.test.ts | written in docs/releases/0.1.0.md; has a doc comment; its file also exports 3 names of class A or B |
| `surfaceKind` | helper | `kind.ts` | apps/playground/src/SaveToLibrary.tsx, apps/playground/src/areas/AnalysisPage.tsx, apps/playground/src/areas/ChatPage.tsx and 3 more | has a doc comment; its file also exports 1 names of class A or B |

## B: used by another package (40)

25 directly: `DOCX_TYPE`, `DeckView`, `HTML_TYPE`, `MARKDOWN_TYPE`, `MediaPolicyProvider`, `PPTX_TYPE`, `ReportView`, `SurfaceKindName`, `XLSX_TYPE`, `basicsCatalog`, `basicsRenderers`, `deckFromReport`, `documentToXlsx`, `measureDeckLayout`, `officeLook`, `pptxPictureFrom`, `reportToDocx`, `reportToHtml`, `reportToMarkdown`, `siteLink`, `siteRenderers`, `snapshotCanvasItem`, `snapshotReportFigure`, `surfaceOutline`, `zip`

15 by signature (a type that one of the names above, or a name of this class in another package, uses): `DocumentWorkbookOptions`, `DocxOptions`, `DocxResult`, `HtmlOptions`, `HtmlResult`, `MarkdownOptions`, `MarkdownResult`, `MediaPolicy`, `OfficeLook`, `OutlineItem`, `SnapshotOptions`, `ToDeckOptions`, `XlsxOptions`, `XlsxResult`, `XlsxTable`

## A: documented (42)

20 directly: `AppView`, `ArrangeGhost`, `ArrangeHelp`, `ArrangeToggle`, `CanvasEditor`, `DeckEditor`, `ReportEditor`, `SurfaceView`, `analyticsCatalog`, `analyticsMarkup`, `analyticsRenderers`, `appOperationChecks`, `commonAnalyticsComponents`, `deckToPptx`, `lazyAnalyticsRenderers`, `removeComponentMessages`, `siteCatalog`, `siteMarkup`, `surfaceAgentPrompt`, `useArrange`

22 by signature (a type that one of the names above, or a name of this class in another package, uses): `AddImage`, `Arrange`, `CanvasEditorProps`, `CanvasImage`, `CanvasTable`, `DataPanelSource`, `DeckAnswer`, `DeckAsk`, `DeckAskRequest`, `DeckEditorProps`, `DeckImage`, `DropWords`, `Markup`, `MarkupComponent`, `MarkupRootProps`, `PptxColors`, `PptxLeftOut`, `PptxOptions`, `PptxPicture`, `PptxResult`, `ReportEditorProps`, `SurfaceAgentPromptOptions`

## Passed on from another package (407)

Not counted above: each is counted where it is declared.

- `@surfaces-ui/spec` passes on 337 from `@surfaces-ui/document`: `A2UI_EARLIER_VERSIONS`, `A2UI_VERSION`, `Action`, `AppAgentPromptOptions`, `AppDataOptions`, `AppDataReport`, `AppDataSource`, `AppDocument`, `AppDocumentPage`, `AppNavItem`, `AppOperation`, `AppOperationArg`, `AppPage`, `AppSlotPage`, `AppStateValue`, `CANVAS_GRID`, `CANVAS_LIMITS`, `CANVAS_MIN_SIDE`, `COMPONENT_DOCS_LIMIT`, `CanvasContainer`, `CanvasCopy`, `CanvasDocument`, `CanvasEdit`, `CanvasEditResult`, `CanvasItem`, `CanvasToPageOptions`, `Catalog`, `CatalogEditorShape`, `CatalogInput`, `CatalogPromptOptions`, `ChildList`, `ComponentDefinition`, `ComponentQuery`, `ComponentRun`, `Condition`, `ConversationScript`, `CreateSurface`, `DATA_LIMITS`, `DECK_CANVAS_SIZE`, `DECK_EDIT_ROWS`, `DECK_FIGURE_SCALE`, `DECK_LAYOUTS`, `DECK_LIMITS`, `DECK_LISTS`, `DECK_PACKAGE_FORMAT`, `DECK_PACKAGE_IMAGE_TYPES`, `DECK_PACKAGE_VERSION`, `DECK_PANEL_PAD`, `DECK_TONES`, `DECK_TRANSITIONS`, `DataEdit`, `DataEditResult`, `DataRefreshResult`, `DataRow`, `DeckAgentPromptOptions`, `DeckAspect`, `DeckBox`, `DeckDocument`, `DeckEdit`, `DeckEditResult`, `DeckFigureSlide`, `DeckFixedSlide`, `DeckFreeSlide`, `DeckLayout`, `DeckList`, `DeckLook`, `DeckMedia`, `DeckMediaSlide`, `DeckOutlineItem`, `DeckPackage`, `DeckPackageImage`, `DeckPackageTable`, `DeckPoint`, `DeckRefreshResult`, `DeckSlide`, `DeckSplitSlide`, `DeckStat`, `DeckStatsSlide`, `DeckTitleSlide`, `DeckTone`, `DeckTransition`, `DocumentData`, `DocumentTable`, `DocumentThemeOptions`, `EditPageOptions`, `EditResult`, `EventDefinition`, `EventsHeard`, `FILTER_TESTS`, `FilterTest`, `FunctionDefinition`, `FunctionImpl`, `JsonRenderElement`, `JsonRenderOptions`, `JsonRenderSpec`, `LAYOUT_EDGE`, `LayoutNote`, `LayoutNoteKind`, `METADATA_LIMIT`, `MarkupOptions`, `Metadata`, `NamedCatalog`, `PAGE_RECORD`, `PERSONAL_EDIT_LIMIT`, `PageDocument`, `PageEdit`, `PageRecord`, `PageToCanvasOptions`, `PastedRows`, `PersonalLayout`, `PersonalisedPage`, `RECORD_PATH`, `REPORT_BLOCK_KINDS`, `REPORT_LIMITS`, `REPORT_PACKAGE_FORMAT`, `REPORT_PACKAGE_VERSION`, `REPORT_PAPERS`, `RUN_THEN`, `ReportBlock`, `ReportBreak`, `ReportDocument`, `ReportEdit`, `ReportEditResult`, `ReportFigure`, `ReportHeading`, `ReportLook`, `ReportOutlineItem`, `ReportPackage`, `ReportPackageImage`, `ReportPaper`, `ReportRefreshResult`, `ReportText`, `ResolveContext`, `RouteMatch`, `RouteProblem`, `RouteSegment`, `STEP_AGGREGATES`, `SURFACES_EXPECTS`, `SURFACES_LOCKED`, `SURFACES_THEME`, `ScriptEvent`, `ScriptPart`, `ScriptSurface`, `ScriptTurn`, `StepAggregate`, `Surface`, `SurfaceAction`, `SurfaceComponent`, `SurfaceError`, `SurfaceMessage`, `Surfaces`, `TABLE_STEP_OPS`, `TableStep`, `TableStepsResult`, `ValidateAppOptions`, `ValidationIssue`, `absolutePath`, `accessibility`, `action`, `addColumn`, `addLayoutEdits`, `addRow`, `appAgentPrompt`, `appStateDefaults`, `applyMessage`, `applyMessages`, `applyTableSteps`, `binding`, `canvasItemComponents`, `canvasItemSurface`, `canvasPromptLines`, `canvasToPage`, `catalogDocs`, `catalogEditorSchema`, `catalogJson`, `catalogPrompt`, `cellFromText`, `cellNumber`, `checkedTheme`, `childId`, `childIds`, `childList`, `componentDocs`, `componentRuns`, `condition`, `conditionHolds`, `contractSchema`, `copyCanvasItem`, `dataBinding`, `deckAgentPrompt`, `deckBuildSteps`, `deckCanvasSize`, `deckEditPrompt`, `deckEditRequest`, `deckExample`, `deckFigureBoxes`, `deckFigureCanvas`, `deckFigureScale`, `deckImageNames`, `deckLayoutNotes`, `deckOutline`, `deckPackageAddress`, `deckPackageAsOf`, `deckPackageImages`, `deckPackageSource`, `deckPackageTables`, `deckPanelInset`, `deckStatsFit`, `defaultTypeMap`, `defineCatalog`, `describeTableStep`, `documentDataAsOf`, `documentDataSchema`, `documentDataSource`, `documentTableSchema`, `documentTables`, `dynamicBoolean`, `dynamicNumber`, `dynamicString`, `dynamicValue`, `editCanvas`, `editDeck`, `editDocumentData`, `editPage`, `editReport`, `editsFromMessages`, `emptyCanvas`, `emptyReport`, `eventContextSchema`, `eventJsonSchema`, `extendCatalog`, `extensions`, `fillScriptReply`, `findRoute`, `fitsStateType`, `freshCanvasGroup`, `freshColumnName`, `freshReportBlockId`, `freshTableName`, `fromJsonRender`, `functionCall`, `getPath`, `heldBy`, `isBinding`, `isCall`, `isComponentIssue`, `isEarlierVersion`, `isFreeSlide`, `isLocked`, `isSlotPage`, `isStandInText`, `layoutEdits`, `mergeAppState`, `metadata`, `metadataExpects`, `metadataTheme`, `operationExample`, `pageMessages`, `pageSurface`, `pageToCanvas`, `parseApp`, `parseCanvas`, `parseDeck`, `parseDeckEdits`, `parseDeckPackage`, `parseDelimited`, `parseDocumentData`, `parsePersonalLayout`, `parseReport`, `parseReportPackage`, `parseRoute`, `pasteCanvasItem`, `pasteCells`, `pathSegments`, `personalisePage`, `readTableFile`, `recordIssues`, `recordShapeIssues`, `refreshDeckPackage`, `refreshDocumentData`, `refreshReportPackage`, `removeColumn`, `removeRow`, `renameColumn`, `renameTableReaders`, `reportFigureSurface`, `reportImageNames`, `reportLayoutNotes`, `reportOutline`, `reportPackageAddress`, `reportPackageAsOf`, `reportPackageImages`, `reportPackageTables`, `reportPromptLines`, `reportWords`, `resolve`, `routePath`, `routeProblems`, `routeValueNames`, `rowColumns`, `safeUrl`, `scriptEventReply`, `scriptSurfacePage`, `scriptSurfaces`, `setPath`, `setRowCell`, `shapeDocumentTable`, `shapeText`, `standardFunctions`, `surfaceMetadata`, `tableReadBy`, `tableReaders`, `toElements`, `toJsonRender`, `toMarkup`, `unheardEvents`, `upgradeApp`, `upgradeCanvas`, `upgradeComponent`, `upgradeDeck`, `upgradeMessage`, `upgradeMessages`, `upgradePage`, `upgradeReport`, `upgradeSurface`, `upgradeValue`, `validateApp`, `validateAppData`, `validateCanvas`, `validateConversationScript`, `validateDeck`, `validateDeckPackage`, `validatePage`, `validateReport`, `validateReportPackage`, `withCanvasGroups`, `withMinHeight`
- `@surfaces-ui/spec/react` passes on 70 from `@surfaces-ui/runtime`: `ActionFollowUp`, `AppLinks`, `AppLinksContext`, `AppNavProps`, `AppViewProps`, `CanvasViewProps`, `ComponentRenderer`, `DeckField`, `DeckFreeSlideProps`, `DeckMediaProps`, `DeckViewProps`, `ImageResolver`, `ImageResolverScope`, `ImageScopeProps`, `LeaveRequest`, `OperationRunner`, `OperationRunnerOptions`, `OperationRuns`, `OperationScope`, `RECORD_SCOPE`, `RUN_RISK`, `RUN_STATUS`, `ReadRecord`, `RecordRequest`, `RecordSlots`, `RecordState`, `RecordToRead`, `RenderProps`, `ReportTextProps`, `ReportViewProps`, `RunAnswer`, `RunApproval`, `RunDefinition`, `RunJson`, `RunJsonObject`, `RunOperations`, `RunReceipt`, `RunRequest`, `RunResponse`, `RunState`, `SurfaceNote`, `SurfaceProblem`, `SurfaceRuns`, `SurfaceViewProps`, `ThemeScopeProps`, `UnsavedChange`, `UnsavedScope`, `UnsavedStore`, `UseOperationRunsOptions`, `UseSurfaces`, `operationRunner`, `reportPageRule`, `skippedByReason`, `surfaceSnapshot`, `useAppLinks`, `useHashLocation`, `useImageResolver`, `useInputCheck`, `useOperationDefinition`, `useOperationRuns`, `useRecord`, `useRecordSlot`, `useRefreshedAt`, `useRequiredInputs`, `useRunFieldError`, `useRunState`, `useSurfaces`, `useUnsavedChanges`, `useUnsavedGuard`, `useUnsavedStore`
