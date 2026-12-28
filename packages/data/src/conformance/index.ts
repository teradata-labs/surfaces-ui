// `@surfaces-ui/data/conformance`: one call per interface that runs the library's expectations against any
// adapter and names what is wrong. It imports no test runner, engine or server, and UI packages never import it
// (`pnpm check:boundaries`): it is for a team's own tests and scripts.
// Named one by one: `messageOf` of `report.ts` is the suite's own and stays inside it (`@surfaces-ui/components` has a
// `messageOf` that reads an error differently, and one name means one thing across the stable packages).
export {
  AdapterRejection,
  type Check,
  type CheckInfo,
  type CheckResult,
  type CheckStatus,
  ConformanceFailure,
  type ConformanceReport,
  ConformanceSkip,
  type ConformanceTestsOptions,
  type NodeTestLike,
  type RunOptions,
  type TestBodyLike,
  type TestContextLike,
  type VitestLike,
  assertConformance,
  calling,
  fail,
  formatReport,
  nodeTestConformance,
  refused,
  runChecks,
  show,
  skip,
  vitestConformance,
} from "./report.js";
export * from "./fixture.js";
export { type DataSourceConformanceOptions, checkDataSource, dataSourceChecks } from "./datasource.js";
export { CONFORMANCE_OPERATIONS, type OperationsConformanceOptions, checkOperations, conformanceOperations, operationsChecks } from "./operations.js";
export { CONFORMANCE_FORM_ID, checkForms, conformanceForm, formsChecks } from "./forms.js";
export { type StateStorageConformanceOptions, checkStateStorage, stateStorageChecks } from "./storage.js";
export { checkSurfaceLibrary, surfaceLibraryChecks } from "./library.js";
export { type AgentBackendConformanceOptions, type AgentBackendLike, agentBackendChecks, checkAgentBackend } from "./agent.js";
