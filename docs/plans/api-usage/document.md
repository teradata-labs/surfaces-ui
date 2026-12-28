# Who uses each export of `@surfaces-ui/document`

Written 28 December 2026 by `scripts/api-usage.mjs`. A proposal input: nothing here has been removed. How the classes are decided is in [README.md](README.md).

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| function | 14 | 92 | 20 | 28 | 10 | 164 |
| const | 12 | 14 | 2 | 9 | 16 | 53 |
| class | 0 | 1 | 0 | 0 | 0 | 1 |
| interface | 52 | 28 | 3 | 3 | 0 | 86 |
| type | 19 | 12 | 1 | 0 | 1 | 33 |
| **All** | **97** | **147** | **26** | **40** | **27** | **337** |

## E: used nowhere (27)

No file but the one that declares each of these imports it.

| Name | Kind | Declared in | Why it may still be meant as public |
|---|---|---|---|
| `Condition` | type | `dynamic.ts` | its file also exports 20 names of class A or B |
| `DECK_CANVAS_SIZE` | const | `deck.ts` | has a doc comment; its file also exports 40 names of class A or B |
| `DECK_EDIT_ROWS` | const, value in its type | `deck-prompt.ts` | has a doc comment; its file also exports 4 names of class A or B |
| `DECK_FIGURE_SCALE` | const, value in its type | `deck.ts` | has a doc comment; its file also exports 40 names of class A or B |
| `DECK_PANEL_PAD` | const, value in its type | `deck.ts` | has a doc comment; its file also exports 40 names of class A or B |
| `LAYOUT_EDGE` | const, value in its type | `deck-layout.ts` | written in docs/releases/0.14.0.md; has a doc comment; its file also exports 4 names of class A or B |
| `METADATA_LIMIT` | const, value in its type | `dynamic.ts` | has a doc comment; its file also exports 20 names of class A or B |
| `RECORD_PATH` | const, value in its type | `record.ts` | has a doc comment; its file also exports 1 names of class A or B |
| `REPORT_BLOCK_KINDS` | const, value in its type | `report.ts` | its file also exports 19 names of class A or B |
| `REPORT_LIMITS` | const, value in its type | `report.ts` | has a doc comment; its file also exports 19 names of class A or B |
| `SURFACES_LOCKED` | const, value in its type | `personal.ts` | has a doc comment; its file also exports 1 names of class A or B |
| `TABLE_STEP_OPS` | const, value in its type | `doc-data.ts` | its file also exports 25 names of class A or B |
| `binding` | helper | `dynamic.ts` | written in docs/releases/0.1.0.md, plugins/surfaces-analytics/skills/artifact-pages/reference/catalog.md, plugins/surfaces-documents/skills/document-artifacts/reference/catalog.md; has a doc comment; its file also exports 20 names of class A or B |
| `deckPackageImages` | helper | `deck-package.ts` | has a doc comment; its file also exports 9 names of class A or B |
| `deckPackageSource` | helper | `deck-package.ts` | has a doc comment; its file also exports 9 names of class A or B |
| `defaultTypeMap` | const | `jsonrender.ts` | has a doc comment; its file also exports 4 names of class A or B |
| `documentTableSchema` | const | `doc-data.ts` | has a doc comment; its file also exports 25 names of class A or B |
| `dynamicBoolean` | const | `dynamic.ts` | its file also exports 20 names of class A or B |
| `dynamicValue` | const | `dynamic.ts` | its file also exports 20 names of class A or B |
| `extensions` | const | `dynamic.ts` | written in docs/agent-integration.md, docs/recipes/connect-sources.md, docs/releases/0.1.0.md and 2 more; has a doc comment; its file also exports 20 names of class A or B |
| `fillScriptReply` | helper | `conversation.ts` | has a doc comment; its file also exports 6 names of class A or B |
| `freshColumnName` | helper | `doc-rows.ts` | has a doc comment; its file also exports 9 names of class A or B |
| `metadataExpects` | helper | `surface.ts` | has a doc comment; its file also exports 9 names of class A or B |
| `recordShapeIssues` | helper | `record.ts` | has a doc comment; its file also exports 1 names of class A or B |
| `tableReadBy` | helper | `doc-data.ts` | has a doc comment; its file also exports 25 names of class A or B |
| `upgradeApp` | helper | `app.ts` | has a doc comment; its file also exports 15 names of class A or B |
| `upgradeMessages` | helper | `upgrade.ts` | has a doc comment; its file also exports 1 names of class A or B |

## D: used only inside the package (40)

