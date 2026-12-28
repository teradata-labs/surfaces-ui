// What the package exports is chosen here: by name for the modules written out below, whose other exports are for
// this package's own files and tests (see AGENTS.md). A module still passed on with `export *` is public whole.
export {
  type Action,
  type ChildList,
  type FunctionImpl,
  type Metadata,
  type ResolveContext,
  A2UI_EARLIER_VERSIONS,
  A2UI_VERSION,
  METADATA_LIMIT,
  absolutePath,
  action,
  binding,
  childId,
  childList,
  conditionHolds,
  dataBinding,
  dynamicBoolean,
  dynamicNumber,
  dynamicString,
  dynamicValue,
  functionCall,
  getPath,
  isBinding,
  isCall,
  metadata,
  resolve,
  setPath,
} from "./dynamic.js";
export { upgradeComponent, upgradeMessage, upgradeMessages, upgradeValue } from "./upgrade.js";
export * from "./functions.js";
export {
  type Catalog,
  type CatalogInput,
  type ComponentDefinition,
  type ComponentQuery,
  type EventDefinition,
  type NamedCatalog,
  type ValidationIssue,
  contractSchema,
  defineCatalog,
  eventContextSchema,
  extendCatalog,
  isComponentIssue,
  withMinHeight,
} from "./catalog.js";
export {
  type CreateSurface,
  type Surface,
  type SurfaceAction,
  type SurfaceComponent,
  type SurfaceMessage,
  type Surfaces,
  SurfaceError,
  applyMessage,
  applyMessages,
  surfaceMetadata,
  upgradeSurface,
} from "./surface.js";
export { type PageRecord } from "./record.js";
export * from "./page.js";
export * from "./personal.js";
export * from "./routes.js";
export * from "./app.js";
export * from "./app-data.js";
export * from "./generate.js";
export * from "./app-prompt.js";
export {
  type CanvasContainer,
  type CanvasCopy,
  type CanvasDocument,
  type CanvasEdit,
  type CanvasEditResult,
  type CanvasItem,
  CANVAS_GRID,
  CANVAS_LIMITS,
  CANVAS_MIN_SIDE,
  canvasItemComponents,
  canvasItemSurface,
  canvasPromptLines,
  copyCanvasItem,
  editCanvas,
  emptyCanvas,
  freshCanvasGroup,
  parseCanvas,
  pasteCanvasItem,
  upgradeCanvas,
  validateCanvas,
  withCanvasGroups,
} from "./canvas.js";
export * from "./convert.js";
export * from "./deck.js";
export * from "./deck-layout.js";
export * from "./documentTheme.js";
export {
  type DataEdit,
  type DataEditResult,
  type DataRefreshResult,
  type DataRow,
  type DocumentData,
  type DocumentTable,
  type FilterTest,
  type StepAggregate,
  type TableStep,
  type TableStepsResult,
  DATA_LIMITS,
  FILTER_TESTS,
  STEP_AGGREGATES,
  TABLE_STEP_OPS,
  applyTableSteps,
  cellNumber,
  describeTableStep,
  documentDataAsOf,
  documentDataSource,
  documentTables,
  editDocumentData,
  freshTableName,
  parseDocumentData,
  readTableFile,
  refreshDocumentData,
  renameTableReaders,
  rowColumns,
  shapeDocumentTable,
  tableReaders,
} from "./doc-data.js";
export * from "./doc-rows.js";
export * from "./deck-package.js";
export * from "./report.js";
export * from "./report-package.js";
export { type DeckAgentPromptOptions, deckAgentPrompt, deckEditPrompt, deckEditRequest, parseDeckEdits } from "./deck-prompt.js";
export * from "./jsonrender.js";
export { type MarkupOptions, toElements, toJsonRender, toMarkup } from "./markup.js";
export * from "./conversation.js";
