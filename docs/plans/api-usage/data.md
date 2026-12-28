# Who uses each export of `@surfaces-ui/data`

Written 28 December 2026 by `scripts/api-usage.mjs`. A proposal input: nothing here has been removed. How the classes are decided is in [README.md](README.md).

| Kind | A | B | C | D | E | All |
|---|---:|---:|---:|---:|---:|---:|
| function | 22 | 60 | 16 | 19 | 3 | 120 |
| const | 3 | 1 | 5 | 1 | 4 | 14 |
| class | 3 | 5 | 0 | 1 | 3 | 12 |
| interface | 46 | 9 | 7 | 2 | 1 | 65 |
| type | 5 | 5 | 2 | 0 | 0 | 12 |
| **All** | **79** | **80** | **30** | **23** | **11** | **223** |

## E: used nowhere (11)

No file but the one that declares each of these imports it.

| Name | Kind | Declared in | Why it may still be meant as public |
|---|---|---|---|
| `AdapterRejection` | class | `conformance/report.ts` | has a doc comment; its file also exports 13 names of class A or B; `@surfaces-ui/data/conformance` is its only home |
| `CONFORMANCE_FORM_ID` | const, value in its type | `conformance/forms.ts` | `@surfaces-ui/data/conformance` is its only home |
| `CONFORMANCE_OPERATIONS` | const, value in its type | `conformance/operations.ts` | its file also exports 4 names of class A or B; `@surfaces-ui/data/conformance` is its only home |
| `CONFORMANCE_TABLE` | const, value in its type | `conformance/fixture.ts` | its file also exports 5 names of class A or B; `@surfaces-ui/data/conformance` is its only home |
| `ConformanceFailure` | class | `conformance/report.ts` | has a doc comment; its file also exports 13 names of class A or B; `@surfaces-ui/data/conformance` is its only home |
| `ConformanceSkip` | class | `conformance/report.ts` | has a doc comment; its file also exports 13 names of class A or B; `@surfaces-ui/data/conformance` is its only home |
| `FILTER_OPS` | const | `filters.ts` | its file also exports 20 names of class A or B |
| `StoredSurfaceVersion` | interface | `library.ts` | has a doc comment; its file also exports 4 names of class A or B |
| `columnWords` | helper | `semantic-draft.ts` | written in docs/releases/0.14.0.md; has a doc comment; its file also exports 8 names of class A or B |
| `slugId` | helper | `library.ts` | its file also exports 4 names of class A or B |
| `splitStream` | helper | `ipc.ts` | has a doc comment; its file also exports 4 names of class A or B |

## D: used only inside the package (23)