Every importer is a file of this package (its tests among them).

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `A2UI_EARLIER_VERSIONS` | const | `dynamic.ts` | catalog.ts, upgrade.ts | has a doc comment; its file also exports 20 names of class A or B |
| `CANVAS_LIMITS` | const, value in its type | `canvas.ts` | convert.ts | its file also exports 16 names of class A or B |
| `ComponentRun` (by signature) | interface | `record.ts` |  | the signature of `componentRuns` uses it; has a doc comment; its file also exports 1 names of class A or B |
| `DATA_LIMITS` | const, value in its type | `doc-data.ts` | doc-rows.ts | has a doc comment; its file also exports 25 names of class A or B |
| `DeckRefreshResult` (by signature) | interface | `deck-package.ts` |  | the signature of `refreshDeckPackage` uses it; its file also exports 9 names of class A or B |
| `PAGE_RECORD` | const, value in its type | `record.ts` | app-data.ts | has a doc comment; its file also exports 1 names of class A or B |
| `ReportRefreshResult` (by signature) | interface | `report-package.ts` |  | the signature of `refreshReportPackage` uses it; its file also exports 7 names of class A or B |
| `SURFACES_EXPECTS` | const, value in its type | `upgrade.ts` | catalog.ts, surface.ts | its file also exports 1 names of class A or B |
| `SURFACES_THEME` | const, value in its type | `upgrade.ts` | surface.ts | has a doc comment; its file also exports 1 names of class A or B |
| `accessibility` | const | `dynamic.ts` | catalog.ts | written in docs/accessibility.md, docs/agent-integration.md, docs/releases/0.1.0.md and 1 more; has a doc comment; its file also exports 20 names of class A or B |
| `applyTableSteps` | helper | `doc-data.ts` | doc-data.test.ts | written in docs/releases/0.12.0.md; has a doc comment; its file also exports 25 names of class A or B |
| `canvasPromptLines` | helper | `canvas.ts` | deck-prompt.ts | has a doc comment; its file also exports 16 names of class A or B |
| `childIds` | helper | `markup.ts` | app-data.ts | has a doc comment |
| `componentRuns` | helper | `record.ts` | app.ts, record.test.ts | has a doc comment; its file also exports 1 names of class A or B |
| `condition` | const | `dynamic.ts` | catalog.ts | written in docs/recipes/rest-datasource.md, plugins/surfaces-analytics/skills/artifact-pages/reference/catalog.md, plugins/surfaces-documents/skills/document-artifacts/reference/catalog.md; has a doc comment; its file also exports 20 names of class A or B |
| `deckAgentPrompt` | helper | `deck-prompt.ts` | deck.test.ts | written in docs/agent-integration.md, docs/getting-started.md, docs/releases/0.12.0.md and 1 more; has a doc comment; its file also exports 4 names of class A or B |
| `deckExample` | helper | `deck-prompt.ts` | deck.test.ts | has a doc comment; its file also exports 4 names of class A or B |
| `deckPackageAsOf` | helper | `deck-package.ts` | deck.test.ts | has a doc comment; its file also exports 9 names of class A or B |
| `deckPackageTables` | helper | `deck-package.ts` | deck.test.ts | has a doc comment; its file also exports 9 names of class A or B |
| `documentDataSchema` | const | `doc-data.ts` | deck-package.ts, report-package.ts | its file also exports 25 names of class A or B |
| `eventJsonSchema` | helper | `catalog.ts` | generate.ts | has a doc comment; its file also exports 13 names of class A or B |
| `heldBy` | helper | `canvas.ts` | report.ts | has a doc comment; its file also exports 16 names of class A or B |
| `isBinding` | helper | `dynamic.ts` | app.ts, functions.ts, markup.ts and 1 more | has a doc comment; its file also exports 20 names of class A or B |
| `isEarlierVersion` | helper | `upgrade.ts` | surface.ts | has a doc comment; its file also exports 1 names of class A or B |
| `isStandInText` | helper | `deck-layout.ts` | deck-layout.test.ts | written in docs/releases/0.14.0.md; has a doc comment; its file also exports 4 names of class A or B |
| `metadataTheme` | helper | `surface.ts` | page.ts | has a doc comment; its file also exports 9 names of class A or B |
| `parseDelimited` | helper | `doc-data.ts` | doc-data.test.ts, doc-rows.ts | has a doc comment; its file also exports 25 names of class A or B |
| `recordIssues` | helper | `record.ts` | page.ts, record.test.ts | has a doc comment; its file also exports 1 names of class A or B |
| `refreshDeckPackage` | helper | `deck-package.ts` | deck.test.ts | written in docs/releases/0.12.0.md; has a doc comment; its file also exports 9 names of class A or B |
| `refreshReportPackage` | helper | `report-package.ts` | report-package.test.ts | written in docs/releases/0.12.0.md; has a doc comment; its file also exports 7 names of class A or B |
| `renameTableReaders` | helper | `doc-data.ts` | doc-data.test.ts | has a doc comment; its file also exports 25 names of class A or B |
| `reportPackageAsOf` | helper | `report-package.ts` | report-package.test.ts | written in docs/releases/0.12.0.md; has a doc comment; its file also exports 7 names of class A or B |
| `reportPackageImages` | helper | `report-package.ts` | report-package.test.ts | has a doc comment; its file also exports 7 names of class A or B |
| `reportPackageTables` | helper | `report-package.ts` | report-package.test.ts | written in docs/releases/0.12.0.md; has a doc comment; its file also exports 7 names of class A or B |
| `reportPromptLines` | helper | `report.ts` | report.test.ts | written in docs/releases/0.12.0.md; has a doc comment; its file also exports 19 names of class A or B |
| `reportWords` | helper | `report.ts` | report.test.ts | has a doc comment; its file also exports 19 names of class A or B |
| `surfaceMetadata` | helper | `surface.ts` | page.ts | has a doc comment; its file also exports 9 names of class A or B |
| `unheardEvents` | helper | `page.ts` | document.test.ts | written in docs/agent-integration.md, docs/evals/pages-against-html.md, docs/releases/0.14.0.md; has a doc comment; its file also exports 11 names of class A or B |
| `validateDeckPackage` | helper | `deck-package.ts` | deck.test.ts | has a doc comment; its file also exports 9 names of class A or B |
| `validateReportPackage` | helper | `report-package.ts` | report-package.test.ts | written in docs/releases/0.12.0.md; has a doc comment; its file also exports 7 names of class A or B |

