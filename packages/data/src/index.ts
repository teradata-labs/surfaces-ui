// What the package exports is chosen here by name. A module's other exports are for this package's own files and
// tests; a name is added to a list when someone outside the package is meant to call it (see AGENTS.md).
// This line stays first and the others in this order: the recorded API (`api/data`) numbers the private types of the
// same name (`Unary_2`, `Row_2`) in the order it meets them, and another order reads as a change to every interface.
export { type MemoryOperationsOptions, memoryOperations } from "./operations-handler.js";
export { type CallOptions, type DataSource } from "./datasource.js";
export { type Discovery } from "./discovery.js";
export { canonicalJson } from "./digest.js";
export { type QueryErrorInfo, QueryError, queryErrorInfo } from "./errors.js";
export { decodeStream, encodeBatch, encodeSchema, encodeTable } from "./ipc.js";
export { type MemoryDataSourceOptions, memoryDataSource } from "./memory.js";
export { type PageDataSourceOptions, pageDataSource, plainRows } from "./pagedata.js";
export { tableOf, vectorOf } from "./vectors.js";
export { type MemoryPipelinesOptions, type Pipelines, checkName, combinePipelines, draftOf, memoryPipelines, pipelineDigest } from "./pipelines.js";
export { type QueryResult, collect, toRows } from "./result.js";
export {
  type CheckedValues,
  type FieldConditionSpec,
  type FormSpec,
  type Forms,
  type MemoryFormsOptions,
  checkSubmission,
  fieldAsked,
  fieldCondition,
  formDefinitions,
  memoryForms,
} from "./forms.js";
export {
  type AlertReading,
  type Alerts,
  type MemoryAlertsOptions,
  AlertRuleError,
  alertConditionText,
  alertEveryMinutes,
  alertMeasureText,
  alertRuleProblems,
  checkAlert,
  memoryAlerts,
} from "./alerts.js";
export {
  type ColumnTrace,
  type Lineage,
  type LineageColumnRef,
  type LineageEdges,
  type MemoryLineageOptions,
  type TraceOptions,
  lineageKey,
  lineageProblems,
  memoryLineage,
  sliceColumnLineage,
  traceColumns,
} from "./lineage.js";
export {
  type ApprovalCheck,
  type ApprovalContent,
  type ApprovalProblem,
  type CheckApprovalOptions,
  CONFIRM_WORD,
  approvalDigest,
  checkApproval,
  needsTypedConfirmation,
} from "./approvals.js";
export {
  type OperationActor,
  type OperationContext,
  type OperationOutcome,
  type OperationRow,
  type OperationSpec,
  type Operations,
  type ServerOperations,
  OperationError,
  StaleOperationError,
  checkOperationArgs,
  operationDefinitions,
} from "./operations.js";
export {
  type MemorySurfaceLibraryOptions,
  type SurfaceKindWord,
  type SurfaceLibrary,
  StaleSurfaceError,
  memorySurfaceLibrary,
  surfaceKindLabel,
  surfaceKindOf,
  surfaceKindWord,
  surfaceKinds,
} from "./library.js";
export { type ModelBackendHandle, type ModelSettings, ModelChoiceError, memoryModelSettings, modelSettings } from "./models.js";
export {
  type MeasureNode,
  MeasureExpressionError,
  evaluateMeasure,
  liftAggregateCalls,
  measureExpressionProblem,
  measureNames,
  parseMeasureExpression,
  writeMeasure,
} from "./measure.js";
export {
  type AggregateWord,
  type MemorySemanticsOptions,
  type Semantics,
  SemanticModelError,
  StaleSemanticModelError,
  aggregateFunctionOf,
  aggregateWord,
  memorySemantics,
  semanticModelDataProblems,
  semanticModelFromJson,
  semanticModelJson,
  semanticModelProblems,
} from "./semantic.js";
export {
  type DraftColumn,
  type SemanticModelDraftInit,
  type TypeFamily,
  draftSemanticFields,
  draftSemanticModel,
  mostRowsPerKey,
  semanticKeyProblem,
  typeFamily,
} from "./semantic-draft.js";
export { type DatasetStanding, datasetSql, datasetStanding, semanticDatasetProblems, semanticModelFromDataset, thePipeline } from "./semantic-pipeline.js";
export {
  type FilterOp,
  type FilterSpec,
  type SortSpec,
  FILTER_OPS,
  chosenValues,
  filterWords,
  filtersExcept,
  filtersFromSpec,
  filtersToSpec,
  joinRelative,
  parseFilterSpecs,
  parseSortSpecs,
  selectValues,
  sinceLabel,
  sinceStart,
  sortsFromSpec,
  sortsToSpec,
  splitRelative,
  textOfFilters,
  toggleValueFilter,
  valueFilter,
  withTextFilter,
} from "./filters.js";
export { type StateStorage, browserStorage, memoryStorage } from "./storage.js";