Every importer is a file of this package (its tests among them).

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `AlertRuleError` | class | `alerts.ts` | alerts.test.ts | has a doc comment; its file also exports 4 names of class A or B |
| `Check` | interface | `conformance/report.ts` | conformance/agent.ts, conformance/datasource.ts, conformance/forms.ts and 3 more | written in docs/api-stability.md, docs/recipes/storefront.md, plugins/surfaces-analytics/skills/artifact-pages/reference/catalog.md and 1 more; has a doc comment; its file also exports 13 names of class A or B; `@surfaces-ui/data/conformance` is its only home |
| `StateStorageConformanceOptions` (by signature) | interface | `conformance/storage.ts` |  | the signature of `checkStateStorage` uses it; `@surfaces-ui/data/conformance` is its only home |
| `alertEveryMinutes` | helper | `alerts.ts` | alerts.test.ts | has a doc comment; its file also exports 4 names of class A or B |
| `alertStateFor` | helper | `alerts.ts` | alerts.test.ts | has a doc comment; its file also exports 4 names of class A or B |
| `assertConformance` | helper | `conformance/report.ts` | conformance/suite.test.ts | written in docs/adapters.md, docs/releases/0.8.0.md; has a doc comment; its file also exports 13 names of class A or B; `@surfaces-ui/data/conformance` is its only home |
| `calling` | helper | `conformance/report.ts` | conformance/agent.ts, conformance/datasource.ts, conformance/forms.ts and 3 more | written in docs/recipes/own-operations.md; has a doc comment; its file also exports 13 names of class A or B; `@surfaces-ui/data/conformance` is its only home |
| `checkStateStorage` | helper | `conformance/storage.ts` | conformance/memory.test.ts, conformance/suite.test.ts | written in docs/adapters.md, docs/releases/0.8.0.md, docs/status.md and 1 more; has a doc comment; `@surfaces-ui/data/conformance` is its only home |
| `conformanceFixture` | helper | `conformance/fixture.ts` | conformance/datasource.ts | has a doc comment; its file also exports 5 names of class A or B; `@surfaces-ui/data/conformance` is its only home |
| `contentDigest` | helper | `digest.ts` | approvals.ts, operations-handler.ts, pipelines.ts | has a doc comment; its file also exports 1 names of class A or B |
| `evaluateMeasure` | helper | `measure.ts` | measure.test.ts, memory.ts | has a doc comment; its file also exports 7 names of class A or B |
| `fail` | helper | `conformance/report.ts` | conformance/agent.ts, conformance/datasource.ts, conformance/forms.ts and 3 more | written in plugins/surfaces-analytics/skills/artifact-pages/reference/catalog.md, plugins/surfaces-documents/skills/document-artifacts/reference/catalog.md; its file also exports 13 names of class A or B; `@surfaces-ui/data/conformance` is its only home |
| `formFields` | helper | `forms.ts` | operations.ts | has a doc comment; its file also exports 10 names of class A or B |
| `operationNeedsApproval` | helper | `operations.ts` | operations-handler.ts | has a doc comment; its file also exports 10 names of class A or B |
| `pageTables` | helper | `pagedata.ts` | pagedata.test.ts | has a doc comment; its file also exports 3 names of class A or B |
| `refused` | helper | `conformance/report.ts` | conformance/datasource.ts, conformance/library.ts, conformance/operations.ts | written in docs/recipes/analytics-chat.md, docs/recipes/compute-setup.md, docs/recipes/connect-sources.md and 7 more; has a doc comment; its file also exports 13 names of class A or B; `@surfaces-ui/data/conformance` is its only home |
| `runChecks` | helper | `conformance/report.ts` | conformance/agent.ts, conformance/datasource.ts, conformance/forms.ts and 3 more | has a doc comment; its file also exports 13 names of class A or B; `@surfaces-ui/data/conformance` is its only home |
| `show` | helper | `conformance/report.ts` | conformance/agent.ts, conformance/datasource.ts, conformance/forms.ts and 3 more | written in docs/plan.md, docs/recipes/claude-chat.md, docs/recipes/generate-app.md and 9 more; has a doc comment; its file also exports 13 names of class A or B; `@surfaces-ui/data/conformance` is its only home |
| `sinceStart` | helper | `filters.ts` | filters.test.ts | has a doc comment; its file also exports 20 names of class A or B |
| `skip` | helper | `conformance/report.ts` | conformance/agent.ts, conformance/datasource.ts, conformance/operations.ts | written in docs/agent-integration.md, docs/recipes/rest-datasource.md, docs/releases/0.14.0.md; its file also exports 13 names of class A or B; `@surfaces-ui/data/conformance` is its only home |
| `stateStorageChecks` | const | `conformance/storage.ts` | conformance/memory.test.ts | has a doc comment; `@surfaces-ui/data/conformance` is its only home |
| `tableOf` | helper | `vectors.ts` | memory.ts, vectors.test.ts | written in docs/releases/0.9.0.md; has a doc comment |
| `vectorOf` | helper | `vectors.ts` | memory.ts, vectors.test.ts | written in docs/releases/0.9.0.md; has a doc comment |

## C: used only by apps, scripts and other packages' tests (30)