## C: used only by apps, scripts and other packages' tests (26)

No guide and no other package's source imports these.

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `COMPONENT_DOCS_LIMIT` | const, value in its type | `generate.ts` | spec/src/react/actions.test.tsx | has a doc comment; its file also exports 5 names of class A or B |
| `CatalogEditorShape` (by signature) | type | `generate.ts` | the signature of `catalogEditorSchema` | the signature of `catalogEditorSchema` uses it; has a doc comment; its file also exports 5 names of class A or B |
| `MarkupOptions` (by signature) | interface | `markup.ts` | the signature of `toElements` | the signature of `toElements` uses it |
| `PERSONAL_EDIT_LIMIT` | const, value in its type | `personal.ts` | spec/src/personal.test.ts | has a doc comment; its file also exports 1 names of class A or B |
| `PersonalLayout` (by signature) | interface | `personal.ts` | the signature of `addLayoutEdits` | the signature of `addLayoutEdits` uses it; has a doc comment; its file also exports 1 names of class A or B |
| `PersonalisedPage` (by signature) | interface | `personal.ts` | the signature of `personalisePage` | the signature of `personalisePage` uses it; its file also exports 1 names of class A or B |
| `addLayoutEdits` | helper | `personal.ts` | spec/src/personal.test.ts | has a doc comment; its file also exports 1 names of class A or B |
| `applyMessages` | helper | `surface.ts` | apps/playground/src/areas/PatternsPage.tsx, apps/playground/src/iconCode.test.ts, spec/src/patterns.test.ts and 14 more | has a doc comment; its file also exports 9 names of class A or B |
| `catalogEditorSchema` | helper | `generate.ts` | apps/playground/src/appDemos.tsx, spec/src/editorSchema.test.ts | written in docs/releases/0.10.0.md, llms.txt; has a doc comment; its file also exports 5 names of class A or B |
| `emptyCanvas` | helper | `canvas.ts` | apps/docs-demo/src/main.tsx, apps/playground/src/documentDemos.tsx | has a doc comment; its file also exports 16 names of class A or B |
| `emptyReport` | helper | `report.ts` | runtime/src/report.test.tsx, spec/src/react/reportEditor.test.tsx | written in docs/api-stability.md; has a doc comment; its file also exports 19 names of class A or B |
| `layoutEdits` | helper | `personal.ts` | spec/src/arrange-drop.test.ts, spec/src/personal.test.ts, spec/src/react/arrange-layout.test.tsx and 1 more | written in docs/releases/0.1.0.md; has a doc comment; its file also exports 1 names of class A or B |
| `operationExample` | helper | `app-prompt.ts` | spec/src/react/operations.test.tsx | has a doc comment; its file also exports 2 names of class A or B |
| `parseCanvas` | helper | `canvas.ts` | apps/docs-demo/src/main.tsx | has a doc comment; its file also exports 16 names of class A or B |
| `parsePersonalLayout` | helper | `personal.ts` | spec/src/personal.test.ts | written in docs/releases/0.1.0.md; has a doc comment; its file also exports 1 names of class A or B |
| `personalisePage` | helper | `personal.ts` | spec/src/arrange-drop.test.ts, spec/src/personal.test.ts | written in docs/releases/0.1.0.md; has a doc comment; its file also exports 1 names of class A or B |
| `scriptSurfacePage` | helper | `conversation.ts` | seeds/src/seeds.test.ts | has a doc comment; its file also exports 6 names of class A or B |
| `scriptSurfaces` | helper | `conversation.ts` | seeds/src/seeds.test.ts | has a doc comment; its file also exports 6 names of class A or B |
| `shapeText` | helper | `generate.ts` | apps/playground/src/areas/ComponentCatalog.tsx, spec/src/spec.test.ts | written in docs/evals/app-generation.md, docs/releases/0.2.0.md; has a doc comment; its file also exports 5 names of class A or B |
| `toElements` | helper | `markup.ts` | apps/playground/src/surfaceCode.ts, page/src/elements.test.tsx | written in docs/releases/0.12.0.md, docs/releases/0.14.0.md; has a doc comment |
| `toJsonRender` | helper | `markup.ts` | apps/playground/src/surfaceCode.ts, spec/src/react/icon.test.tsx, spec/src/react/markup.test.tsx and 1 more | written in docs/getting-started.md, docs/releases/0.1.0.md; has a doc comment |
| `toMarkup` | helper | `markup.ts` | apps/playground/src/areas/ShowcasePage.tsx, apps/playground/src/surfaceCode.ts, spec/src/react/icon.test.tsx and 1 more | written in docs/getting-started.md, docs/releases/0.1.0.md; has a doc comment |
| `upgradeComponent` | helper | `upgrade.ts` | spec/src/upgrade.test.ts | has a doc comment; its file also exports 1 names of class A or B |
| `upgradeValue` | helper | `upgrade.ts` | spec/src/upgrade.test.ts | has a doc comment; its file also exports 1 names of class A or B |
| `validateCanvas` | helper | `canvas.ts` | apps/docs-demo/src/main.tsx, spec/src/convert.test.ts | written in docs/releases/0.12.0.md; has a doc comment; its file also exports 16 names of class A or B |
| `validateConversationScript` | helper | `conversation.ts` | chat/src/conversation.test.tsx, seeds/src/seeds.test.ts | written in docs/agent-integration.md; has a doc comment; its file also exports 6 names of class A or B |

