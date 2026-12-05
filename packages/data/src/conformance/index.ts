// `@surfaces-ui/data/conformance`: one call per interface that runs the library's expectations against any
// adapter and names what is wrong. It imports no test runner, engine or server, and UI packages never import it
// (`pnpm check:boundaries`): it is for a team's own tests and scripts.
export * from "./report.js";
export * from "./fixture.js";
export { type DataSourceConformanceOptions, checkDataSource, dataSourceChecks } from "./datasource.js";
export { CONFORMANCE_OPERATIONS, type OperationsConformanceOptions, checkOperations, conformanceOperations, operationsChecks } from "./operations.js";
export { CONFORMANCE_FORM_ID, checkForms, conformanceForm, formsChecks } from "./forms.js";
export { type StateStorageConformanceOptions, checkStateStorage, stateStorageChecks } from "./storage.js";
export { checkSurfaceLibrary, surfaceLibraryChecks } from "./library.js";
export { type AgentBackendConformanceOptions, type AgentBackendLike, agentBackendChecks, checkAgentBackend } from "./agent.js";
