---
"@surfaces-ui/data": minor
"@surfaces-ui/document": minor
"@surfaces-ui/runtime": minor
"@surfaces-ui/spec": minor
---

Three more packages export only what someone outside them uses. 55 names that nothing but their own package imported are no longer exported, before the API is frozen for 1.0. Each was internal: the code is unchanged and still does its work behind the names that stay, and no document, prompt or query comes out different. No catalog component, no field of a saved document and nothing an agent writes has changed. An import of one of these names no longer compiles; the list, with what covers each need, is also in `docs/api-stability.md` ("No longer exported in 0.15.0").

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