## B: used by another package (147)

125 directly: `Action`, `CANVAS_GRID`, `CANVAS_MIN_SIDE`, `CanvasCopy`, `CanvasEdit`, `ChildList`, `ConversationScript`, `DECK_LAYOUTS`, `DECK_LIMITS`, `DECK_PACKAGE_FORMAT`, `DECK_PACKAGE_VERSION`, `DataEdit`, `DeckBox`, `DeckEdit`, `DeckLayout`, `DeckPackage`, `JsonRenderSpec`, `LayoutNote`, `PageToCanvasOptions`, `REPORT_PACKAGE_FORMAT`, `REPORT_PACKAGE_VERSION`, `RUN_THEN`, `ReportEdit`, `ReportPackage`, `RouteMatch`, `RouteSegment`, `ScriptEvent`, `ScriptPart`, `SurfaceError`, `absolutePath`, `addColumn`, `addRow`, `appStateDefaults`, `applyMessage`, `canvasItemComponents`, `canvasItemSurface`, `canvasToPage`, `catalogDocs`, `catalogJson`, `cellFromText`, `cellNumber`, `checkedTheme`, `childId`, `conditionHolds`, `contractSchema`, `copyCanvasItem`, `deckBuildSteps`, `deckCanvasSize`, `deckEditPrompt`, `deckEditRequest`, `deckFigureBoxes`, `deckFigureCanvas`, `deckFigureScale`, `deckImageNames`, `deckLayoutNotes`, `deckOutline`, `deckPackageAddress`, `deckPanelInset`, `deckStatsFit`, `describeTableStep`, `documentDataAsOf`, `documentDataSource`, `documentTables`, `dynamicNumber`, `editCanvas`, `editDeck`, `editDocumentData`, `editReport`, `eventContextSchema`, `findRoute`, `fitsStateType`, `freshCanvasGroup`, `freshReportBlockId`, `freshTableName`, `fromJsonRender`, `functionCall`, `getPath`, `isCall`, `isComponentIssue`, `isFreeSlide`, `isLocked`, `isSlotPage`, `mergeAppState`, `pageToCanvas`, `parseDeck`, `parseDeckEdits`, `parseDeckPackage`, `parseDocumentData`, `parseReport`, `parseReportPackage`, `parseRoute`, `pasteCanvasItem`, `pasteCells`, `pathSegments`, `readTableFile`, `refreshDocumentData`, `removeColumn`, `removeRow`, `renameColumn`, `reportFigureSurface`, `reportImageNames`, `reportLayoutNotes`, `reportOutline`, `reportPackageAddress`, `resolve`, `routePath`, `routeProblems`, `routeValueNames`, `rowColumns`, `safeUrl`, `scriptEventReply`, `setPath`, `setRowCell`, `shapeDocumentTable`, `standardFunctions`, `tableReaders`, `upgradeCanvas`, `upgradeDeck`, `upgradeMessage`, `upgradePage`, `upgradeReport`, `upgradeSurface`, `validateReport`, `withCanvasGroups`, `withMinHeight`