No guide and no other package's source imports these.

| Name | Kind | Declared in | Used by | Why it may still be meant as public |
|---|---|---|---|---|
| `AgentBackendConformanceOptions` (by signature) | interface | `conformance/agent.ts` | the signature of `checkAgentBackend` | the signature of `checkAgentBackend` uses it; `@surfaces-ui/data/conformance` is its only home |
| `AgentBackendLike` (by signature) | interface | `conformance/agent.ts` | the signature of `checkAgentBackend` | the signature of `checkAgentBackend` uses it; has a doc comment; `@surfaces-ui/data/conformance` is its only home |
| `AlertReading` (by signature) | interface | `alerts.ts` | the signature of `checkAlert` | the signature of `checkAlert` uses it; has a doc comment; its file also exports 4 names of class A or B |
| `FixtureDialect` (by signature) | type | `conformance/fixture.ts` | the signature of `conformanceFixtureSql` | the signature of `conformanceFixtureSql` uses it; its file also exports 5 names of class A or B; `@surfaces-ui/data/conformance` is its only home |
| `MemoryAlertsOptions` (by signature) | interface | `alerts.ts` | the signature of `memoryAlerts` | the signature of `memoryAlerts` uses it; its file also exports 4 names of class A or B |
| `MemoryLineageOptions` (by signature) | interface | `lineage.ts` | the signature of `memoryLineage` | the signature of `memoryLineage` uses it; its file also exports 8 names of class A or B |
| `MemoryPipelinesOptions` (by signature) | interface | `pipelines.ts` | the signature of `memoryPipelines` | the signature of `memoryPipelines` uses it; its file also exports 5 names of class A or B |
| `ModelBackendHandle` (by signature) | interface | `models.ts` | the signature of `modelSettings` | the signature of `modelSettings` uses it; has a doc comment; its file also exports 2 names of class A or B |
| `SurfaceKindWord` (by signature) | type | `library.ts` | the signature of `surfaceKindWord` | the signature of `surfaceKindWord` uses it; has a doc comment; its file also exports 4 names of class A or B |
| `agentBackendChecks` | const | `conformance/agent.ts` | agent-anthropic/src/conformance.test.ts, agent-loom/src/conformance.test.ts, agent-openai/src/conformance.test.ts and 1 more | has a doc comment; `@surfaces-ui/data/conformance` is its only home |
| `checkAgentBackend` | helper | `conformance/agent.ts` | agent-anthropic/src/conformance.test.ts, agent-loom/src/conformance.test.ts, agent-openai/src/conformance.test.ts and 1 more | written in docs/adapters.md, docs/releases/0.8.0.md, docs/status.md and 1 more; has a doc comment; `@surfaces-ui/data/conformance` is its only home |
| `checkAlert` | helper | `alerts.ts` | apps/playground/src/demoAlerts.tsx | written in docs/adapters.md, docs/releases/0.10.0.md, docs/status.md and 1 more; has a doc comment; its file also exports 4 names of class A or B |
| `checkForms` | helper | `conformance/forms.ts` | dev-server/src/conformance.test.ts | written in docs/adapters.md, docs/releases/0.8.0.md, docs/status.md and 1 more; has a doc comment; `@surfaces-ui/data/conformance` is its only home |
| `checkSurfaceLibrary` | helper | `conformance/library.ts` | dev-server/src/conformance.test.ts | written in docs/adapters.md, docs/releases/0.8.0.md, docs/status.md and 1 more; has a doc comment; `@surfaces-ui/data/conformance` is its only home |
| `conformanceFixtureCsv` | helper | `conformance/fixture.ts` | dev-server/src/conformance.test.ts | written in docs/adapters.md, docs/recipes/own-datasource.md, docs/releases/0.8.0.md and 1 more; has a doc comment; its file also exports 5 names of class A or B; `@surfaces-ui/data/conformance` is its only home |
| `conformanceFixtureSql` | helper | `conformance/fixture.ts` | datasource-duckdb-wasm/src/conformance.test.ts | written in docs/adapters.md, docs/recipes/own-datasource.md, docs/releases/0.8.0.md and 1 more; has a doc comment; its file also exports 5 names of class A or B; `@surfaces-ui/data/conformance` is its only home |
| `conformanceForm` | const | `conformance/forms.ts` | dev-server/src/conformance.test.ts | written in docs/adapters.md; has a doc comment; `@surfaces-ui/data/conformance` is its only home |
| `formsChecks` | const | `conformance/forms.ts` | dev-server/src/conformance.test.ts | has a doc comment; `@surfaces-ui/data/conformance` is its only home |
| `memoryAlerts` | helper | `alerts.ts` | apps/playground/src/demoAlerts.tsx, components/src/alert/Alerts.test.tsx, spec/src/react/pipelines.test.tsx | written in docs/adapters.md, docs/releases/0.10.0.md, docs/status.md and 1 more; has a doc comment; its file also exports 4 names of class A or B |
| `memoryLineage` | helper | `lineage.ts` | components/src/lineage/ColumnLineage.test.tsx, spec/src/react/pipelines.test.tsx | written in docs/adapters.md, docs/releases/0.10.0.md, docs/status.md and 1 more; has a doc comment; its file also exports 8 names of class A or B |
| `memoryModelSettings` | helper | `models.ts` | dev-server/src/models.test.ts | has a doc comment; its file also exports 2 names of class A or B |
| `memoryPipelines` | helper | `pipelines.ts` | apps/playground/src/areas/McpPreview.tsx, apps/playground/src/areas/PipelinePage.tsx, agent/src/pipeline-tools.test.ts and 3 more | written in docs/adapters.md, llms.txt; has a doc comment; its file also exports 5 names of class A or B |
| `modelSettings` | helper | `models.ts` | surfaces.config.ts | written in docs/agent-integration.md; has a doc comment; its file also exports 2 names of class A or B |
| `operationDefinitions` | helper | `operations.ts` | apps/playground/src/demoOperations.tsx | written in docs/build-an-app.md, docs/getting-started.md, docs/recipes/compute-setup.md and 5 more; has a doc comment; its file also exports 10 names of class A or B |
| `sliceColumnLineage` | helper | `lineage.ts` | apps/playground/src/demoLineage.tsx | written in docs/adapters.md, docs/releases/0.10.0.md, docs/status.md and 1 more; has a doc comment; its file also exports 8 names of class A or B |
| `surfaceKindLabel` | helper | `library.ts` | apps/playground/src/areas/ComposerPage.tsx, apps/playground/src/areas/HostsPage.tsx, apps/playground/src/areas/LibraryPage.tsx | its file also exports 4 names of class A or B |
| `surfaceKindOf` | helper | `library.ts` | apps/playground/src/SaveToLibrary.tsx, apps/playground/src/areas/AnalysisPage.tsx, apps/playground/src/areas/ChatPage.tsx and 2 more | its file also exports 4 names of class A or B |
| `surfaceKindWord` | helper | `library.ts` | apps/playground/src/areas/ComposerPage.tsx | its file also exports 4 names of class A or B |
| `surfaceKinds` | const | `library.ts` | apps/playground/src/SaveToLibrary.tsx, apps/playground/src/areas/ComposerPage.tsx, apps/playground/src/areas/LibraryPage.tsx | has a doc comment; its file also exports 4 names of class A or B |
| `surfaceLibraryChecks` | const | `conformance/library.ts` | dev-server/src/conformance.test.ts | has a doc comment; `@surfaces-ui/data/conformance` is its only home |