22 by signature (a type that one of the names above, or a name of this class in another package, uses): `CanvasEditResult`, `CanvasToPageOptions`, `DECK_PACKAGE_IMAGE_TYPES`, `DataEditResult`, `DataRefreshResult`, `DeckAgentPromptOptions`, `DeckEditResult`, `DeckOutlineItem`, `DeckPackageImage`, `DeckPackageTable`, `DocumentThemeOptions`, `JsonRenderElement`, `JsonRenderOptions`, `LayoutNoteKind`, `PastedRows`, `ReportEditResult`, `ReportOutlineItem`, `ReportPackageImage`, `RouteProblem`, `ScriptSurface`, `ScriptTurn`, `TableStepsResult`

## A: documented (97)

23 directly: `A2UI_VERSION`, `AppDocument`, `PageDocument`, `SurfaceAction`, `SurfaceComponent`, `action`, `appAgentPrompt`, `catalogPrompt`, `childList`, `componentDocs`, `dataBinding`, `defineCatalog`, `dynamicString`, `editPage`, `editsFromMessages`, `extendCatalog`, `pageMessages`, `pageSurface`, `parseApp`, `validateApp`, `validateAppData`, `validateDeck`, `validatePage`

74 by signature (a type that one of the names above, or a name of this class in another package, uses): `AppAgentPromptOptions`, `AppDataOptions`, `AppDataReport`, `AppDataSource`, `AppDocumentPage`, `AppNavItem`, `AppOperation`, `AppOperationArg`, `AppPage`, `AppSlotPage`, `AppStateValue`, `CanvasContainer`, `CanvasDocument`, `CanvasItem`, `Catalog`, `CatalogInput`, `CatalogPromptOptions`, `ComponentDefinition`, `ComponentQuery`, `CreateSurface`, `DECK_LISTS`, `DECK_TONES`, `DECK_TRANSITIONS`, `DataRow`, `DeckAspect`, `DeckDocument`, `DeckFigureSlide`, `DeckFixedSlide`, `DeckFreeSlide`, `DeckList`, `DeckLook`, `DeckMedia`, `DeckMediaSlide`, `DeckPoint`, `DeckSlide`, `DeckSplitSlide`, `DeckStat`, `DeckStatsSlide`, `DeckTitleSlide`, `DeckTone`, `DeckTransition`, `DocumentData`, `DocumentTable`, `EditPageOptions`, `EditResult`, `EventDefinition`, `EventsHeard`, `FILTER_TESTS`, `FilterTest`, `FunctionDefinition`, `FunctionImpl`, `Metadata`, `NamedCatalog`, `PageEdit`, `PageRecord`, `REPORT_PAPERS`, `ReportBlock`, `ReportBreak`, `ReportDocument`, `ReportFigure`, `ReportHeading`, `ReportLook`, `ReportPaper`, `ReportText`, `ResolveContext`, `STEP_AGGREGATES`, `StepAggregate`, `Surface`, `SurfaceMessage`, `Surfaces`, `TableStep`, `ValidateAppOptions`, `ValidationIssue`, `metadata`