## B: used by another package (80)

71 directly: `ApprovalCheck`, `ApprovalProblem`, `CONFIRM_WORD`, `CheckApprovalOptions`, `MeasureExpressionError`, `ModelChoiceError`, `ModelSettings`, `SemanticModelError`, `StaleSemanticModelError`, `StaleSurfaceError`, `TypeFamily`, `aggregateFunctionOf`, `aggregateWord`, `alertConditionText`, `alertMeasureText`, `alertRuleProblems`, `canonicalJson`, `checkApproval`, `checkName`, `checkOperationArgs`, `checkSubmission`, `chosenValues`, `combinePipelines`, `datasetSql`, `datasetStanding`, `decodeStream`, `draftOf`, `draftSemanticFields`, `draftSemanticModel`, `encodeBatch`, `encodeSchema`, `fieldAsked`, `fieldCondition`, `filtersExcept`, `filtersFromSpec`, `filtersToSpec`, `joinRelative`, `liftAggregateCalls`, `lineageKey`, `lineageProblems`, `measureExpressionProblem`, `measureNames`, `memoryForms`, `memoryStorage`, `mostRowsPerKey`, `needsTypedConfirmation`, `pageOfRuns`, `parseFilterSpecs`, `parseMeasureExpression`, `parseSortSpecs`, `pipelineDigest`, `plainRows`, `selectValues`, `semanticDatasetProblems`, `semanticKeyProblem`, `semanticModelDataProblems`, `semanticModelFromDataset`, `semanticModelFromJson`, `semanticModelJson`, `semanticModelProblems`, `sinceLabel`, `sortsToSpec`, `splitRelative`, `textOfFilters`, `thePipeline`, `toggleValueFilter`, `traceColumns`, `typeFamily`, `valueFilter`, `withTextFilter`, `writeMeasure`

9 by signature (a type that one of the names above, or a name of this class in another package, uses): `AggregateWord`, `CheckedValues`, `ColumnTrace`, `DraftColumn`, `LineageEdges`, `MeasureNode`, `MemoryFormsOptions`, `SemanticModelDraftInit`, `TraceOptions`

## A: documented (79)

36 directly: `CallOptions`, `DataSource`, `Forms`, `OperationActor`, `OperationError`, `OperationSpec`, `Operations`, `QueryError`, `ServerOperations`, `StaleOperationError`, `SurfaceLibrary`, `approvalDigest`, `browserStorage`, `checkDataSource`, `checkOperations`, `collect`, `conformanceOperations`, `conformanceRows`, `createOperationHandler`, `dataSourceChecks`, `encodeTable`, `filterWords`, `formDefinitions`, `formatReport`, `memoryDataSource`, `memoryOperationStore`, `memoryOperations`, `memorySemantics`, `memorySurfaceLibrary`, `nodeTestConformance`, `operationsChecks`, `pageDataSource`, `queryErrorInfo`, `sortsFromSpec`, `toRows`, `vitestConformance`

43 by signature (a type that one of the names above, or a name of this class in another package, uses): `Alerts`, `ApprovalContent`, `CheckInfo`, `CheckResult`, `CheckStatus`, `ConformanceFixture`, `ConformanceReport`, `ConformanceTestsOptions`, `DataSourceConformanceOptions`, `DatasetStanding`, `Discovery`, `FieldConditionSpec`, `FilterOp`, `FilterSpec`, `FixtureColumns`, `FixtureRow`, `FixtureValue`, `FormSpec`, `Lineage`, `LineageColumnRef`, `MemoryDataSourceOptions`, `MemoryOperationsOptions`, `MemorySemanticsOptions`, `MemorySurfaceLibraryOptions`, `NodeTestLike`, `OperationContext`, `OperationHandlerOptions`, `OperationOutcome`, `OperationRow`, `OperationStore`, `OperationsConformanceOptions`, `PageDataSourceOptions`, `Pipelines`, `QueryErrorInfo`, `QueryResult`, `RunOptions`, `Semantics`, `SortSpec`, `StateStorage`, `TestBodyLike`, `TestContextLike`, `VitestLike`, `WaitingApproval`
